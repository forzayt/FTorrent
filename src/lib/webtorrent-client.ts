'use client';

import type {
  ActiveTransferSnapshot,
  TorrentFileMeta,
  TransferIntent,
  TransferState,
} from '@/types/torrent';
import type {
  WebTorrentClient,
  WebTorrentConstructor,
  WebTorrentTorrent,
} from '@/types/webtorrent';
import { BITFIELD_BUCKETS, DEFAULT_WSS_TRACKERS } from './constants';

type Listener = (snapshots: ActiveTransferSnapshot[]) => void;

const MODULE_SRC = '/vendor/webtorrent.min.js';

let ctorPromise: Promise<WebTorrentConstructor> | null = null;
let clientInstance: WebTorrentClient | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

const intents = new Map<string, TransferIntent>();
const startedAtMap = new Map<string, number>();
const errorMap = new Map<string, string>();
const listeners = new Set<Listener>();

async function loadWebTorrentConstructor(): Promise<WebTorrentConstructor> {
  if (typeof window === 'undefined') {
    throw new Error('WebTorrent only runs in the browser.');
  }
  if (window.WebTorrent) return window.WebTorrent;
  if (ctorPromise) return ctorPromise;

  ctorPromise = (async () => {
    try {
      const mod = (await import(/* webpackIgnore: true */ MODULE_SRC)) as {
        default?: WebTorrentConstructor;
      };
      const Ctor = mod?.default;
      if (typeof Ctor !== 'function') {
        throw new Error('WebTorrent ESM default export is missing.');
      }
      window.WebTorrent = Ctor;
      return Ctor;
    } catch (err) {
      ctorPromise = null;
      throw new Error(
        `Could not load ${MODULE_SRC}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  })();

  return ctorPromise;
}

export async function getWebTorrentClient(): Promise<WebTorrentClient> {
  if (clientInstance) return clientInstance;
  const WebTorrent = await loadWebTorrentConstructor();
  clientInstance = new WebTorrent({
    tracker: {
      announce: DEFAULT_WSS_TRACKERS,
    },
    maxConns: 55,
  });

  clientInstance.on('error', (err) => {
    console.error('[FTorrent WebTorrent client error]', err);
    emit();
  });

  ensurePolling();
  return clientInstance;
}

function buildPieceMap(torrent: WebTorrentTorrent): {
  pieceCount: number;
  verifiedPieces: number;
  pieceMap: number[];
} {
  const pieceCount = Array.isArray(torrent.pieces) ? torrent.pieces.length : 0;
  if (pieceCount === 0 || !torrent.bitfield) {
    return {
      pieceCount,
      verifiedPieces: torrent.done ? pieceCount : 0,
      pieceMap: torrent.done ? Array(BITFIELD_BUCKETS).fill(1) : Array(BITFIELD_BUCKETS).fill(0),
    };
  }

  let verified = 0;
  for (let i = 0; i < pieceCount; i++) {
    try {
      if (torrent.bitfield.get(i)) verified++;
    } catch {
      break;
    }
  }

  const buckets = Math.min(BITFIELD_BUCKETS, pieceCount);
  const pieceMap: number[] = [];
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor((b * pieceCount) / buckets);
    const end = Math.max(start + 1, Math.floor(((b + 1) * pieceCount) / buckets));
    let have = 0;
    const total = end - start;
    for (let i = start; i < end; i++) {
      try {
        if (torrent.bitfield.get(i)) have++;
      } catch {
        break;
      }
    }
    pieceMap.push(have === total ? 1 : have > 0 ? 0.5 : 0);
  }

  return { pieceCount, verifiedPieces: verified, pieceMap };
}

function snapshotTorrent(t: WebTorrentTorrent): ActiveTransferSnapshot {
  const ih = (t.infoHash || '').toLowerCase();
  const intent = intents.get(ih) || 'download';
  const err = errorMap.get(ih);

  let state: TransferState = 'connecting';
  if (err) {
    state = 'error';
  } else if (t.paused) {
    state = 'paused';
  } else if (t.done || intent === 'seed') {
    if (t.done && intent === 'download') {
      // Downloads are download-only; never report them as seeding.
      state = 'done';
    } else {
      state = t.ready || t.done ? 'seeding' : 'metadata';
    }
  } else if (!t.ready) {
    state = t.numPeers > 0 ? 'metadata' : 'connecting';
  } else {
    state = 'downloading';
  }

  const files: TorrentFileMeta[] = Array.isArray(t.files)
    ? t.files.map((f) => ({ name: f.name, path: f.path || f.name, size: f.length || 0 }))
    : [];

  const { pieceCount, verifiedPieces, pieceMap } = buildPieceMap(t);

  return {
    infohash: ih,
    name: t.name || ih || 'Resolving metadata…',
    magnetURI: t.magnetURI || '',
    intent,
    state,
    progress: Number.isFinite(t.progress) ? t.progress : 0,
    downloaded: t.downloaded || 0,
    uploaded: t.uploaded || 0,
    totalSize: t.length || 0,
    downloadSpeed: t.downloadSpeed || 0,
    uploadSpeed: t.uploadSpeed || 0,
    numPeers: t.numPeers || 0,
    ratio: Number.isFinite(t.ratio) ? t.ratio : 0,
    timeRemaining: Number.isFinite(t.timeRemaining) ? t.timeRemaining : Infinity,
    ready: Boolean(t.ready),
    done: Boolean(t.done),
    pieceCount,
    verifiedPieces,
    pieceMap,
    files,
    startedAt: startedAtMap.get(ih) || Date.now(),
    error: err,
  };
}

export function getActiveSnapshots(): ActiveTransferSnapshot[] {
  if (!clientInstance) return [];
  return clientInstance.torrents
    .filter((t) => Boolean(t.infoHash))
    .map(snapshotTorrent)
    .sort((a, b) => b.startedAt - a.startedAt);
}

export function getLiveTorrentInstance(infohash: string): WebTorrentTorrent | null {
  if (!clientInstance) return null;
  const target = infohash.trim().toLowerCase();
  return clientInstance.torrents.find((t) => (t.infoHash || '').toLowerCase() === target) || null;
}

function emit(): void {
  const snaps = getActiveSnapshots();
  for (const listener of listeners) {
    listener(snaps);
  }
}

function ensurePolling(): void {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    if (!clientInstance || clientInstance.torrents.length === 0) return;
    emit();
  }, 850);
}

export function subscribeTransfers(listener: Listener): () => void {
  listeners.add(listener);
  listener(getActiveSnapshots());
  return () => {
    listeners.delete(listener);
  };
}

export async function startDownloadOrContribute(opts: {
  magnetURI: string;
  infohash?: string;
  intent: 'download' | 'contribute';
  trackers?: string[];
}): Promise<ActiveTransferSnapshot> {
  const client = await getWebTorrentClient();
  const existingHash = opts.infohash?.toLowerCase();
  if (existingHash) {
    const existing = getLiveTorrentInstance(existingHash);
    if (existing) {
      if (opts.intent === 'contribute') {
        intents.set(existingHash, 'contribute');
      }
      emit();
      return snapshotTorrent(existing);
    }
  }

  const announce =
    opts.trackers && opts.trackers.length > 0 ? opts.trackers : DEFAULT_WSS_TRACKERS;

  return new Promise((resolve, reject) => {
    let settled = false;
    try {
      const torrent = client.add(opts.magnetURI, { announce });
      const earlyHash = (existingHash || torrent.infoHash || '').toLowerCase();
      if (earlyHash) {
        intents.set(earlyHash, opts.intent);
        startedAtMap.set(earlyHash, Date.now());
        errorMap.delete(earlyHash);
      }

      const wire = (t: WebTorrentTorrent) => {
        const ih = (t.infoHash || earlyHash).toLowerCase();
        if (ih) {
          intents.set(ih, opts.intent);
          if (!startedAtMap.has(ih)) startedAtMap.set(ih, Date.now());
        }
        emit();
        if (!settled) {
          settled = true;
          resolve(snapshotTorrent(t));
        }
      };

      torrent.on('infoHash', () => wire(torrent));
      torrent.on('metadata', () => emit());
      torrent.on('ready', () => emit());
      torrent.on('done', () => emit());
      torrent.on('download', () => {});
      torrent.on('upload', () => {});
      torrent.on('error', (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        const ih = (torrent.infoHash || earlyHash).toLowerCase();
        if (ih) errorMap.set(ih, msg);
        emit();
        if (!settled) {
          settled = true;
          reject(new Error(msg));
        }
      });

      // Fallback if infoHash is emitted asynchronously or already present
      setTimeout(() => {
        if (!settled && torrent.infoHash) {
          wire(torrent);
        } else if (!settled && earlyHash) {
          settled = true;
          emit();
          resolve(snapshotTorrent(torrent));
        }
      }, 600);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export async function seedLocalFiles(opts: {
  files: File[];
  name: string;
  comment?: string;
  trackers?: string[];
  isPrivate?: boolean;
}): Promise<{
  snapshot: ActiveTransferSnapshot;
  torrent: WebTorrentTorrent;
}> {
  const client = await getWebTorrentClient();
  const announce =
    opts.trackers && opts.trackers.length > 0 ? opts.trackers : DEFAULT_WSS_TRACKERS;

  return new Promise((resolve, reject) => {
    try {
      const torrent = client.seed(
        opts.files,
        {
          name: opts.name,
          comment: opts.comment,
          announce,
          private: Boolean(opts.isPrivate),
          createdBy: 'FTorrent Browser Client',
        },
        (seeded) => {
          const ih = seeded.infoHash.toLowerCase();
          intents.set(ih, 'seed');
          startedAtMap.set(ih, Date.now());
          errorMap.delete(ih);
          emit();
          resolve({ snapshot: snapshotTorrent(seeded), torrent: seeded });
        }
      );

      torrent.on('error', (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (torrent.infoHash) errorMap.set(torrent.infoHash.toLowerCase(), msg);
        emit();
        reject(new Error(msg));
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function pauseOrResumeTransfer(infohash: string): void {
  const t = getLiveTorrentInstance(infohash);
  if (!t) return;
  if (t.paused) {
    t.resume?.();
  } else {
    t.pause?.();
  }
  emit();
}

export function removeTransfer(infohash: string): Promise<void> {
  const ih = infohash.trim().toLowerCase();
  return new Promise((resolve) => {
    if (!clientInstance) {
      resolve();
      return;
    }
    intents.delete(ih);
    startedAtMap.delete(ih);
    errorMap.delete(ih);
    try {
      clientInstance.remove(ih, { destroyStore: true }, () => {
        emit();
        resolve();
      });
    } catch {
      emit();
      resolve();
    }
  });
}
