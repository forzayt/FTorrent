'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Download,
  Eye,
  FileText,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from './AppContext';
import { triggerBrowserDownload } from '@/lib/fs-access';
import {
  createSaveFolder,
  deleteSaveFolderEntry,
  listSaveFolderEntries,
  measureSaveFolder,
  readSaveFolderFile,
  renameSaveFolderEntry,
  resolveSaveFolderPath,
  validateSaveFolderName,
  writeSaveFolderFile,
  type SaveFolderEntry,
  type SaveFolderUsage,
} from '@/lib/save-folder';
import { formatBytes } from '@/lib/format';

const EMPTY_USAGE: SaveFolderUsage = { bytes: 0, files: 0, folders: 0 };

interface NameDialogState {
  mode: 'new-folder' | 'rename';
  target?: SaveFolderEntry;
  value: string;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function SaveFolderManager() {
  const { saveLocation, saveLocationGranted, pushToast } = useApp();
  const root = saveLocation?.directoryHandle ?? null;

  const [segments, setSegments] = useState<string[]>([]);
  const [entries, setEntries] = useState<SaveFolderEntry[]>([]);
  const [currentUsage, setCurrentUsage] = useState<SaveFolderUsage>(EMPTY_USAGE);
  const [rootUsage, setRootUsage] = useState<SaveFolderUsage>(EMPTY_USAGE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [detailsEntry, setDetailsEntry] = useState<SaveFolderEntry | null>(null);
  const [nameDialog, setNameDialog] = useState<NameDialogState | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SaveFolderEntry | null>(null);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const loadTokenRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!root || !saveLocationGranted) {
      setEntries([]);
      setCurrentUsage(EMPTY_USAGE);
      setRootUsage(EMPTY_USAGE);
      setError(null);
      return;
    }

    const token = ++loadTokenRef.current;
    setLoading(true);
    setError(null);

    try {
      const dir = await resolveSaveFolderPath(root, segments);
      const [list, totals] = await Promise.all([
        listSaveFolderEntries(dir),
        measureSaveFolder(root),
      ]);
      if (token !== loadTokenRef.current) return;

      setEntries(list);
      setRootUsage({
        bytes: totals.bytes,
        files: totals.files,
        folders: totals.folders,
      });
      setCurrentUsage({
        bytes: list.reduce((sum, entry) => sum + entry.size, 0),
        files: list.reduce((sum, entry) => sum + entry.fileCount, 0),
        folders: list.filter((entry) => entry.kind === 'directory').length,
      });
    } catch (err) {
      if (token !== loadTokenRef.current) return;
      setEntries([]);
      setError(
        errorMessage(
          err,
          'Could not read this folder. Re-grant folder access and try again.'
        )
      );
    } finally {
      if (token === loadTokenRef.current) setLoading(false);
    }
  }, [root, saveLocationGranted, segments]);

  useEffect(() => {
    setSegments([]);
    setDetailsEntry(null);
    setNameDialog(null);
    setNameError(null);
    setDeleteTarget(null);
  }, [saveLocation?.name, saveLocationGranted]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const goTo = (nextSegments: string[]) => {
    setSegments(nextSegments);
    setDetailsEntry(null);
    setError(null);
  };

  const openEntry = (entry: SaveFolderEntry) => {
    if (entry.kind === 'directory') {
      goTo([...segments, entry.name]);
    } else {
      setDetailsEntry(entry);
    }
  };

  const requireParent = async (): Promise<FileSystemDirectoryHandle> => {
    if (!root || !saveLocationGranted) {
      throw new Error('Choose and grant a local save/seed folder first.');
    }
    return resolveSaveFolderPath(root, segments);
  };

  const handleUploadPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picks = Array.from(e.target.files || []);
    e.target.value = '';
    if (picks.length === 0) return;

    setBusy('upload');
    try {
      const parent = await requireParent();
      const existingNames = new Set(entries.map((entry) => entry.name));
      const conflicts = picks.filter((file) => existingNames.has(file.name));
      if (
        conflicts.length > 0 &&
        !window.confirm(
          `Overwrite existing file${conflicts.length === 1 ? '' : 's'}: ${conflicts
            .map((file) => file.name)
            .join(', ')}?`
        )
      ) {
        return;
      }

      for (const file of picks) {
        await writeSaveFolderFile(parent, file.name, file);
      }
      pushToast(
        `Uploaded ${picks.length} file${picks.length === 1 ? '' : 's'} to "${
          segments[segments.length - 1] || saveLocation?.name || 'folder'
        }"`,
        'success'
      );
      await refresh();
    } catch (err) {
      pushToast(errorMessage(err, 'Upload failed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const submitNameDialog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameDialog) return;

    const mismatch = validateSaveFolderName(nameDialog.value);
    if (mismatch) {
      setNameError(mismatch);
      return;
    }
    const clean = nameDialog.value.trim();

    setBusy(nameDialog.mode);
    setNameError(null);
    try {
      const parent = await requireParent();
      if (nameDialog.mode === 'new-folder') {
        await createSaveFolder(parent, clean);
        pushToast(`Created folder "${clean}"`, 'success');
      } else if (nameDialog.target) {
        await renameSaveFolderEntry(
          parent,
          nameDialog.target.name,
          clean,
          nameDialog.target.kind
        );
        pushToast(`Renamed "${nameDialog.target.name}" to "${clean}"`, 'success');
        if (detailsEntry?.name === nameDialog.target.name) {
          setDetailsEntry({ ...detailsEntry, name: clean });
        }
      }
      setNameDialog(null);
      await refresh();
    } catch (err) {
      setNameError(errorMessage(err, 'Operation failed'));
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy('delete');
    try {
      const parent = await requireParent();
      await deleteSaveFolderEntry(parent, deleteTarget.name, deleteTarget.kind);
      pushToast(`Deleted "${deleteTarget.name}"`, 'success');
      if (detailsEntry?.name === deleteTarget.name) setDetailsEntry(null);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      pushToast(errorMessage(err, 'Delete failed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const downloadEntry = async (entry: SaveFolderEntry) => {
    setBusy(`download:${entry.name}`);
    try {
      const parent = await requireParent();
      const file = await readSaveFolderFile(parent, entry.name);
      triggerBrowserDownload(file, entry.name);
      pushToast(`Downloading "${entry.name}"`, 'success');
    } catch (err) {
      pushToast(errorMessage(err, 'Download failed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (!saveLocation) return null;

  if (!saveLocationGranted) {
    return (
      <div className="mt-4 border-[1.5px] border-dashed border-[var(--ink)]/40 bg-[#faf9f5] px-3 py-2.5 font-mono text-[10px] text-[var(--ink-muted)]">
        Grant folder access above to browse and manage files inside it.
      </div>
    );
  }

  const currentFolderLabel = segments[segments.length - 1] || saveLocation.name;
  const currentPathLabel = segments.length
    ? `${saveLocation.name}/${segments.join('/')}`
    : saveLocation.name;

  return (
    <div className="mt-4 space-y-3 border-t-[1.5px] border-dashed border-[var(--ink)]/30 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase tracking-wider">
            Folder Contents — Full Control
          </div>
          <p className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
            Browse, upload, create folders, rename, download, inspect details, and delete files
            inside{' '}
            <code className="font-bold text-[var(--ink)]">{saveLocation.name}</code>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            onChange={(e) => void handleUploadPicked(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={loading || Boolean(busy)}
            onClick={() => void refresh()}
            className="ref-btn-light inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => {
              setNameError(null);
              setNameDialog({ mode: 'new-folder', value: '' });
            }}
            className="ref-btn-light inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
          >
            <FolderPlus className="h-3 w-3" />
            <span>New Folder</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => uploadInputRef.current?.click()}
            className="ref-btn-dark inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
          >
            {busy === 'upload' ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Upload className="h-3 w-3" />
            )}
            <span>{busy === 'upload' ? 'Uploading…' : 'Upload Files'}</span>
          </button>
        </div>
      </div>

      {/* Usage summary */}
      <div className="grid grid-cols-2 gap-2 font-mono sm:grid-cols-4">
        <div className="border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] px-3 py-2">
          <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">
            Total Usage
          </div>
          <div className="mt-0.5 text-sm font-bold">{formatBytes(rootUsage.bytes)}</div>
          <div className="text-[9px] text-[var(--ink-soft)]">
            {rootUsage.files} file{rootUsage.files === 1 ? '' : 's'} · {rootUsage.folders} folder
            {rootUsage.folders === 1 ? '' : 's'}
          </div>
        </div>
        <div className="border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] px-3 py-2">
          <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">
            Current Folder
          </div>
          <div className="mt-0.5 text-sm font-bold">{formatBytes(currentUsage.bytes)}</div>
          <div className="text-[9px] text-[var(--ink-soft)]">
            {currentUsage.files} file{currentUsage.files === 1 ? '' : 's'} ·{' '}
            {currentUsage.folders} subfolder{currentUsage.folders === 1 ? '' : 's'}
          </div>
        </div>
        <div className="border-[1.5px] border-[var(--ink)] bg-[#ffe478] px-3 py-2">
          <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">
            Entries Here
          </div>
          <div className="mt-0.5 text-sm font-bold">{entries.length}</div>
          <div className="truncate text-[9px] text-[var(--ink-soft)]" title={currentFolderLabel}>
            {currentFolderLabel}
          </div>
        </div>
        <div className="border-[1.5px] border-[var(--ink)] bg-[#f6b3cf] px-3 py-2">
          <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">Location</div>
          <div className="mt-0.5 truncate text-xs font-bold" title={currentPathLabel}>
            {currentPathLabel}
          </div>
          <div className="text-[9px] text-[var(--ink-soft)]">File System Access</div>
        </div>
      </div>

      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-2 font-mono text-[10px]">
        <HardDrive className="h-3.5 w-3.5 shrink-0" />
        <button
          type="button"
          onClick={() => goTo([])}
          className={segments.length === 0 ? 'font-bold underline' : 'hover:underline'}
        >
          {saveLocation.name}
        </button>
        {segments.map((segment, index) => (
          <React.Fragment key={`${segment}-${index}`}>
            <ChevronRight className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
            <button
              type="button"
              onClick={() => goTo(segments.slice(0, index + 1))}
              className={
                index === segments.length - 1 ? 'font-bold underline' : 'hover:underline'
              }
            >
              {segment}
            </button>
          </React.Fragment>
        ))}
      </div>

      {error && (
        <div className="flex items-start gap-2 border-[1.5px] border-[var(--ink)] bg-[#ffb3c1] px-3 py-2 font-mono text-[10px] font-bold">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* File table */}
      <div className="overflow-x-auto border-[1.5px] border-[var(--ink)] bg-white">
        <table className="w-full min-w-[620px] border-collapse font-mono text-[10px]">
          <thead className="border-b-[1.5px] border-[var(--ink)] bg-[#f4f2ea] text-left">
            <tr>
              <th className="px-3 py-2 font-bold uppercase">Name</th>
              <th className="px-3 py-2 font-bold uppercase">Size</th>
              <th className="px-3 py-2 font-bold uppercase">Modified</th>
              <th className="px-3 py-2 text-right font-bold uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--paper-line)]">
            {loading && entries.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-[var(--ink-muted)]">
                  <Loader2 className="mx-auto mb-1 h-4 w-4 animate-spin" />
                  Reading folder contents…
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-[var(--ink-muted)]">
                  This folder is empty. Upload files or create a folder to get started.
                </td>
              </tr>
            ) : (
              entries.map((entry) => (
                <tr key={entry.name} className="hover:bg-[#fffef7]">
                  <td className="px-3 py-2 align-top">
                    <button
                      type="button"
                      onClick={() => openEntry(entry)}
                      className="flex items-start gap-2 text-left hover:underline"
                    >
                      {entry.kind === 'directory' ? (
                        <FolderOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b45309]" />
                      ) : (
                        <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563eb]" />
                      )}
                      <span>
                        <span className="block break-all font-bold">{entry.name}</span>
                        <span className="block text-[9px] text-[var(--ink-muted)]">
                          {entry.kind === 'directory'
                            ? `Folder · ${entry.fileCount} file${entry.fileCount === 1 ? '' : 's'}`
                            : entry.mimeType || 'File'}
                        </span>
                      </span>
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 align-top font-bold">
                    {formatBytes(entry.size)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-1.5 align-top text-[var(--ink-soft)]">
                    {entry.lastModified
                      ? new Date(entry.lastModified).toLocaleString()
                      : '—'}
                  </td>
                  <td className="px-3 py-1.5 align-top">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setDetailsEntry(entry)}
                        title="View details"
                        aria-label={`View details for ${entry.name}`}
                        className="flex h-7 w-7 items-center justify-center border border-[var(--ink)] bg-white hover:bg-[#a4d4f7]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {entry.kind === 'file' && (
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => void downloadEntry(entry)}
                          title="Download file"
                          aria-label={`Download ${entry.name}`}
                          className="flex h-7 w-7 items-center justify-center border border-[var(--ink)] bg-white hover:bg-[#a8e8c6] disabled:opacity-40"
                        >
                          {busy === `download:${entry.name}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => {
                          setNameError(null);
                          setNameDialog({ mode: 'rename', target: entry, value: entry.name });
                        }}
                        title="Rename"
                        aria-label={`Rename ${entry.name}`}
                        className="flex h-7 w-7 items-center justify-center border border-[var(--ink)] bg-white hover:bg-[#ffe478] disabled:opacity-40"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => setDeleteTarget(entry)}
                        title="Delete"
                        aria-label={`Delete ${entry.name}`}
                        className="flex h-7 w-7 items-center justify-center border border-[var(--ink)] bg-white hover:bg-[#ffb3c1] disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Details modal */}
      {detailsEntry && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[#171717]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-folder-details-title"
        >
          <div className="my-auto w-full max-w-md space-y-3 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[6px_6px_0px_#171717]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                {detailsEntry.kind === 'directory' ? (
                  <FolderOpen className="h-5 w-5" />
                ) : (
                  <FileText className="h-5 w-5" />
                )}
                <h3 id="save-folder-details-title" className="break-all font-display text-xl font-bold">
                  {detailsEntry.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailsEntry(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                aria-label="Close details"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <dl className="grid grid-cols-3 gap-x-2 gap-y-1.5 border-[1.5px] border-[var(--ink)] bg-white p-3 font-mono text-[10px]">
              <dt className="font-bold uppercase text-[var(--ink-muted)]">Path</dt>
              <dd className="col-span-2 break-all font-bold">
                {[...segments, detailsEntry.name].join('/')}
              </dd>
              <dt className="font-bold uppercase text-[var(--ink-muted)]">Type</dt>
              <dd className="col-span-2">
                {detailsEntry.kind === 'directory'
                  ? 'Folder'
                  : detailsEntry.mimeType || 'File'}
              </dd>
              <dt className="font-bold uppercase text-[var(--ink-muted)]">Size</dt>
              <dd className="col-span-2 font-bold">{formatBytes(detailsEntry.size)}</dd>
              <dt className="font-bold uppercase text-[var(--ink-muted)]">Files</dt>
              <dd className="col-span-2">
                {detailsEntry.fileCount} file{detailsEntry.fileCount === 1 ? '' : 's'}
              </dd>
              <dt className="font-bold uppercase text-[var(--ink-muted)]">Modified</dt>
              <dd className="col-span-2">
                {detailsEntry.lastModified
                  ? new Date(detailsEntry.lastModified).toLocaleString()
                  : '—'}
              </dd>
              <dt className="font-bold uppercase text-[var(--ink-muted)]">Root</dt>
              <dd className="col-span-2 break-all">{saveLocation.name}</dd>
            </dl>

            <div className="flex flex-wrap items-center gap-1.5">
              {detailsEntry.kind === 'directory' ? (
                <button
                  type="button"
                  onClick={() => {
                    const next = [...segments, detailsEntry.name];
                    setDetailsEntry(null);
                    goTo(next);
                  }}
                  className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Open Folder</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void downloadEntry(detailsEntry)}
                  className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => {
                  setNameError(null);
                  setNameDialog({
                    mode: 'rename',
                    target: detailsEntry,
                    value: detailsEntry.name,
                  });
                }}
                className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Rename</span>
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => {
                  setDeleteTarget(detailsEntry);
                  setDetailsEntry(null);
                }}
                className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase hover:bg-[#ffb3c1] disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create folder / rename modal */}
      {nameDialog && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#171717]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-folder-name-dialog-title"
        >
          <form
            onSubmit={(e) => void submitNameDialog(e)}
            className="w-full max-w-sm space-y-3 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[6px_6px_0px_#171717]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--ink-muted)]">
                  {currentPathLabel}
                </div>
                <h3 id="save-folder-name-dialog-title" className="font-display text-xl font-bold">
                  {nameDialog.mode === 'new-folder' ? 'New Folder' : 'Rename Entry'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNameDialog(null);
                  setNameError(null);
                }}
                className="flex h-7 w-7 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                aria-label="Close dialog"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              {nameDialog.mode === 'new-folder' ? 'Folder Name' : 'New Name'}
              <input
                type="text"
                autoFocus
                value={nameDialog.value}
                onChange={(e) =>
                  setNameDialog((current) =>
                    current ? { ...current, value: e.target.value } : current
                  )
                }
                placeholder="e.g., archive"
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal normal-case focus:outline-none"
              />
            </label>

            {nameError && (
              <p className="border border-[var(--ink)] bg-[#ffb3c1] px-2.5 py-1.5 font-mono text-[10px] font-bold">
                {nameError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => {
                  setNameDialog(null);
                  setNameError(null);
                }}
                className="ref-btn-light px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busy)}
                className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
              >
                {busy === 'new-folder' || busy === 'rename' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : null}
                <span>
                  {nameDialog.mode === 'new-folder' ? 'Create Folder' : 'Save Name'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#171717]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-folder-delete-dialog-title"
        >
          <div className="w-full max-w-sm space-y-3 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[6px_6px_0px_#171717]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-[#e53950]" />
                <h3 id="save-folder-delete-dialog-title" className="font-display text-xl font-bold">
                  Delete {deleteTarget.kind === 'directory' ? 'Folder' : 'File'}?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                aria-label="Close delete confirmation"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
              Delete <strong className="break-all text-[var(--ink)]">{deleteTarget.name}</strong>{' '}
              ({formatBytes(deleteTarget.size)}) from{' '}
              <strong className="break-all text-[var(--ink)]">{currentPathLabel}</strong>?
              {deleteTarget.kind === 'directory'
                ? ` This folder contains ${deleteTarget.fileCount} file${
                    deleteTarget.fileCount === 1 ? '' : 's'
                  } and will be deleted recursively.`
                : ''}{' '}
              This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => setDeleteTarget(null)}
                className="ref-btn-light px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void confirmDelete()}
                className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
              >
                {busy === 'delete' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Delete Forever</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
