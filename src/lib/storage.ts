import { openDB, type IDBPDatabase } from 'idb';
import type {
  CatalogDocument,
  SavedHandleRecord,
  TorrentEntry,
} from '@/types/torrent';
import {
  DEFAULT_CATALOG_URL,
  FALLBACK_CATALOG_URL,
  STORAGE_KEYS,
} from './constants';

interface FTorrentDB {
  handles: {
    key: string;
    value: SavedHandleRecord;
  };
  catalog: {
    key: string;
    value: TorrentEntry;
  };
  private_history: {
    key: string;
    value: TorrentEntry;
  };
}

let dbPromise: Promise<IDBPDatabase<FTorrentDB>> | null = null;

function getDB(): Promise<IDBPDatabase<FTorrentDB>> | null {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<FTorrentDB>('ftorrent-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('handles')) {
          db.createObjectStore('handles', { keyPath: 'infohash' });
        }
        if (!db.objectStoreNames.contains('catalog')) {
          db.createObjectStore('catalog', { keyPath: 'infohash' });
        }
        if (!db.objectStoreNames.contains('private_history')) {
          db.createObjectStore('private_history', { keyPath: 'infohash' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveLocalHandles(record: SavedHandleRecord): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.put('handles', record);
}

export async function getLocalHandles(infohash: string): Promise<SavedHandleRecord | undefined> {
  const dbp = getDB();
  if (!dbp) return undefined;
  const db = await dbp;
  return db.get('handles', infohash.toLowerCase());
}

export async function getAllLocalHandles(): Promise<SavedHandleRecord[]> {
  const dbp = getDB();
  if (!dbp) return [];
  const db = await dbp;
  return db.getAll('handles');
}

export async function deleteLocalHandles(infohash: string): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.delete('handles', infohash.toLowerCase());
}

export async function savePublicEntry(entry: TorrentEntry): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.put('catalog', { ...entry, infohash: entry.infohash.toLowerCase(), visibility: 'public' });
}

export async function getLocalPublicEntries(): Promise<TorrentEntry[]> {
  const dbp = getDB();
  if (!dbp) return [];
  const db = await dbp;
  return db.getAll('catalog');
}

export async function deleteLocalPublicEntry(infohash: string): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.delete('catalog', infohash.toLowerCase());
}

export async function savePrivateHistoryEntry(entry: TorrentEntry): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.put('private_history', { ...entry, infohash: entry.infohash.toLowerCase(), visibility: 'private' });
}

export async function getPrivateHistoryEntries(): Promise<TorrentEntry[]> {
  const dbp = getDB();
  if (!dbp) return [];
  const db = await dbp;
  return db.getAll('private_history');
}

export async function deletePrivateHistoryEntry(infohash: string): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.delete('private_history', infohash.toLowerCase());
}

export async function getEntryByInfohash(infohash: string): Promise<TorrentEntry | null> {
  const ih = infohash.trim().toLowerCase();
  const dbp = getDB();
  if (dbp) {
    const db = await dbp;
    const pub = await db.get('catalog', ih);
    if (pub) return pub;
    const priv = await db.get('private_history', ih);
    if (priv) return priv;
  }
  const { entries } = await fetchCommunityCatalog();
  return entries.find((e) => e.infohash.toLowerCase() === ih) || null;
}

export function getConfiguredCatalogUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_CATALOG_URL;
  return window.localStorage.getItem(STORAGE_KEYS.catalogUrl) || DEFAULT_CATALOG_URL;
}

export async function fetchCommunityCatalog(): Promise<{
  entries: TorrentEntry[];
  source: 'github' | 'fallback';
  sourceUrl: string;
}> {
  const url = getConfiguredCatalogUrl();
  const tryFetch = async (target: string): Promise<CatalogDocument | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(target, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) return null;
      const json = (await res.json()) as CatalogDocument;
      if (json && Array.isArray(json.entries)) return json;
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const remote = await tryFetch(url);
  if (remote) {
    return {
      entries: remote.entries.map((e) => ({
        ...e,
        infohash: e.infohash.toLowerCase(),
        source: 'github' as const,
      })),
      source: 'github',
      sourceUrl: url,
    };
  }

  const fallback = await tryFetch(FALLBACK_CATALOG_URL);
  return {
    entries: (fallback?.entries || []).map((e) => ({
      ...e,
      infohash: e.infohash.toLowerCase(),
      source: 'catalog' as const,
    })),
    source: 'fallback',
    sourceUrl: FALLBACK_CATALOG_URL,
  };
}
