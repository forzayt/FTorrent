import type { TorrentEntry, TorrentFileMeta } from '@/types/torrent';
import {
  DEFAULT_WSS_TRACKERS,
  EXTERNAL_WEBTORRENT_TORRENT_URLS,
} from './constants';
import { inferCategoryFromFiles } from './format';
import { buildMagnetURI } from './share-link';

/**
 * Auto-fetch legal WebTorrent-compatible torrents.
 *
 * These sources are public-domain / Creative Commons torrents from
 * webtorrent.io/free-torrents. Their .torrent files are served with
 * `Access-Control-Allow-Origin: *` and include WebRTC (wss://) trackers, so
 * they can be parsed and announced directly in the browser.
 *
 * Pirate Bay-style indexes are intentionally not used: their pages/APIs do not
 * allow browser CORS fetches, their magnets mostly lack WebRTC-capable seeders,
 * and they host unlicensed content.
 */

type BValue = number | string | BValue[] | { [key: string]: BValue };

export interface ParsedTorrentMeta {
  infohash: string;
  name: string;
  size: number;
  files: TorrentFileMeta[];
  trackers: string[];
  createdAt: string;
}

function indexOfByte(bytes: Uint8Array, target: number, start: number): number {
  for (let i = start; i < bytes.length; i++) {
    if (bytes[i] === target) return i;
  }
  return -1;
}

export async function parseTorrentMetadata(
  buffer: ArrayBuffer
): Promise<ParsedTorrentMeta | null> {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder();
  let pos = 0;
  const infoRangeRef: { current: { start: number; end: number } | null } = { current: null };

  const parseValue = (depth: number): BValue => {
    if (pos >= bytes.length) throw new Error('Unexpected end of torrent data');
    const ch = bytes[pos];

    if (ch === 0x69 /* i */) {
      pos += 1;
      const end = indexOfByte(bytes, 0x65 /* e */, pos);
      if (end < 0) throw new Error('Malformed integer');
      const value = Number(decoder.decode(bytes.subarray(pos, end)));
      pos = end + 1;
      if (!Number.isFinite(value)) throw new Error('Invalid integer');
      return value;
    }

    if (ch === 0x6c /* l */) {
      pos += 1;
      const list: BValue[] = [];
      while (bytes[pos] !== 0x65 /* e */) {
        list.push(parseValue(depth + 1));
      }
      pos += 1;
      return list;
    }

    if (ch === 0x64 /* d */) {
      pos += 1;
      const dict: { [key: string]: BValue } = {};
      while (bytes[pos] !== 0x65 /* e */) {
        const key = String(parseValue(depth + 1));
        const valueStart = pos;
        const value = parseValue(depth + 1);
        if (depth === 0 && key === 'info') {
          infoRangeRef.current = { start: valueStart, end: pos };
        }
        dict[key] = value;
      }
      pos += 1;
      return dict;
    }

    // Byte string: <length>:<bytes>
    const colon = indexOfByte(bytes, 0x3a /* : */, pos);
    if (colon < 0) throw new Error('Malformed byte string');
    const length = Number(decoder.decode(bytes.subarray(pos, colon)));
    if (!Number.isFinite(length) || length < 0) throw new Error('Invalid byte string length');
    pos = colon + 1;
    if (pos + length > bytes.length) throw new Error('Truncated byte string');
    const text = decoder.decode(bytes.subarray(pos, pos + length));
    pos += length;
    return text;
  };

  const rootValue = parseValue(0);
  if (!rootValue || typeof rootValue !== 'object' || Array.isArray(rootValue)) return null;
  const root = rootValue as { [key: string]: BValue };
  const info = root.info;
  if (!info || typeof info !== 'object' || Array.isArray(info)) return null;
  const infoBytesRange = infoRangeRef.current;
  if (!infoBytesRange) return null;

  const infoDict = info as { [key: string]: BValue };
  const name = typeof infoDict.name === 'string' ? infoDict.name : '';

  const rawFiles: Array<{ path: string; size: number }> = [];
  if (Array.isArray(infoDict.files)) {
    for (const rawFile of infoDict.files) {
      if (!rawFile || typeof rawFile !== 'object' || Array.isArray(rawFile)) continue;
      const file = rawFile as { [key: string]: BValue };
      const size = typeof file.length === 'number' ? file.length : 0;
      const pathParts = Array.isArray(file.path)
        ? file.path.filter((part): part is string => typeof part === 'string' && part.length > 0)
        : [];
      if (pathParts.length === 0) continue;
      rawFiles.push({ path: pathParts.join('/'), size });
    }
  } else if (typeof infoDict.length === 'number') {
    rawFiles.push({ path: name || 'file', size: infoDict.length });
  }

  if (rawFiles.length === 0) return null;

  const files: TorrentFileMeta[] = rawFiles.map((file) => ({
    path: file.path,
    name: file.path.split('/').pop() || file.path,
    size: file.size,
  }));
  const size = files.reduce((sum, file) => sum + file.size, 0);

  const collectedTrackers: string[] = [];
  const collectTrackers = (value: BValue | undefined) => {
    if (typeof value === 'string') {
      collectedTrackers.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) collectTrackers(item);
    }
  };
  collectTrackers(root.announce);
  collectTrackers(root['announce-list']);

  const wssTrackers = Array.from(
    new Set(
      collectedTrackers.filter(
        (tracker) => tracker.startsWith('wss://') || tracker.startsWith('ws://')
      )
    )
  );
  // Keep the public defaults too so browser clients can always find WebRTC peers.
  const trackers = Array.from(new Set([...wssTrackers, ...DEFAULT_WSS_TRACKERS]));

  try {
    const infoBytes = bytes.slice(infoBytesRange.start, infoBytesRange.end);
    const digest = await crypto.subtle.digest('SHA-1', infoBytes);
    const infohash = Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    const created =
      typeof root['creation date'] === 'number' && root['creation date'] > 0
        ? new Date(root['creation date'] * 1000).toISOString()
        : new Date().toISOString();
    return {
      infohash,
      name: name || files[0].name,
      size,
      files,
      trackers,
      createdAt: created,
    };
  } catch {
    return null;
  }
}

async function fetchOneTorrent(url: string): Promise<TorrentEntry | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/x-bittorrent, application/octet-stream' },
    });
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    const meta = await parseTorrentMetadata(buffer);
    if (!meta) return null;

    return {
      infohash: meta.infohash,
      name: meta.name,
      description:
        'Public-domain / Creative Commons media from WebTorrent free torrents.',
      size: meta.size,
      files: meta.files,
      category: inferCategoryFromFiles(meta.files.map((file) => file.name)),
      license: 'Public Domain / Creative Commons',
      visibility: 'public',
      source: 'network',
      createdAt: meta.createdAt,
      trackers: meta.trackers,
      magnetURI: buildMagnetURI({
        infohash: meta.infohash,
        name: meta.name,
        trackers: meta.trackers,
      }),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchExternalTorrents(): Promise<TorrentEntry[]> {
  if (typeof window === 'undefined') return [];
  if (typeof crypto === 'undefined' || !crypto.subtle) return [];
  const urls = EXTERNAL_WEBTORRENT_TORRENT_URLS;
  if (urls.length === 0) return [];

  const results = await Promise.all(urls.map((url) => fetchOneTorrent(url)));
  const byHash = new Map<string, TorrentEntry>();
  for (const entry of results) {
    if (entry) byHash.set(entry.infohash.toLowerCase(), entry);
  }
  return Array.from(byHash.values());
}
