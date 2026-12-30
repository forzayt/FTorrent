export interface WebTorrentFile {
  name: string;
  path: string;
  length: number;
  downloaded: number;
  progress: number;
  done: boolean;
  getBlob(cb: (err: Error | null, blob?: Blob) => void): void;
  getBlobURL(cb: (err: Error | null, url?: string) => void): void;
  getBuffer(cb: (err: Error | null, buffer?: Uint8Array) => void): void;
  arrayBuffer(): Promise<ArrayBuffer>;
  blob(): Promise<Blob>;
  stream?: () => ReadableStream<Uint8Array>;
  appendTo?(elem: HTMLElement | string, opts?: Record<string, unknown>, cb?: (err: Error | null) => void): void;
  renderTo?(elem: HTMLElement | string, opts?: Record<string, unknown>, cb?: (err: Error | null) => void): void;
}

export interface WebTorrentBitfield {
  buffer?: Uint8Array;
  get(index: number): boolean;
}

export interface WebTorrentTorrent {
  infoHash: string;
  magnetURI: string;
  torrentFileBlobURL?: string;
  torrentFile?: Uint8Array;
  name: string;
  length: number;
  downloaded: number;
  uploaded: number;
  downloadSpeed: number;
  uploadSpeed: number;
  progress: number;
  ratio: number;
  numPeers: number;
  timeRemaining: number;
  ready: boolean;
  done: boolean;
  paused: boolean;
  pieceLength: number;
  pieces: Array<unknown>;
  bitfield?: WebTorrentBitfield;
  files: WebTorrentFile[];
  announce: string[];
  on(event: string, listener: (...args: unknown[]) => void): void;
  off?(event: string, listener: (...args: unknown[]) => void): void;
  destroy(opts?: { destroyStore?: boolean }, cb?: (err?: Error | null) => void): void;
  pause?(): void;
  resume?(): void;
}

export interface WebTorrentClient {
  torrents: WebTorrentTorrent[];
  downloadSpeed: number;
  uploadSpeed: number;
  progress: number;
  ratio: number;
  add(
    torrentId: string | Uint8Array | File,
    opts?: { announce?: string[]; maxWebConns?: number },
    onTorrent?: (torrent: WebTorrentTorrent) => void
  ): WebTorrentTorrent;
  seed(
    input: File[] | FileList | File,
    opts?: {
      name?: string;
      comment?: string;
      announce?: string[];
      private?: boolean;
      createdBy?: string;
    },
    onSeed?: (torrent: WebTorrentTorrent) => void
  ): WebTorrentTorrent;
  get(torrentId: string): Promise<WebTorrentTorrent | null> | WebTorrentTorrent | null;
  remove(torrentId: string, opts?: { destroyStore?: boolean }, cb?: (err?: Error | null) => void): void;
  destroy(cb?: (err?: Error | null) => void): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
}

export type WebTorrentConstructor = new (opts?: {
  tracker?: { announce?: string[]; rtcConfig?: RTCConfiguration };
  maxConns?: number;
}) => WebTorrentClient;

declare global {
  interface Window {
    WebTorrent?: WebTorrentConstructor;
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
      startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
    }) => Promise<FileSystemDirectoryHandle>;
    showOpenFilePicker?: (options?: {
      multiple?: boolean;
      excludeAcceptAllOption?: boolean;
    }) => Promise<FileSystemFileHandle[]>;
  }

  interface FileSystemHandle {
    queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
    requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  }

  interface FileSystemDirectoryHandle {
    values(): AsyncIterableIterator<FileSystemHandle>;
    entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
    getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle>;
    getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandle>;
  }
}
