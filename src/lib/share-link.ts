import type { SharePayload, TorrentEntry } from '@/types/torrent';
import { DEFAULT_WSS_TRACKERS } from './constants';
import { isValidInfohash } from './format';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32ToHex(base32: string): string | null {
  const clean = base32.toUpperCase().replace(/=+$/, '').trim();
  let bits = '';
  for (const ch of clean) {
    const val = BASE32_ALPHABET.indexOf(ch);
    if (val === -1) return null;
    bits += val.toString(2).padStart(5, '0');
  }
  let hex = '';
  for (let i = 0; i + 4 <= bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex.length === 40 ? hex.toLowerCase() : null;
}

export function buildMagnetURI(opts: {
  infohash: string;
  name: string;
  trackers?: string[];
}): string {
  const ih = opts.infohash.trim().toLowerCase();
  const trackers = (opts.trackers && opts.trackers.length > 0 ? opts.trackers : DEFAULT_WSS_TRACKERS)
    .filter((t) => t.startsWith('wss://') || t.startsWith('ws://'));
  const params = new URLSearchParams();
  params.set('dn', opts.name || ih);
  for (const tr of trackers) {
    params.append('tr', tr);
  }
  return `magnet:?xt=urn:btih:${ih}&${params.toString()}`;
}

export function parseMagnetURI(raw: string): {
  infohash: string;
  name?: string;
  trackers: string[];
  magnetURI: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('magnet:?')) {
    if (isValidInfohash(trimmed)) {
      const ih = trimmed.toLowerCase();
      return {
        infohash: ih,
        trackers: [...DEFAULT_WSS_TRACKERS],
        magnetURI: buildMagnetURI({ infohash: ih, name: ih }),
      };
    }
    return null;
  }

  const query = trimmed.slice('magnet:?'.length);
  const params = new URLSearchParams(query);
  const xtValues = params.getAll('xt');
  let infohash: string | null = null;

  for (const xt of xtValues) {
    const lower = xt.toLowerCase();
    if (lower.startsWith('urn:btih:')) {
      const candidate = xt.slice('urn:btih:'.length).trim();
      if (/^[0-9a-fA-F]{40}$/.test(candidate)) {
        infohash = candidate.toLowerCase();
        break;
      }
      if (/^[A-Za-z2-7]{32}$/.test(candidate)) {
        infohash = base32ToHex(candidate);
        if (infohash) break;
      }
    }
  }

  if (!infohash) return null;

  const name = params.get('dn') || undefined;
  const trackers = params.getAll('tr').filter(Boolean);
  return {
    infohash,
    name,
    trackers: trackers.length > 0 ? trackers : [...DEFAULT_WSS_TRACKERS],
    magnetURI: trimmed,
  };
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Generates a self-contained link. Private links encode metadata inside the URL hash fragment
 * (`#ft=...`) so nothing is sent in HTTP request paths or stored on any server.
 */
export function buildShareLink(entry: TorrentEntry, origin?: string): string {
  const base =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://ftorrent.local');
  const payload: SharePayload = {
    v: 1,
    ih: entry.infohash.toLowerCase(),
    n: entry.name,
    s: entry.size,
    c: entry.category,
    d: entry.description ? entry.description.slice(0, 280) : undefined,
    t: entry.createdAt,
    tr: entry.trackers.slice(0, 6),
    p: 1,
    f: entry.files.slice(0, 40).map((f) => [f.path || f.name, f.size]),
  };

  if (entry.visibility === 'private') {
    const encoded = toBase64Url(JSON.stringify(payload));
    return `${base}/torrent/#ft=${encoded}`;
  }

  return `${base}/torrent/?ih=${encodeURIComponent(entry.infohash.toLowerCase())}#ft=${toBase64Url(
    JSON.stringify({ ...payload, p: 1 })
  )}`;
}

export function parseShareHash(hash: string): TorrentEntry | null {
  try {
    const clean = hash.startsWith('#') ? hash.slice(1) : hash;
    const match = clean.match(/(?:^|&)ft=([A-Za-z0-9\-_]+)/);
    if (!match) return null;
    const decoded = JSON.parse(fromBase64Url(match[1])) as Partial<SharePayload>;
    if (!decoded || decoded.v !== 1 || !decoded.ih || !isValidInfohash(decoded.ih)) {
      return null;
    }
    const trackers =
      Array.isArray(decoded.tr) && decoded.tr.length > 0 ? decoded.tr : [...DEFAULT_WSS_TRACKERS];
    const files = Array.isArray(decoded.f)
      ? decoded.f.map(([p, sz]) => ({
          path: String(p),
          name: String(p).split('/').pop() || String(p),
          size: Number(sz) || 0,
        }))
      : [];
    const ih = decoded.ih.toLowerCase();
    const name = decoded.n || ih;
    return {
      infohash: ih,
      name,
      description: decoded.d,
      size: Number(decoded.s) || files.reduce((acc, f) => acc + f.size, 0),
      files,
      category: decoded.c || 'other',
      visibility: 'private',
      source: 'share-link',
      createdAt: decoded.t || new Date().toISOString(),
      trackers,
      magnetURI: buildMagnetURI({ infohash: ih, name, trackers }),
    };
  } catch {
    return null;
  }
}
