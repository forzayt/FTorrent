'use client';

export type SaveFolderEntryKind = 'file' | 'directory';

export interface SaveFolderEntry {
  name: string;
  kind: SaveFolderEntryKind;
  /** File size in bytes, or recursive total size for directories. */
  size: number;
  /** Newest modification timestamp inside the entry, when available. */
  lastModified: number | null;
  /** Recursive file count (1 for a regular file). */
  fileCount: number;
  mimeType?: string;
}

export interface SaveFolderUsage {
  bytes: number;
  files: number;
  folders: number;
}

export function validateSaveFolderName(rawName: string): string | null {
  const name = rawName.trim();
  if (!name) return 'Name cannot be empty.';
  if (name === '.' || name === '..') return 'Name cannot be "." or "..".';
  if (/[\\/]/.test(name)) return 'Name cannot contain "/" or "\\".';
  if (name.length > 255) return 'Name is too long.';
  return null;
}

export async function resolveSaveFolderPath(
  root: FileSystemDirectoryHandle,
  segments: string[]
): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const segment of segments) {
    const problem = validateSaveFolderName(segment);
    if (problem) throw new Error(problem);
    current = await current.getDirectoryHandle(segment);
  }
  return current;
}

export async function saveFolderEntryExists(
  parent: FileSystemDirectoryHandle,
  name: string
): Promise<boolean> {
  for await (const [entryName] of parent.entries()) {
    if (entryName === name) return true;
  }
  return false;
}

export async function measureSaveFolder(
  dir: FileSystemDirectoryHandle
): Promise<SaveFolderUsage & { lastModified: number | null }> {
  let bytes = 0;
  let files = 0;
  let folders = 0;
  let lastModified = 0;

  for await (const [, handle] of dir.entries()) {
    if (handle.kind === 'file') {
      try {
        const file = await (handle as FileSystemFileHandle).getFile();
        bytes += file.size;
        files += 1;
        if (file.lastModified > lastModified) lastModified = file.lastModified;
      } catch {
        files += 1;
      }
    } else {
      folders += 1;
      const nested = await measureSaveFolder(handle as FileSystemDirectoryHandle);
      bytes += nested.bytes;
      files += nested.files;
      folders += nested.folders;
      if (nested.lastModified && nested.lastModified > lastModified) {
        lastModified = nested.lastModified;
      }
    }
  }

  return { bytes, files, folders, lastModified: lastModified || null };
}

export async function listSaveFolderEntries(
  dir: FileSystemDirectoryHandle
): Promise<SaveFolderEntry[]> {
  const entries: SaveFolderEntry[] = [];

  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === 'file') {
      try {
        const file = await (handle as FileSystemFileHandle).getFile();
        entries.push({
          name,
          kind: 'file',
          size: file.size,
          lastModified: file.lastModified || null,
          fileCount: 1,
          mimeType: file.type || undefined,
        });
      } catch {
        entries.push({
          name,
          kind: 'file',
          size: 0,
          lastModified: null,
          fileCount: 1,
        });
      }
    } else {
      const nested = await measureSaveFolder(handle as FileSystemDirectoryHandle);
      entries.push({
        name,
        kind: 'directory',
        size: nested.bytes,
        lastModified: nested.lastModified,
        fileCount: nested.files,
      });
    }
  }

  return entries.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export async function createSaveFolder(
  parent: FileSystemDirectoryHandle,
  name: string
): Promise<FileSystemDirectoryHandle> {
  const problem = validateSaveFolderName(name);
  if (problem) throw new Error(problem);
  const clean = name.trim();
  if (await saveFolderEntryExists(parent, clean)) {
    throw new Error(`"${clean}" already exists in this folder.`);
  }
  return parent.getDirectoryHandle(clean, { create: true });
}

export async function writeSaveFolderFile(
  parent: FileSystemDirectoryHandle,
  name: string,
  blob: Blob
): Promise<void> {
  const problem = validateSaveFolderName(name);
  if (problem) throw new Error(problem);
  const handle = await parent.getFileHandle(name.trim(), { create: true });
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function readSaveFolderFile(
  parent: FileSystemDirectoryHandle,
  name: string
): Promise<File> {
  const handle = await parent.getFileHandle(name);
  return handle.getFile();
}

export async function deleteSaveFolderEntry(
  parent: FileSystemDirectoryHandle,
  name: string,
  kind: SaveFolderEntryKind
): Promise<void> {
  if (kind === 'directory') {
    await parent.removeEntry(name, { recursive: true });
  } else {
    await parent.removeEntry(name);
  }
}

async function copyDirectoryContents(
  source: FileSystemDirectoryHandle,
  destination: FileSystemDirectoryHandle
): Promise<void> {
  for await (const [name, handle] of source.entries()) {
    if (handle.kind === 'file') {
      const file = await (handle as FileSystemFileHandle).getFile();
      const target = await destination.getFileHandle(name, { create: true });
      const writable = await target.createWritable();
      await writable.write(file);
      await writable.close();
    } else {
      const targetDir = await destination.getDirectoryHandle(name, { create: true });
      await copyDirectoryContents(handle as FileSystemDirectoryHandle, targetDir);
    }
  }
}

export async function renameSaveFolderEntry(
  parent: FileSystemDirectoryHandle,
  oldName: string,
  newName: string,
  kind: SaveFolderEntryKind
): Promise<void> {
  const problem = validateSaveFolderName(newName);
  if (problem) throw new Error(problem);
  const clean = newName.trim();
  if (clean === oldName) return;
  if (await saveFolderEntryExists(parent, clean)) {
    throw new Error(`"${clean}" already exists in this folder.`);
  }

  if (kind === 'file') {
    const file = await readSaveFolderFile(parent, oldName);
    const target = await parent.getFileHandle(clean, { create: true });
    try {
      const writable = await target.createWritable();
      await writable.write(file);
      await writable.close();
    } catch (err) {
      try {
        await parent.removeEntry(clean);
      } catch {
        // Ignore cleanup failure and surface the original error.
      }
      throw err;
    }
    await parent.removeEntry(oldName);
    return;
  }

  const sourceDir = await parent.getDirectoryHandle(oldName);
  const targetDir = await parent.getDirectoryHandle(clean, { create: true });
  try {
    await copyDirectoryContents(sourceDir, targetDir);
  } catch (err) {
    try {
      await parent.removeEntry(clean, { recursive: true });
    } catch {
      // Ignore cleanup failure and surface the original error.
    }
    throw err;
  }
  await parent.removeEntry(oldName, { recursive: true });
}
