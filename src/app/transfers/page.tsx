'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FolderOutput,
  HardDrive,
  HeartHandshake,
  Lock,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes, formatEta, formatRatio, formatRelativeTime, formatSpeed, truncateHash } from '@/lib/format';
import { saveBlobToDirectory, triggerBrowserDownload } from '@/lib/fs-access';
import { buildShareLink } from '@/lib/share-link';
import { getLiveTorrentInstance } from '@/lib/webtorrent-client';
import { useApp } from '@/components/AppContext';
import { PieceBar } from '@/components/PieceBar';

export default function TransfersPage() {
  const {
    transfers,
    localHandles,
    privateHistory,
    caps,
    saveLocation,
    saveLocationGranted,
    togglePauseTransfer,
    stopTransfer,
    resumeSeedingFromHandle,
    forgetHandleRecord,
    removePrivateEntry,
    pushToast,
  } = useApp();

  const [resumingHash, setResumingHash] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const totalDown = transfers.reduce((a, t) => a + t.downloadSpeed, 0);
  const totalUp = transfers.reduce((a, t) => a + t.uploadSpeed, 0);
  const totalPeers = transfers.reduce((a, t) => a + t.numPeers, 0);
  const seedingCount = transfers.filter((t) => t.state === 'seeding').length;

  const handleSaveCompleted = async (infohash: string) => {
    const live = getLiveTorrentInstance(infohash);
    if (!live || live.files.length === 0) return;
    const ih = infohash.toLowerCase();

    try {
      let root: FileSystemDirectoryHandle | null =
        saveLocation && saveLocationGranted ? saveLocation.directoryHandle : null;
      if (!root && window.showDirectoryPicker) {
        root = await window.showDirectoryPicker({ mode: 'readwrite' });
      }
      if (root) {
        const rootName = root.name;
        const hashDir = await root.getDirectoryHandle(ih, { create: true });
        for (const f of live.files) {
          const blob = await f.blob();
          await saveBlobToDirectory(hashDir, f.path || f.name, blob);
        }
        pushToast(`Saved ${live.files.length} file(s) to "${rootName}/${ih}"`, 'success');
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast(err instanceof Error ? err.message : 'Save to folder failed', 'error');
      return;
    }

    for (const f of live.files) {
      const blob = await f.blob();
      triggerBrowserDownload(blob, f.name);
    }
    pushToast(`Exported ${live.files.length} file(s) via browser download`, 'success');
  };

  const handleResume = async (infohash: string) => {
    const record = localHandles.find((h) => h.infohash.toLowerCase() === infohash.toLowerCase());
    if (!record) return;
    setResumingHash(infohash);
    try {
      await resumeSeedingFromHandle(record);
    } finally {
      setResumingHash(null);
    }
  };

  const copyLink = async (link: string, ih: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedHash(ih);
      pushToast('Copied share link', 'success');
      setTimeout(() => setCopiedHash(null), 1600);
    } catch {
      pushToast('Clipboard access blocked', 'warn');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-hand text-xl font-bold text-[var(--ink-muted)]">
            live browser swarm
          </span>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
            TRANSFERS &amp; SEEDING
          </h1>
        </div>
        <Link
          href="/console?tab=files"
          className="ref-btn-dark inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold uppercase"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload &amp; Share Files</span>
        </Link>
      </div>

      {/* 4 pastel taped node metrics */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] p-4 shadow-[3px_3px_0px_#171717]">
          <div className="font-mono text-[9px] font-bold uppercase">Download</div>
          <div className="mt-1 font-display text-2xl font-bold">{formatSpeed(totalDown)}</div>
        </div>
        <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] p-4 shadow-[3px_3px_0px_#171717]">
          <div className="font-mono text-[9px] font-bold uppercase">Upload</div>
          <div className="mt-1 font-display text-2xl font-bold">{formatSpeed(totalUp)}</div>
        </div>
        <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#ffe478] p-4 shadow-[3px_3px_0px_#171717]">
          <div className="font-mono text-[9px] font-bold uppercase">Swarm Peers</div>
          <div className="mt-1 font-display text-2xl font-bold">{totalPeers}</div>
        </div>
        <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#f6b3cf] p-4 shadow-[3px_3px_0px_#171717]">
          <div className="font-mono text-[9px] font-bold uppercase">Seeding</div>
          <div className="mt-1 font-display text-2xl font-bold">{seedingCount}</div>
        </div>
      </div>

      {transfers.length > 0 && (
        <div className="flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] bg-[#ffe478] px-4 py-2.5 font-mono text-[11px] font-semibold shadow-[3px_3px_0px_#171717]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Browser P2P limitation: closing or reloading this tab stops active WebRTC seeding.{' '}
            {saveLocation && saveLocationGranted
              ? `Completed downloads auto-save to "${saveLocation.name}/<infohash>/" while folder access is granted.`
              : 'Grant a save folder in Console → Settings so completed downloads auto-save under "<infohash>/"; otherwise export them before closing.'}
          </span>
        </div>
      )}

      {/* Active transfers */}
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold">Active Session ({transfers.length})</h2>

        {transfers.length === 0 ? (
          <div className="ref-card-static px-6 py-10 text-center">
            <p className="font-display text-xl font-bold">No active downloads or seeds in this tab</p>
            <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
              Start a download, grant a save/seed folder in Console → Settings and contribute
              seeds on a low-seed torrent, or share a local folder.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {transfers.map((t) => (
              <div key={t.infohash} className="ref-card-dark space-y-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 font-bold ${
                          t.state === 'seeding'
                            ? 'bg-[#39ff88] text-[#06140c]'
                            : t.intent === 'contribute'
                            ? 'bg-[#f6cc36] text-[#171717]'
                            : 'bg-white/15 text-white'
                        }`}
                      >
                        {t.intent === 'contribute' && <HeartHandshake className="h-2.5 w-2.5" />}
                        {t.state}
                      </span>
                      <span className="text-white/55">{truncateHash(t.infohash, 10, 6)}</span>
                    </div>
                    <Link
                      href={`/torrent/?ih=${encodeURIComponent(t.infohash)}&m=${encodeURIComponent(t.magnetURI)}`}
                      className="mt-1.5 block font-display text-2xl font-bold hover:text-[#39ff88]"
                    >
                      {t.name}
                    </Link>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {t.done && (
                      <button
                        type="button"
                        onClick={() => void handleSaveCompleted(t.infohash)}
                        className="inline-flex items-center gap-1 border border-[#39ff88] bg-[#39ff88] px-2.5 py-1 font-mono text-[11px] font-bold text-[#06140c]"
                      >
                        {caps.fsAccess ? <FolderOutput className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
                        <span>Save</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => togglePauseTransfer(t.infohash)}
                      className="flex h-8 w-8 items-center justify-center border border-white/25 text-white hover:border-[#39ff88]"
                    >
                      {t.state === 'paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void stopTransfer(t.infohash)}
                      className="flex h-8 w-8 items-center justify-center border border-white/25 text-white hover:border-[#ff5c77] hover:text-[#ff5c77]"
                    >
                      <Square className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <PieceBar pieceMap={t.pieceMap} darkSurface />

                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-white/75">
                  <span>
                    {(t.progress * 100).toFixed(1)}% · {formatBytes(t.downloaded)} /{' '}
                    {t.totalSize > 0 ? formatBytes(t.totalSize) : '—'}
                  </span>
                  <span>
                    ↓ {formatSpeed(t.downloadSpeed)} · ↑ {formatSpeed(t.uploadSpeed)} · {t.numPeers}{' '}
                    peers · Ratio {formatRatio(t.ratio)} ·{' '}
                    {t.done ? 'Complete' : `ETA ${formatEta(t.timeRemaining)}`}
                  </span>
                </div>

                {t.error && <p className="font-mono text-[11px] text-[#ff8fa3]">Error: {t.error}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Saved Zero-Copy Local Handles */}
      <section className="space-y-3">
        <div>
          <h2 className="font-display text-2xl font-bold">
            Saved Local Handles ({localHandles.length})
          </h2>
          <p className="font-mono text-[11px] text-[var(--ink-muted)]">
            FileSystemHandle references stored in IndexedDB (zero file bytes copied). Re-grant read
            permission to resume seeding after reloads.
          </p>
        </div>

        {localHandles.length === 0 ? (
          <div className="ref-card-static px-4 py-6 font-mono text-xs text-[var(--ink-muted)]">
            No persistent handles saved yet. Create a torrent via Select Folder or Select Files on
            desktop Chrome/Edge to link original files.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {localHandles.map((h) => {
              const active = transfers.some((t) => t.infohash === h.infohash.toLowerCase());
              return (
                <div
                  key={h.infohash}
                  className="ref-tape ref-card-static flex flex-col justify-between gap-3 p-4"
                >
                  <div>
                    <div className="flex items-center gap-2 font-mono text-[10px] font-bold">
                      <HardDrive className="h-3 w-3 text-[#16a34a]" />
                      <span className="uppercase">{h.kind}</span>
                      <span className="text-[var(--ink-muted)]">· {formatRelativeTime(h.createdAt)}</span>
                    </div>
                    <div className="mt-1 truncate font-display text-xl font-bold">{h.name}</div>
                    <div className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {h.fileCount} file(s) · {formatBytes(h.totalSize)} · {truncateHash(h.infohash, 8, 6)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={active || resumingHash === h.infohash}
                      onClick={() => void handleResume(h.infohash)}
                      className="ref-btn-yellow flex-1 px-3 py-1.5 font-mono text-[11px] font-bold disabled:opacity-45"
                    >
                      {active
                        ? 'Currently Active'
                        : resumingHash === h.infohash
                        ? 'Re-hashing…'
                        : 'Resume Seeding'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void forgetHandleRecord(h.infohash)}
                      className="ref-btn-light flex h-[31px] w-[31px] items-center justify-center hover:bg-[#ffb3c1]"
                      title="Forget handle reference"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Private Share Link History */}
      {privateHistory.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl font-bold">
            Your Private Share Links ({privateHistory.length})
          </h2>
          <div className="divide-y divide-[var(--paper-line)] border-[1.5px] border-[var(--ink)] bg-[#efe9ff] shadow-[3px_3px_0px_#171717]">
            {privateHistory.map((item) => {
              const link = buildShareLink(item);
              return (
                <div
                  key={item.infohash}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-mono text-[10px] font-bold text-[#5b21b6]">
                      <Lock className="h-3 w-3" />
                      <span>PRIVATE</span>
                      <span className="text-[var(--ink-muted)]">· {formatBytes(item.size)}</span>
                    </div>
                    <div className="truncate font-display text-xl font-bold">{item.name}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyLink(link, item.infohash)}
                      className="ref-btn-dark inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[11px] font-bold"
                    >
                      {copiedHash === item.infohash ? <Check className="h-3 w-3 text-[#39ff88]" /> : <Copy className="h-3 w-3" />}
                      <span>Copy Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removePrivateEntry(item.infohash)}
                      className="ref-btn-light flex h-7 w-7 items-center justify-center hover:bg-[#ffb3c1]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
