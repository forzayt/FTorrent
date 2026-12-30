export type TorrentVisibility = 'public' | 'private';

export type TorrentCategory =
  | 'video'
  | 'audio'
  | 'archive'
  | 'software'
  | 'documents'
  | 'dataset'
  | 'other';

export type TorrentSource = 'network' | 'local' | 'share-link';

export interface TorrentFileMeta {
  name: string;
  path: string;
  size: number;
}

export interface TorrentEntry {
  infohash: string;
  name: string;
  description?: string;
  size: number;
  files: TorrentFileMeta[];
  category: TorrentCategory;
  license?: string;
  visibility: TorrentVisibility;
  source: TorrentSource;
  createdAt: string;
  trackers: string[];
  magnetURI: string;
  hasLocalHandles?: boolean;
  /** Note indicating approximate size before torrent metadata arrives */
  metadataPending?: boolean;
}

export interface BlacklistEntry {
  infohash: string;
  reason: string;
  category: string;
  addedAt: string;
}

export interface BlacklistDocument {
  version: string;
  updatedAt: string;
  description?: string;
  entries: BlacklistEntry[];
}

export type BlacklistFetchMode = 'github' | 'fallback' | 'cache' | 'custom' | 'error';

export interface BlacklistSnapshot {
  document: BlacklistDocument;
  sourceUrl: string;
  mode: BlacklistFetchMode;
  fetchedAt: string;
  error?: string;
}

export type SwarmStatus = 'idle' | 'scraping' | 'ok' | 'unreachable';

export interface TrackerScrapeResult {
  tracker: string;
  status: 'ok' | 'timeout' | 'error';
  seeders?: number;
  leechers?: number;
  downloaded?: number;
  error?: string;
}

export interface SwarmStats {
  infohash: string;
  status: SwarmStatus;
  seeders: number | null;
  leechers: number | null;
  downloaded: number | null;
  checkedAt?: string;
  trackers: TrackerScrapeResult[];
}

export type TransferIntent = 'download' | 'seed' | 'contribute';

export type TransferState =
  | 'connecting'
  | 'metadata'
  | 'downloading'
  | 'seeding'
  | 'done'
  | 'paused'
  | 'error';

export interface ActiveTransferSnapshot {
  infohash: string;
  name: string;
  magnetURI: string;
  intent: TransferIntent;
  state: TransferState;
  progress: number; // 0..1
  downloaded: number;
  uploaded: number;
  totalSize: number;
  downloadSpeed: number; // bytes/sec
  uploadSpeed: number; // bytes/sec
  numPeers: number;
  ratio: number;
  timeRemaining: number; // ms or Infinity
  ready: boolean;
  done: boolean;
  pieceCount: number;
  verifiedPieces: number;
  /** Compact array of 0/1 states (sampled up to 64 buckets for visual bitfield) */
  pieceMap: number[];
  files: TorrentFileMeta[];
  startedAt: number;
  error?: string;
}

export interface SavedHandleRecord {
  infohash: string;
  name: string;
  kind: 'directory' | 'files';
  directoryHandle?: FileSystemDirectoryHandle;
  fileHandles?: FileSystemFileHandle[];
  visibility: TorrentVisibility;
  createdAt: string;
  totalSize: number;
  fileCount: number;
}

export interface SavedSaveLocation {
  name: string;
  directoryHandle: FileSystemDirectoryHandle;
  grantedAt: string;
}

export type MyFileStatus = 'Seeding' | 'Idle' | 'Active';

export interface MyFileRecord {
  id: string;
  /** Links the library row to its torrent entry / local handle when known. */
  infohash?: string;
  name: string;
  size: number;
  type: string;
  kind?: 'file' | 'folder';
  fileCount?: number;
  visibility: TorrentVisibility;
  status: MyFileStatus;
  createdAt: string;
  updatedAt: string;
  /** Magnet URI for entries added from URL, info hash, or magnet sources. */
  magnetURI?: string;
}

export interface SharePayload {
  v: 1;
  ih: string;
  n: string;
  s: number;
  c: TorrentCategory;
  d?: string;
  t: string;
  tr: string[];
  p: 1; // private
  f: Array<[string, number]>; // [relativePath, size]
}


