import { openDB, type IDBPDatabase } from 'idb';
import type {
  MyFileRecord,
  SavedHandleRecord,
  SavedSaveLocation,
  TorrentEntry,
} from '@/types/torrent';

const SAVE_LOCATION_KEY = 'default';

interface FTorrentDB {
  handles: {
    key: string;
    value: SavedHandleRecord;
  };
  catalog: {
    key: string;
    value: TorrentEntry;
  };
  network_catalog: {
    key: string;
    value: TorrentEntry;
  };
  save_location: {
    key: string;
    value: SavedSaveLocation;
  };
  my_files: {
    key: string;
    value: MyFileRecord;
  };
  private_history: {
    key: string;
    value: TorrentEntry;
  };
}

let dbPromise: Promise<IDBPDatabase<FTorrentDB>> | null = null;

function openFTorrentDB(): Promise<IDBPDatabase<FTorrentDB>> {
  const promise = openDB<FTorrentDB>('ftorrent-db', 4, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('handles')) {
        db.createObjectStore('handles', { keyPath: 'infohash' });
      }
      if (!db.objectStoreNames.contains('catalog')) {
        db.createObjectStore('catalog', { keyPath: 'infohash' });
      }
      if (!db.objectStoreNames.contains('network_catalog')) {
        db.createObjectStore('network_catalog', { keyPath: 'infohash' });
      }
      if (!db.objectStoreNames.contains('save_location')) {
        db.createObjectStore('save_location');
      }
      if (!db.objectStoreNames.contains('my_files')) {
        db.createObjectStore('my_files', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('private_history')) {
        db.createObjectStore('private_history', { keyPath: 'infohash' });
      }
    },
    blocking() {
      // Another tab wants to upgrade/delete the database. Close this connection
      // so it does not stay open in a "closing" state.
      if (dbPromise === promise) dbPromise = null;
      void promise.then((db) => db.close()).catch(() => {});
    },
    terminated() {
      if (dbPromise === promise) dbPromise = null;
    },
  });
  void promise.catch(() => {
    if (dbPromise === promise) dbPromise = null;
  });
  return promise;
}

function getDB(): Promise<IDBPDatabase<FTorrentDB>> | null {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openFTorrentDB();
  }
  return dbPromise;
}

function isConnectionClosingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name || '';
  const message = (err as { message?: string }).message || '';
  return (
    name === 'InvalidStateError' ||
    /database connection is closing/i.test(message) ||
    /connection is closing/i.test(message)
  );
}

async function withDB<T>(
  fallback: T,
  fn: (db: IDBPDatabase<FTorrentDB>) => Promise<T>
): Promise<T> {
  const run = async (): Promise<T> => {
    const dbp = getDB();
    if (!dbp) return fallback;
    const db = await dbp;
    return fn(db);
  };

  try {
    return await run();
  } catch (err) {
    if (!isConnectionClosingError(err)) throw err;
    // Connection was closed by a tab upgrade/reload; reopen once and retry.
    dbPromise = null;
    return run();
  }
}

export async function saveLocalHandles(record: SavedHandleRecord): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.put('handles', record);
  });
}

export async function getLocalHandles(infohash: string): Promise<SavedHandleRecord | undefined> {
  return withDB<SavedHandleRecord | undefined>(undefined, (db) =>
    db.get('handles', infohash.toLowerCase())
  );
}

export async function getAllLocalHandles(): Promise<SavedHandleRecord[]> {
  return withDB<SavedHandleRecord[]>([], (db) => db.getAll('handles'));
}

export async function deleteLocalHandles(infohash: string): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.delete('handles', infohash.toLowerCase());
  });
}

export async function savePublicEntry(entry: TorrentEntry): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.put('catalog', {
      ...entry,
      infohash: entry.infohash.toLowerCase(),
      visibility: 'public',
    });
  });
}

export async function getLocalPublicEntries(): Promise<TorrentEntry[]> {
  return withDB<TorrentEntry[]>([], (db) => db.getAll('catalog'));
}

export async function deleteLocalPublicEntry(infohash: string): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.delete('catalog', infohash.toLowerCase());
  });
}

export async function saveNetworkEntry(entry: TorrentEntry): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.put('network_catalog', {
      ...entry,
      infohash: entry.infohash.toLowerCase(),
      visibility: 'public',
      source: 'network',
    });
  });
}

export async function saveNetworkEntries(entries: TorrentEntry[]): Promise<void> {
  if (entries.length === 0) return;
  await withDB<void>(undefined, async (db) => {
    const tx = db.transaction('network_catalog', 'readwrite');
    for (const entry of entries) {
      void tx.store.put({
        ...entry,
        infohash: entry.infohash.toLowerCase(),
        visibility: 'public',
        source: 'network',
      });
    }
    await tx.done;
  });
}

export async function getNetworkEntries(): Promise<TorrentEntry[]> {
  return withDB<TorrentEntry[]>([], (db) => db.getAll('network_catalog'));
}

export async function deleteNetworkEntry(infohash: string): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.delete('network_catalog', infohash.toLowerCase());
  });
}

export async function saveSavedSaveLocation(record: SavedSaveLocation): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.put('save_location', record, SAVE_LOCATION_KEY);
  });
}

export async function getSavedSaveLocation(): Promise<SavedSaveLocation | null> {
  return withDB<SavedSaveLocation | null>(null, async (db) => {
    return (await db.get('save_location', SAVE_LOCATION_KEY)) || null;
  });
}

export async function deleteSavedSaveLocation(): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.delete('save_location', SAVE_LOCATION_KEY);
  });
}

// --- Console MY FILES (local metadata library) ---

export async function getAllMyFiles(): Promise<MyFileRecord[]> {
  return withDB<MyFileRecord[]>([], (db) => db.getAll('my_files'));
}

export async function saveMyFile(record: MyFileRecord): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.put('my_files', record);
  });
}

export async function deleteMyFile(id: string): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.delete('my_files', id);
  });
}

export async function deleteMyFilesByInfohash(infohash: string): Promise<void> {
  const ih = infohash.trim().toLowerCase();
  if (!ih) return;
  await withDB<void>(undefined, async (db) => {
    const all = await db.getAll('my_files');
    const matches = all.filter((f) => f.infohash?.toLowerCase() === ih);
    if (matches.length === 0) return;
    const tx = db.transaction('my_files', 'readwrite');
    for (const record of matches) {
      void tx.store.delete(record.id);
    }
    await tx.done;
  });
}

export async function savePrivateHistoryEntry(entry: TorrentEntry): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.put('private_history', {
      ...entry,
      infohash: entry.infohash.toLowerCase(),
      visibility: 'private',
    });
  });
}

export async function getPrivateHistoryEntries(): Promise<TorrentEntry[]> {
  return withDB<TorrentEntry[]>([], (db) => db.getAll('private_history'));
}

export async function deletePrivateHistoryEntry(infohash: string): Promise<void> {
  await withDB<void>(undefined, async (db) => {
    await db.delete('private_history', infohash.toLowerCase());
  });
}

export async function getEntryByInfohash(infohash: string): Promise<TorrentEntry | null> {
  const ih = infohash.trim().toLowerCase();
  return withDB<TorrentEntry | null>(null, async (db) => {
    const pub = await db.get('catalog', ih);
    if (pub) return pub;
    const priv = await db.get('private_history', ih);
    if (priv) return priv;
    const net = await db.get('network_catalog', ih);
    if (net) return net;
    return null;
  });
}
