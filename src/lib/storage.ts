import { openDB, type IDBPDatabase } from 'idb';
import type {
  MyFileRecord,
  MyFolderRecord,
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
  my_folders: {
    key: string;
    value: MyFolderRecord;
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
    dbPromise = openDB<FTorrentDB>('ftorrent-db', 4, {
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
        if (!db.objectStoreNames.contains('my_folders')) {
          db.createObjectStore('my_folders', { keyPath: 'id' });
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

export async function saveNetworkEntry(entry: TorrentEntry): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.put('network_catalog', {
    ...entry,
    infohash: entry.infohash.toLowerCase(),
    visibility: 'public',
    source: 'network',
  });
}

export async function saveNetworkEntries(entries: TorrentEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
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
}

export async function getNetworkEntries(): Promise<TorrentEntry[]> {
  const dbp = getDB();
  if (!dbp) return [];
  const db = await dbp;
  return db.getAll('network_catalog');
}

export async function deleteNetworkEntry(infohash: string): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.delete('network_catalog', infohash.toLowerCase());
}

export async function saveSavedSaveLocation(record: SavedSaveLocation): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.put('save_location', record, SAVE_LOCATION_KEY);
}

export async function getSavedSaveLocation(): Promise<SavedSaveLocation | null> {
  const dbp = getDB();
  if (!dbp) return null;
  const db = await dbp;
  return (await db.get('save_location', SAVE_LOCATION_KEY)) || null;
}

export async function deleteSavedSaveLocation(): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.delete('save_location', SAVE_LOCATION_KEY);
}

// --- Console MY FILES / MY FOLDER (local metadata library) ---

export async function getAllMyFiles(): Promise<MyFileRecord[]> {
  const dbp = getDB();
  if (!dbp) return [];
  const db = await dbp;
  return db.getAll('my_files');
}

export async function saveMyFile(record: MyFileRecord): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.put('my_files', record);
}

export async function deleteMyFile(id: string): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.delete('my_files', id);
}

export async function getAllMyFolders(): Promise<MyFolderRecord[]> {
  const dbp = getDB();
  if (!dbp) return [];
  const db = await dbp;
  return db.getAll('my_folders');
}

export async function saveMyFolder(record: MyFolderRecord): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.put('my_folders', record);
}

export async function deleteMyFolder(id: string): Promise<void> {
  const dbp = getDB();
  if (!dbp) return;
  const db = await dbp;
  await db.delete('my_folders', id);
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
    const net = await db.get('network_catalog', ih);
    if (net) return net;
  }
  return null;
}
