import type { TorrentFileMeta } from '@/types/torrent';

export interface SelectedLocalSource {
  kind: 'directory' | 'files';
  name: string;
  files: File[];
  metas: TorrentFileMeta[];
  totalSize: number;
  directoryHandle?: FileSystemDirectoryHandle;
  fileHandles?: FileSystemFileHandle[];
  viaFsAccess: boolean;
}

export function isFsAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.showDirectoryPicker === 'function' &&
    typeof window.showOpenFilePicker === 'function'
  );
}

export function isWebRTCSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function';
}

export async function queryHandlePermission(
  handle: FileSystemHandle,
  mode: 'read' | 'readwrite' = 'read'
): Promise<boolean> {
  if (typeof handle.queryPermission !== 'function') return true;
  try {
    return (await handle.queryPermission({ mode })) === 'granted';
  } catch {
    return false;
  }
}

export async function verifyHandlePermission(
  handle: FileSystemHandle,
  mode: 'read' | 'readwrite' = 'read'
): Promise<boolean> {
  if (typeof handle.queryPermission !== 'function') return true;
  const current = await handle.queryPermission({ mode });
  if (current === 'granted') return true;
  if (typeof handle.requestPermission === 'function') {
    const requested = await handle.requestPermission({ mode });
    return requested === 'granted';
  }
  return false;
}

/**
 * Asks the user to pick the local folder used for saving completed torrents
 * and for read/write access while seeding, leeching, or contributing pieces.
 * Must be called from a user gesture (showDirectoryPicker requirement).
 */
export async function pickSaveLocationDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
    throw new Error(
      'File System Access API (showDirectoryPicker) is not supported in this browser. Use desktop Chrome or Edge.'
    );
  }
  return window.showDirectoryPicker({ id: 'ftorrent-save', mode: 'readwrite' });
}

/**
 * WebTorrent/create-torrent reads `file.fullPath` to build the torrent's
 * folder tree. Browser `File` objects only expose `name` (and directory-picker
 * files expose `webkitRelativePath`), so copy the relative path onto each File
 * before seeding.
 */
export function withUploadPath(file: File, fullPath: string): File {
  const cleanPath = fullPath.replace(/\\/g, '/').replace(/^\/+/, '');
  try {
    Object.defineProperty(file, 'fullPath', {
      value: cleanPath,
      configurable: true,
      enumerable: true,
      writable: true,
    });
  } catch {
    const target = file as File & { fullPath?: string };
    try {
      target.fullPath = cleanPath;
    } catch {
      // ignore if the File object is not extensible
    }
  }
  return file;
}

/**
 * Recursively collects File references from a FileSystemDirectoryHandle
 * WITHOUT copying file bytes into browser storage (IndexedDB/OPFS).
 */
export async function readDirectoryFiles(
  dirHandle: FileSystemDirectoryHandle,
  prefix = ''
): Promise<{ files: File[]; metas: TorrentFileMeta[]; totalSize: number }> {
  const files: File[] = [];
  const metas: TorrentFileMeta[] = [];
  let totalSize = 0;

  for await (const [entryName, handle] of dirHandle.entries()) {
    if (entryName === '.DS_Store' || entryName === 'Thumbs.db') continue;
    const relPath = prefix ? `${prefix}/${entryName}` : entryName;
    if (handle.kind === 'file') {
      const fileHandle = handle as FileSystemFileHandle;
      const file = withUploadPath(await fileHandle.getFile(), relPath);
      files.push(file);
      metas.push({ name: file.name, path: relPath, size: file.size });
      totalSize += file.size;
    } else if (handle.kind === 'directory') {
      const nested = await readDirectoryFiles(handle as FileSystemDirectoryHandle, relPath);
      files.push(...nested.files);
      metas.push(...nested.metas);
      totalSize += nested.totalSize;
    }
  }

  return { files, metas, totalSize };
}

export async function pickLocalDirectory(): Promise<SelectedLocalSource | null> {
  if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
    throw new Error('File System Access API (showDirectoryPicker) is not supported in this browser.');
  }

  const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
  const { files, metas, totalSize } = await readDirectoryFiles(dirHandle, dirHandle.name);

  return {
    kind: 'directory',
    name: dirHandle.name,
    files,
    metas,
    totalSize,
    directoryHandle: dirHandle,
    viaFsAccess: true,
  };
}

export async function pickLocalFiles(): Promise<SelectedLocalSource | null> {
  if (typeof window === 'undefined' || typeof window.showOpenFilePicker !== 'function') {
    throw new Error('File System Access API (showOpenFilePicker) is not supported in this browser.');
  }

  const fileHandles = await window.showOpenFilePicker({ multiple: true });
  const files: File[] = [];
  const metas: TorrentFileMeta[] = [];
  let totalSize = 0;

  for (const handle of fileHandles) {
    const file = await handle.getFile();
    files.push(withUploadPath(file, file.name));
    metas.push({ name: file.name, path: file.name, size: file.size });
    totalSize += file.size;
  }

  const name =
    files.length === 1
      ? files[0].name
      : `${files[0]?.name || 'bundle'} (+${Math.max(files.length - 1, 0)} files)`;

  return {
    kind: 'files',
    name,
    files,
    metas,
    totalSize,
    fileHandles,
    viaFsAccess: true,
  };
}

export function sourceFromFileList(list: FileList | File[], kind: 'directory' | 'files' = 'files'): SelectedLocalSource {
  const raw = Array.from(list).filter(
    (f) => f.name !== '.DS_Store' && f.name !== 'Thumbs.db'
  );
  const arr = raw.map((f) =>
    withUploadPath(
      f,
      (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
    )
  );
  const metas: TorrentFileMeta[] = arr.map((f) => ({
    name: f.name,
    path: (f as File & { webkitRelativePath?: string; fullPath?: string }).fullPath || f.name,
    size: f.size,
  }));
  const totalSize = arr.reduce((acc, f) => acc + f.size, 0);
  const firstRel = metas[0]?.path || '';
  const folderName = kind === 'directory' && firstRel.includes('/') ? firstRel.split('/')[0] : '';
  const name =
    folderName ||
    (arr.length === 1
      ? arr[0].name
      : `${arr[0]?.name || 'bundle'} (+${Math.max(arr.length - 1, 0)} files)`);

  return {
    kind,
    name,
    files: arr,
    metas,
    totalSize,
    viaFsAccess: false,
  };
}

/**
 * Streams a single completed WebTorrent file directly to a user-selected local directory
 * using FileSystemWritableFileStream (desktop Chrome/Edge).
 */
export async function saveBlobToDirectory(
  dirHandle: FileSystemDirectoryHandle,
  relativePath: string,
  blob: Blob
): Promise<void> {
  const segments = relativePath.split('/').filter(Boolean);
  let currentDir = dirHandle;
  for (let i = 0; i < segments.length - 1; i++) {
    currentDir = await currentDir.getDirectoryHandle(segments[i], { create: true });
  }
  const fileName = segments[segments.length - 1] || 'download.bin';
  const fileHandle = await currentDir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
