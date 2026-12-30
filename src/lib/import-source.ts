import type { TorrentFileMeta } from '@/types/torrent';
import { DEFAULT_WSS_TRACKERS } from './constants';
import { parseTorrentMetadata } from './external-feed';
import { buildMagnetURI, parseMagnetURI } from './share-link';

export type ImportSourceMode = 'url' | 'infohash' | 'magnet';

export interface VerifiedTorrentSource {
  infohash: string;
  name: string;
  size: number;
  files: TorrentFileMeta[];
  trackers: string[];
  magnetURI: string;
  source: ImportSourceMode;
}

const MAX_TORRENT_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15000;

async function verifyTorrentUrl(raw: string): Promise<VerifiedTorrentSource> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(raw);
  } catch {
    throw new Error('Enter a valid http(s) URL.');
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Only http:// and https:// torrent URLs are supported.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/x-bittorrent, application/octet-stream' },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Timed out while fetching the torrent URL.');
    }
    throw new Error('Could not fetch the torrent URL. The host may block cross-origin requests.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`Torrent URL returned HTTP ${response.status}.`);
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > MAX_TORRENT_BYTES) {
    throw new Error('Torrent file is too large (max 10 MB).');
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error('The URL returned an empty response.');
  }
  if (buffer.byteLength > MAX_TORRENT_BYTES) {
    throw new Error('Torrent file is too large (max 10 MB).');
  }

  let meta;
  try {
    meta = await parseTorrentMetadata(buffer);
  } catch {
    meta = null;
  }
  if (!meta || !meta.infohash) {
    throw new Error('The URL did not return a valid .torrent file.');
  }

  const infohash = meta.infohash.toLowerCase();
  const name = meta.name || meta.files[0]?.name || infohash;
  return {
    infohash,
    name,
    size: meta.size,
    files: meta.files,
    trackers: meta.trackers,
    magnetURI: buildMagnetURI({ infohash, name, trackers: meta.trackers }),
    source: 'url',
  };
}

function verifyMagnet(raw: string): VerifiedTorrentSource {
  if (!/^magnet:\?/i.test(raw)) {
    throw new Error('Enter a magnet URI starting with magnet:?.');
  }
  const parsed = parseMagnetURI(raw);
  if (!parsed) {
    throw new Error('Invalid magnet URI — missing a valid xt=urn:btih infohash.');
  }
  const infohash = parsed.infohash.toLowerCase();
  const name = parsed.name?.trim() || `Torrent ${infohash.slice(0, 8)}`;
  return {
    infohash,
    name,
    size: 0,
    files: [],
    trackers: parsed.trackers,
    magnetURI: parsed.magnetURI,
    source: 'magnet',
  };
}

function verifyInfohash(raw: string): VerifiedTorrentSource {
  let infohash: string | null = null;
  if (/^[0-9a-fA-F]{40}$/.test(raw)) {
    infohash = raw.toLowerCase();
  } else if (/^[A-Za-z2-7]{32}$/.test(raw)) {
    infohash = parseMagnetURI(`magnet:?xt=urn:btih:${raw}`)?.infohash ?? null;
  }
  if (!infohash) {
    throw new Error('Enter a valid 40-character hex or 32-character base32 infohash.');
  }
  const name = `Torrent ${infohash.slice(0, 8)}`;
  const trackers = [...DEFAULT_WSS_TRACKERS];
  return {
    infohash,
    name,
    size: 0,
    files: [],
    trackers,
    magnetURI: buildMagnetURI({ infohash, name, trackers }),
    source: 'infohash',
  };
}

/**
 * Validate user input for My Files import sources before anything is saved.
 * URL sources are fetched and parsed as real .torrent files so the infohash is
 * computed from the actual metadata rather than trusted from the input.
 */
export async function verifyTorrentSource(
  mode: ImportSourceMode,
  rawInput: string
): Promise<VerifiedTorrentSource> {
  const raw = rawInput.trim();
  if (!raw) {
    throw new Error('Paste a value to verify first.');
  }
  if (mode === 'url') return verifyTorrentUrl(raw);
  if (mode === 'magnet') return verifyMagnet(raw);
  return verifyInfohash(raw);
}
