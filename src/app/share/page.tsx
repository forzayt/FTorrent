'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  File as FileIcon,
  FolderOpen,
  Globe,
  HardDrive,
  Link2,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  BlacklistEntry,
  TorrentCategory,
  TorrentEntry,
  TorrentVisibility,
} from '@/types/torrent';
import { CATEGORY_LABELS, DEFAULT_WSS_TRACKERS } from '@/lib/constants';
import { formatBytes, inferCategoryFromFiles, truncateHash } from '@/lib/format';
import {
  pickLocalDirectory,
  pickLocalFiles,
  sourceFromFileList,
  triggerBrowserDownload,
  type SelectedLocalSource,
} from '@/lib/fs-access';
import { buildShareLink } from '@/lib/share-link';
import { seedLocalFiles } from '@/lib/webtorrent-client';
import { useApp } from '@/components/AppContext';

interface CreatedResult {
  entry: TorrentEntry;
  shareLink: string;
  torrentBlobUrl?: string;
  torrentBytes?: Uint8Array;
  blockedBy: BlacklistEntry | null;
  published: boolean;
}

export default function SharePage() {
  const {
    caps,
    blacklist,
    blacklistLoading,
    refreshBlacklist,
    checkBlacklist,
    publishPublicEntry,
    recordPrivateEntry,
    persistHandleRecord,
    pushToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<SelectedLocalSource | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TorrentCategory>('other');
  const [visibility, setVisibility] = useState<TorrentVisibility>('public');
  const [customTrackers, setCustomTrackers] = useState(DEFAULT_WSS_TRACKERS.join('\n'));
  const [isDragging, setIsDragging] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [result, setResult] = useState<CreatedResult | null>(null);
  const [copied, setCopied] = useState<'link' | 'magnet' | 'json' | 'hash' | null>(null);
  const [showAllFiles, setShowAllFiles] = useState(false);

  const parsedTrackers = useMemo(
    () =>
      customTrackers
        .split(/\r?\n|,/)
        .map((t) => t.trim())
        .filter((t) => t.startsWith('wss://') || t.startsWith('ws://')),
    [customTrackers]
  );

  const applySource = (next: SelectedLocalSource | null) => {
    if (!next || next.files.length === 0) return;
    setSource(next);
    setTitle(next.name);
    setCategory(inferCategoryFromFiles(next.metas.map((m) => m.name)));
    setResult(null);
  };

  const handlePickDirectory = async () => {
    try {
      if (caps.fsAccess) {
        const picked = await pickLocalDirectory();
        applySource(picked);
        if (picked) {
          pushToast(`Linked folder "${picked.name}" (${picked.files.length} files, zero-copy)`, 'success');
        }
      } else {
        folderInputRef.current?.click();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast(err instanceof Error ? err.message : 'Folder access failed', 'error');
    }
  };

  const handlePickFiles = async () => {
    try {
      if (caps.fsAccess) {
        const picked = await pickLocalFiles();
        applySource(picked);
        if (picked) {
          pushToast(`Linked ${picked.files.length} local file(s) directly from disk`, 'success');
        }
      } else {
        fileInputRef.current?.click();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast(err instanceof Error ? err.message : 'File selection failed', 'error');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const src = sourceFromFileList(e.dataTransfer.files, 'files');
      applySource(src);
      pushToast(`Selected ${src.files.length} file(s) (handle not persisted on drag-drop)`, 'info');
    }
  };

  const handleCreateTorrent = async () => {
    if (!source || source.files.length === 0) {
      pushToast('Select a local folder or files first', 'warn');
      return;
    }
    if (!caps.webrtc) {
      pushToast('WebRTC is unavailable in this browser', 'error');
      return;
    }

    setIsCreating(true);
    try {
      const trackers = parsedTrackers.length > 0 ? parsedTrackers : DEFAULT_WSS_TRACKERS;
      const finalName = title.trim() || source.name;

      let latestBlacklist = blacklist;
      if (visibility === 'public' && !latestBlacklist) {
        latestBlacklist = await refreshBlacklist();
      }

      const { snapshot, torrent } = await seedLocalFiles({
        files: source.files,
        name: finalName,
        comment: description.trim() || undefined,
        trackers,
        isPrivate: visibility === 'private',
      });

      const entry: TorrentEntry = {
        infohash: snapshot.infohash.toLowerCase(),
        name: finalName,
        description: description.trim() || undefined,
        size: snapshot.totalSize || source.totalSize,
        files: source.metas.length > 0 ? source.metas : snapshot.files,
        category,
        visibility,
        source: 'local',
        createdAt: new Date().toISOString(),
        trackers,
        magnetURI: torrent.magnetURI,
        hasLocalHandles: Boolean(source.directoryHandle || source.fileHandles?.length),
      };

      if (source.directoryHandle || source.fileHandles?.length) {
        await persistHandleRecord({
          infohash: entry.infohash,
          name: entry.name,
          kind: source.kind,
          directoryHandle: source.directoryHandle,
          fileHandles: source.fileHandles,
          visibility,
          createdAt: entry.createdAt,
          totalSize: entry.size,
          fileCount: source.files.length,
        });
      }

      let blockedBy: BlacklistEntry | null = null;
      let published = false;

      if (visibility === 'public') {
        const pubRes = await publishPublicEntry(entry);
        if (pubRes.ok) {
          published = true;
        } else {
          blockedBy = pubRes.blockedBy;
        }
      } else {
        blockedBy = checkBlacklist(entry.infohash);
        await recordPrivateEntry(entry);
        pushToast('Private torrent created & seeding — share link is unlisted', 'success');
      }

      setResult({
        entry,
        shareLink: buildShareLink(entry),
        torrentBlobUrl: torrent.torrentFileBlobURL,
        torrentBytes: torrent.torrentFile,
        blockedBy,
        published,
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to create torrent', 'error');
    } finally {
      setIsCreating(false);
    }
  };

  const copyValue = async (value: string, key: 'link' | 'magnet' | 'json' | 'hash', label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      pushToast(`Copied ${label}`, 'success');
      setTimeout(() => setCopied(null), 1600);
    } catch {
      pushToast('Clipboard access blocked', 'warn');
    }
  };

  const handleDownloadTorrentFile = () => {
    if (!result) return;
    if (result.torrentBytes) {
      const copy = new Uint8Array(result.torrentBytes.length);
      copy.set(result.torrentBytes);
      triggerBrowserDownload(new Blob([copy], { type: 'application/x-bittorrent' }), `${result.entry.name}.torrent`);
      return;
    }
    if (result.torrentBlobUrl) {
      const a = document.createElement('a');
      a.href = result.torrentBlobUrl;
      a.download = `${result.entry.name}.torrent`;
      a.click();
    }
  };

  const catalogSnippet = result ? JSON.stringify(result.entry, null, 2) : '';

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* Header matching "CONTACT" selection-box style */}
      <div className="flex flex-col items-center text-center">
        <span className="font-hand text-xl font-bold text-[var(--ink-muted)]">
          zero-copy local seeding
        </span>
        <div className="ref-selection-box mt-1 inline-block px-7 py-1.5">
          <span className="ref-handle -left-1.5 -top-1.5" />
          <span className="ref-handle -right-1.5 -top-1.5" />
          <span className="ref-handle -bottom-1.5 -left-1.5" />
          <span className="ref-handle -bottom-1.5 -right-1.5" />
          <h1 className="font-display text-4xl font-bold tracking-wide text-[var(--ink)] sm:text-5xl">
            SHARE FILES
          </h1>
        </div>
        <p className="mt-3 max-w-lg text-sm text-[var(--ink-soft)]">
          Grant local folder or file access to hash and seed directly from disk — without copying
          files into browser storage.
        </p>
      </div>

      {/* Taped pastel API status notes */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div
          className={`ref-tape flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] px-4 py-3 font-mono text-[11px] shadow-[3px_3px_0px_#171717] ${
            caps.fsAccess ? 'bg-[#a8e8c6]' : 'bg-[#ffe478]'
          }`}
        >
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-bold">
              {caps.fsAccess ? 'File System Access API Active' : 'Fallback File Input Mode'}
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--ink-soft)]">
              {caps.fsAccess
                ? 'Only handle references are saved in IndexedDB so you can resume seeding later without copying bytes.'
                : 'This browser cannot persist folder handles across reloads. Desktop Chrome/Edge recommended.'}
            </div>
          </div>
        </div>

        <div className="ref-tape flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] px-4 py-3 font-mono text-[11px] shadow-[3px_3px_0px_#171717]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-bold">
              Blacklist Gate ({blacklistLoading ? 'Syncing…' : `${blacklist?.document.entries.length || 0} hashes`})
            </div>
            <div className="mt-0.5 text-[10px] text-[var(--ink-soft)]">
              Mode: <span className="uppercase font-bold">{blacklist?.mode || 'pending'}</span>. Infohash
              is checked against GitHub <code>blacklist.json</code> before public listing.
            </div>
          </div>
        </div>
      </div>

      {/* Hidden fallback inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) applySource(sourceFromFileList(e.target.files, 'files'));
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) applySource(sourceFromFileList(e.target.files, 'directory'));
          e.target.value = '';
        }}
      />

      {result ? (
        /* Yellow taped result card matching CONTACT notepad */
        <section className="animate-fade-up ref-tape space-y-5 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-6 shadow-[4px_4px_0px_#171717]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="mb-1 inline-flex items-center gap-1.5 border border-[var(--ink)] bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider">
                {result.blockedBy ? (
                  <>
                    <ShieldAlert className="h-3.5 w-3.5 text-[#e53950]" />
                    <span className="text-[#e53950]">Blocked by Blacklist</span>
                  </>
                ) : result.entry.visibility === 'public' ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-[#16a34a]" />
                    <span>Published &amp; Seeding Live</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-[#6d28d9]" />
                    <span>Private Unlisted Link Ready</span>
                  </>
                )}
              </div>
              <h2 className="font-display text-3xl font-bold">{result.entry.name}</h2>
              <p className="mt-1 font-mono text-xs text-[var(--ink-soft)]">
                {formatBytes(result.entry.size)} · {result.entry.files.length} file(s) · Keep this tab
                open to continue seeding to WebRTC peers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setSource(null);
                setTitle('');
                setDescription('');
              }}
              className="ref-btn-light px-3 py-1.5 font-mono text-[11px] font-bold"
            >
              Create Another
            </button>
          </div>

          {result.blockedBy && (
            <div className="border-[1.5px] border-[var(--ink)] bg-[#ff5c77] p-3.5 font-mono text-xs text-white">
              <div className="font-bold uppercase tracking-wider">
                Blocked — Category: {result.blockedBy.category}
              </div>
              <p className="mt-1">{result.blockedBy.reason}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
              {result.entry.visibility === 'private'
                ? 'Unlisted Private Share Link (encoded in #hash fragment — never sent to a server)'
                : 'Shareable Torrent Link'}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                readOnly
                value={result.shareLink}
                className="flex-1 border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-xs text-[var(--ink)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void copyValue(result.shareLink, 'link', 'share link')}
                className="ref-btn-dark inline-flex items-center justify-center gap-1.5 px-4 py-2 font-mono text-xs font-bold uppercase"
              >
                {copied === 'link' ? <Check className="h-3.5 w-3.5 text-[#39ff88]" /> : <Link2 className="h-3.5 w-3.5" />}
                <span>{copied === 'link' ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="border-[1.5px] border-[var(--ink)] bg-white p-3">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                <span>Infohash (SHA-1)</span>
                <button
                  type="button"
                  onClick={() => void copyValue(result.entry.infohash, 'hash', 'infohash')}
                  className="text-[var(--ink)] underline"
                >
                  {copied === 'hash' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="break-all font-mono text-xs font-semibold">{result.entry.infohash}</div>
            </div>

            <div className="border-[1.5px] border-[var(--ink)] bg-white p-3">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                <span>Magnet URI</span>
                <button
                  type="button"
                  onClick={() => void copyValue(result.entry.magnetURI, 'magnet', 'magnet URI')}
                  className="text-[var(--ink)] underline"
                >
                  {copied === 'magnet' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="truncate font-mono text-xs text-[var(--ink-soft)]">
                {result.entry.magnetURI}
              </div>
            </div>
          </div>

          {result.published && (
            <div className="space-y-2 border-[1.5px] border-[var(--ink)] bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold">
                  Zero-Backend Community Listing Notice
                </span>
                <button
                  type="button"
                  onClick={() => void copyValue(catalogSnippet, 'json', 'catalog JSON entry')}
                  className="ref-btn-light inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] font-bold"
                >
                  {copied === 'json' ? <Check className="h-3 w-3 text-[#16a34a]" /> : <Copy className="h-3 w-3" />}
                  <span>Copy catalog.json entry</span>
                </button>
              </div>
              <p className="font-mono text-[11px] leading-relaxed text-[var(--ink-muted)]">
                This entry is live immediately in your local community feed and shareable via
                link/magnet. To list it globally for everyone, open a PR adding the JSON snippet to{' '}
                <code>catalog.json</code> on GitHub.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadTorrentFile}
              className="ref-btn-light inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-bold shadow-[2px_2px_0px_#171717]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .torrent</span>
            </button>
            <Link
              href="/transfers"
              className="ref-btn-neon inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-bold"
            >
              <span>Monitor Seeding</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/swarm"
              className="ref-btn-light px-3.5 py-2 font-mono text-xs font-bold"
            >
              Back to Swarm
            </Link>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Step 1: Dropzone */}
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed border-[var(--ink)] p-6 transition ${
              isDragging ? 'bg-[#a8e8c6]' : 'bg-white shadow-[3px_3px_0px_#171717]'
            }`}
          >
            <div className="flex flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#f6cc36] shadow-[2px_2px_0px_#171717]">
                <FolderOpen className="h-6 w-6 text-[var(--ink)]" />
              </div>
              <h2 className="font-display text-2xl font-bold">
                {source ? `Selected: ${source.name}` : '1. Grant Local Folder or File Access'}
              </h2>
              <p className="mt-1 max-w-lg font-mono text-[11px] text-[var(--ink-muted)]">
                Files stay in place on your drive. WebTorrent reads piece slices directly from the
                original File handles while this tab stays open.
              </p>

              <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handlePickDirectory()}
                  className="ref-btn-dark inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold uppercase"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>Select Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePickFiles()}
                  className="ref-btn-yellow inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold uppercase"
                >
                  <FileIcon className="h-4 w-4" />
                  <span>Select Files</span>
                </button>
                {source && (
                  <button
                    type="button"
                    onClick={() => setSource(null)}
                    className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-2 font-mono text-xs font-bold hover:bg-[#ffb3c1]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            {source && (
              <div className="mt-5 border-t-[1.5px] border-dashed border-[var(--ink)]/30 pt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] font-bold">
                  <span className="border border-[var(--ink)] bg-[#a8e8c6] px-2 py-0.5">
                    {source.files.length} file(s) · {formatBytes(source.totalSize)} ·{' '}
                    {source.viaFsAccess ? 'Zero-copy handle linked' : 'In-session only'}
                  </span>
                  {source.metas.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setShowAllFiles((v) => !v)}
                      className="underline hover:text-[#2563eb]"
                    >
                      {showAllFiles ? 'Show fewer' : `Show all ${source.metas.length}`}
                    </button>
                  )}
                </div>
                <div className="max-h-48 overflow-y-auto border-[1.5px] border-[var(--ink)] bg-[#faf9f5]">
                  {(showAllFiles ? source.metas : source.metas.slice(0, 5)).map((f, i) => (
                    <div
                      key={`${f.path}-${i}`}
                      className="flex items-center justify-between gap-3 border-b border-[var(--paper-line)] px-3 py-1.5 font-mono text-[11px] last:border-b-0"
                    >
                      <span className="truncate text-[var(--ink)]">{f.path}</span>
                      <span className="shrink-0 text-[var(--ink-muted)]">{formatBytes(f.size)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Step 2: Public vs Private */}
          <section className="ref-card-static p-5">
            <h2 className="mb-3 font-display text-2xl font-bold">2. Choose Sharing Mode</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`flex flex-col items-start border-[1.5px] border-[var(--ink)] p-4 text-left transition ${
                  visibility === 'public'
                    ? 'bg-[#a8e8c6] shadow-[3px_3px_0px_#171717]'
                    : 'bg-[#faf9f5] hover:bg-[#f1efe6]'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider">
                    <Globe className="h-4 w-4" />
                    Public
                  </span>
                  <span
                    className={`h-3.5 w-3.5 rounded-full border-[1.5px] border-[var(--ink)] ${
                      visibility === 'public' ? 'bg-[var(--ink)]' : 'bg-white'
                    }`}
                  />
                </div>
                <p className="mt-2 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
                  Listed in the community feed (newest first). Checked against GitHub{' '}
                  <code>blacklist.json</code> before listing.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`flex flex-col items-start border-[1.5px] border-[var(--ink)] p-4 text-left transition ${
                  visibility === 'private'
                    ? 'bg-[#d6c8ff] shadow-[3px_3px_0px_#171717]'
                    : 'bg-[#faf9f5] hover:bg-[#f1efe6]'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider">
                    <Lock className="h-4 w-4" />
                    Private
                  </span>
                  <span
                    className={`h-3.5 w-3.5 rounded-full border-[1.5px] border-[var(--ink)] ${
                      visibility === 'private' ? 'bg-[var(--ink)]' : 'bg-white'
                    }`}
                  />
                </div>
                <p className="mt-2 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
                  Unlisted — never added to the community feed. Accessible only via its encoded
                  share link or magnet URI.
                </p>
              </button>
            </div>
          </section>

          {/* Step 3: Yellow Notepad Metadata Card (matching CONTACT form in ref!) */}
          <section className="space-y-4 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[4px_4px_0px_#171717]">
            <h2 className="font-display text-2xl font-bold">3. Metadata &amp; WebRTC Trackers</h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                  Torrent Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Linux-ISO-Bundle or Project-Assets"
                  className="w-full border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TorrentCategory)}
                  className="w-full border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-xs font-semibold text-[var(--ink)] focus:outline-none"
                >
                  {Object.entries(CATEGORY_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                Description (optional)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief note, checksum hint, or license info…"
                className="w-full border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                WebSocket Trackers (WSS only — UDP/TCP unsupported in browsers)
              </label>
              <textarea
                rows={3}
                value={customTrackers}
                onChange={(e) => setCustomTrackers(e.target.value)}
                className="w-full border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-[11px] text-[var(--ink)] focus:outline-none"
              />
            </div>

            <div className="flex flex-col justify-between gap-3 border-t-[1.5px] border-dashed border-[var(--ink)]/30 pt-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2 font-mono text-[10px] font-semibold text-[var(--ink-soft)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Hashing happens locally in your browser. Large folders take longer depending on
                  CPU and disk speed.
                </span>
              </div>

              <button
                type="button"
                disabled={!source || isCreating}
                onClick={() => void handleCreateTorrent()}
                className="ref-btn-dark inline-flex shrink-0 items-center justify-center gap-2 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isCreating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Hashing &amp; Seeding…</span>
                  </>
                ) : (
                  <span>
                    {visibility === 'public' ? 'Check Blacklist & Publish' : 'Create Private Link'}
                  </span>
                )}
              </button>
            </div>
          </section>
        </div>
      )}

      <div className="text-center font-mono text-[11px] text-[var(--ink-muted)]">
        Test blocked fixture hash{' '}
        <span className="font-bold text-[var(--ink)]">
          {truncateHash('000000000000000000000000000000000000dead', 8, 6)}
        </span>{' '}
        inside the{' '}
        <Link href="/about#blacklist" className="font-bold text-[#2563eb] underline underline-offset-4">
          Blacklist Inspector
        </Link>
        .
      </div>
    </div>
  );
}
