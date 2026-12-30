'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  File as FileIcon,
  FolderOutput,
  HardDrive,
  HeartHandshake,
  Link2,
  Magnet,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
} from 'lucide-react';
import type { TorrentEntry } from '@/types/torrent';
import { CATEGORY_LABELS, DEFAULT_WSS_TRACKERS } from '@/lib/constants';
import {
  formatBytes,
  formatEta,
  formatRatio,
  formatRelativeTime,
  formatSpeed,
  isValidInfohash,
} from '@/lib/format';
import { saveBlobToDirectory } from '@/lib/fs-access';
import { buildMagnetURI, buildShareLink, parseMagnetURI, parseShareHash } from '@/lib/share-link';
import { getEntryByInfohash } from '@/lib/storage';
import { getLiveTorrentInstance } from '@/lib/webtorrent-client';
import { useApp } from '@/components/AppContext';
import { PieceBar } from '@/components/PieceBar';
import { SeedHealthBadge, VisibilityBadge } from '@/components/StatusBadge';

/**
 * Modeled directly after the "WAYLINE" case-study layout in desing_ref_ui_ux.jpg:
 * Big display title on the left + 2x2 pastel taped spec sticker grid on the right,
 * crisp full-width dark console stage below for live piece bitfield & controls.
 */
function TorrentDetailInner() {
  const searchParams = useSearchParams();
  const {
    entries,
    swarmMap,
    transfers,
    scrapeHashes,
    checkBlacklist,
    startDownload,
    contributeSeeds,
    togglePauseTransfer,
    stopTransfer,
    lowSeedThreshold,
    caps,
    saveLocation,
    saveLocationGranted,
    pushToast,
  } = useApp();

  const [entry, setEntry] = useState<TorrentEntry | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState<'hash' | 'magnet' | 'link' | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  const ihParam = (searchParams.get('ih') || '').trim().toLowerCase();
  const magnetParam = searchParams.get('m') || '';

  useEffect(() => {
    let active = true;
    async function resolve() {
      setNotFound(false);

      if (typeof window !== 'undefined' && window.location.hash.includes('ft=')) {
        const parsed = parseShareHash(window.location.hash);
        if (parsed && active) {
          setEntry(parsed);
          void scrapeHashes([parsed.infohash], parsed.trackers);
          return;
        }
      }

      if (magnetParam) {
        const parsed = parseMagnetURI(magnetParam);
        if (parsed && active) {
          const item: TorrentEntry = {
            infohash: parsed.infohash,
            name: parsed.name || parsed.infohash,
            size: 0,
            files: [],
            category: 'other',
            visibility: 'private',
            source: 'share-link',
            createdAt: new Date().toISOString(),
            trackers: parsed.trackers,
            magnetURI: parsed.magnetURI,
            metadataPending: true,
          };
          setEntry(item);
          void scrapeHashes([item.infohash], item.trackers);
          return;
        }
      }

      if (ihParam && isValidInfohash(ihParam)) {
        const inMem = entries.find((e) => e.infohash.toLowerCase() === ihParam);
        if (inMem) {
          if (active) {
            setEntry(inMem);
            void scrapeHashes([inMem.infohash], inMem.trackers);
          }
          return;
        }

        const fromStorage = await getEntryByInfohash(ihParam);
        if (fromStorage && active) {
          setEntry(fromStorage);
          void scrapeHashes([fromStorage.infohash], fromStorage.trackers);
          return;
        }

        if (active) {
          const stub: TorrentEntry = {
            infohash: ihParam,
            name: `Swarm ${ihParam.slice(0, 10)}…`,
            size: 0,
            files: [],
            category: 'other',
            visibility: 'private',
            source: 'share-link',
            createdAt: new Date().toISOString(),
            trackers: [...DEFAULT_WSS_TRACKERS],
            magnetURI: buildMagnetURI({ infohash: ihParam, name: ihParam }),
            metadataPending: true,
          };
          setEntry(stub);
          void scrapeHashes([stub.infohash], stub.trackers);
        }
        return;
      }

      if (active) setNotFound(true);
    }

    void resolve();
    return () => {
      active = false;
    };
  }, [ihParam, magnetParam, entries, scrapeHashes]);

  const transfer = useMemo(() => {
    if (!entry) return undefined;
    return transfers.find((t) => t.infohash.toLowerCase() === entry.infohash.toLowerCase());
  }, [entry, transfers]);

  const swarm = entry ? swarmMap[entry.infohash.toLowerCase()] : undefined;
  const blacklistHit = entry ? checkBlacklist(entry.infohash) : null;

  const isLowSeed =
    !blacklistHit &&
    swarm?.status === 'ok' &&
    swarm.seeders !== null &&
    swarm.seeders <= lowSeedThreshold;

  const displayFiles = transfer && transfer.files.length > 0 ? transfer.files : entry?.files || [];
  const displaySize = transfer && transfer.totalSize > 0 ? transfer.totalSize : entry?.size || 0;
  const displayName =
    transfer && transfer.ready && transfer.name ? transfer.name : entry?.name || 'Loading…';

  const copyText = async (value: string, key: 'hash' | 'magnet' | 'link', label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      pushToast(`Copied ${label}`, 'success');
      setTimeout(() => setCopied(null), 1600);
    } catch {
      pushToast('Clipboard access blocked', 'warn');
    }
  };

  const handleSaveFile = async (index: number) => {
    if (!entry) return;
    const live = getLiveTorrentInstance(entry.infohash);
    const file = live?.files[index];
    if (!file) {
      pushToast('File data is not ready yet', 'warn');
      return;
    }
    const ih = entry.infohash.toLowerCase();

    try {
      let root: FileSystemDirectoryHandle | null =
        saveLocation && saveLocationGranted ? saveLocation.directoryHandle : null;
      if (!root && window.showDirectoryPicker) {
        try {
          root = await window.showDirectoryPicker({ mode: 'readwrite' });
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          throw err;
        }
      }
      if (!root) {
        pushToast('Grant a local save/seed folder in Console → Settings to save files', 'warn');
        return;
      }
      const rootName = root.name;
      const blob = await file.blob();
      const hashDir = await root.getDirectoryHandle(ih, { create: true });
      await saveBlobToDirectory(hashDir, file.path || file.name, blob);
      pushToast(`Saved ${file.name} to "${rootName}/${ih}"`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save file', 'error');
    }
  };

  const handleSaveAllToFolder = async () => {
    if (!entry) return;
    const live = getLiveTorrentInstance(entry.infohash);
    if (!live || live.files.length === 0) return;
    const ih = entry.infohash.toLowerCase();

    let root: FileSystemDirectoryHandle | null =
      saveLocation && saveLocationGranted ? saveLocation.directoryHandle : null;
    if (!root) {
      if (!window.showDirectoryPicker) {
        pushToast('Directory save requires desktop Chrome/Edge; use per-file download instead.', 'warn');
        return;
      }
      try {
        root = await window.showDirectoryPicker({ mode: 'readwrite' });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        pushToast(err instanceof Error ? err.message : 'Save to folder failed', 'error');
        return;
      }
    }

    try {
      setSavingAll(true);
      const rootName = root.name;
      const hashDir = await root.getDirectoryHandle(ih, { create: true });
      for (const f of live.files) {
        const blob = await f.blob();
        await saveBlobToDirectory(hashDir, f.path || f.name, blob);
      }
      pushToast(`Saved ${live.files.length} file(s) to "${rootName}/${ih}"`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Save to folder failed', 'error');
    } finally {
      setSavingAll(false);
    }
  };

  if (notFound) {
    return (
      <div className="ref-card-static px-6 py-14 text-center">
        <h1 className="font-display text-3xl font-bold">No torrent specified</h1>
        <p className="mt-2 font-mono text-xs text-[var(--ink-muted)]">
          Open a torrent from the community feed, or paste a magnet URI / Private share link.
        </p>
        <Link
          href="/swarm"
          className="ref-btn-yellow mt-5 inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold uppercase"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Swarm
        </Link>
      </div>
    );
  }

  if (!entry) {
    return <div className="h-64 animate-pulse border-[1.5px] border-[var(--ink)] bg-white" />;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/swarm"
          className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1 font-mono text-xs font-bold shadow-[2px_2px_0px_#171717]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Swarm</span>
        </Link>

        <button
          type="button"
          onClick={() => void scrapeHashes([entry.infohash], entry.trackers)}
          className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717]"
        >
          <RefreshCw className={`h-3 w-3 ${swarm?.status === 'scraping' ? 'animate-spin' : ''}`} />
          <span>Re-scrape Trackers</span>
        </button>
      </div>

      {/* Exact "WAYLINE" split header: Bold display title left + 2x2 pastel taped stickers right */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              ● {formatRelativeTime(entry.createdAt)}
            </span>
            <VisibilityBadge visibility={entry.visibility} />
            <span className="border border-[var(--ink)] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
              {CATEGORY_LABELS[entry.category] || 'Other'}
            </span>
            <SeedHealthBadge
              swarm={swarm}
              threshold={lowSeedThreshold}
              isBlacklisted={Boolean(blacklistHit)}
            />
            {entry.hasLocalHandles && (
              <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#a4d4f7] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                <HardDrive className="h-2.5 w-2.5" />
                DISK LINKED
              </span>
            )}
          </div>

          <h1 className="font-display text-4xl font-bold leading-none tracking-tight sm:text-5xl">
            {displayName}
          </h1>

          {entry.description && (
            <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-soft)]">
              {entry.description}
            </p>
          )}
        </div>

        {/* 2x2 Pastel Taped Spec Cards (matching ROLE / TIMELINE / TEAM / YEAR in reference!) */}
        <div className="grid grid-cols-2 gap-3 lg:col-span-5">
          <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] p-3 font-mono shadow-[2px_2px_0px_#171717]">
            <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">Size</div>
            <div className="mt-0.5 text-base font-bold">
              {displaySize > 0 ? formatBytes(displaySize) : 'Pending'}
            </div>
          </div>
          <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#ffe478] p-3 font-mono shadow-[2px_2px_0px_#171717]">
            <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">Seeders</div>
            <div className="mt-0.5 text-base font-bold">
              {swarm?.seeders !== null && swarm?.seeders !== undefined ? swarm.seeders : '—'}
            </div>
          </div>
          <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] p-3 font-mono shadow-[2px_2px_0px_#171717]">
            <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">Leechers</div>
            <div className="mt-0.5 text-base font-bold">
              {swarm?.leechers !== null && swarm?.leechers !== undefined ? swarm.leechers : '—'}
            </div>
          </div>
          <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#f6b3cf] p-3 font-mono shadow-[2px_2px_0px_#171717]">
            <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">Files</div>
            <div className="mt-0.5 text-base font-bold">{displayFiles.length || '—'}</div>
          </div>
        </div>
      </section>

      {blacklistHit && (
        <div className="flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] bg-[#ff5c77] p-4 font-mono text-xs font-semibold text-white shadow-[3px_3px_0px_#171717]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-bold uppercase tracking-wider">
              Listed in Community Blacklist ({blacklistHit.category})
            </div>
            <p className="mt-1">{blacklistHit.reason}</p>
          </div>
        </div>
      )}

      {/* Dark showcase console panel (matching full-width dark banner below WAYLINE header!) */}
      <section className="ref-card-dark space-y-5 p-6">
        <div className="flex flex-wrap items-center gap-2.5">
          {!transfer ? (
            <>
              <button
                type="button"
                disabled={Boolean(blacklistHit)}
                onClick={() => void startDownload(entry)}
                className="inline-flex items-center gap-2 border-[1.5px] border-[#39ff88] bg-[#39ff88] px-4 py-2 font-mono text-xs font-bold uppercase text-[#06140c] transition hover:bg-[#5cff9d] disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                <span>Download (WebRTC)</span>
              </button>

              <button
                type="button"
                disabled={Boolean(blacklistHit)}
                onClick={() => void contributeSeeds(entry)}
                className={`inline-flex items-center gap-2 border-[1.5px] px-4 py-2 font-mono text-xs font-bold uppercase transition disabled:opacity-40 ${
                  isLowSeed
                    ? 'border-[#f6cc36] bg-[#f6cc36] text-[#171717] hover:bg-[#ffe066]'
                    : 'border-[#f6cc36] bg-transparent text-[#f6cc36] hover:bg-[#f6cc36] hover:text-[#171717]'
                }`}
              >
                <HeartHandshake className="h-4 w-4" />
                <span>Contribute Seeds</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => togglePauseTransfer(entry.infohash)}
                className="inline-flex items-center gap-1.5 border border-white/30 bg-white/10 px-3.5 py-2 font-mono text-xs font-bold text-white hover:border-[#39ff88]"
              >
                {transfer.state === 'paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{transfer.state === 'paused' ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={() => void stopTransfer(entry.infohash)}
                className="inline-flex items-center gap-1.5 border border-[#ff5c77] bg-[#ff5c77]/15 px-3.5 py-2 font-mono text-xs font-bold text-[#ff9bb0] hover:bg-[#ff5c77]/30"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Stop &amp; Drop</span>
              </button>
              {transfer.done && caps.fsAccess && (
                <button
                  type="button"
                  disabled={savingAll}
                  onClick={() => void handleSaveAllToFolder()}
                  className="inline-flex items-center gap-1.5 border border-[#39ff88] bg-[#39ff88] px-3.5 py-2 font-mono text-xs font-bold text-[#06140c]"
                >
                  <FolderOutput className="h-3.5 w-3.5" />
                  <span>{savingAll ? 'Saving…' : 'Save All to Folder'}</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => void copyText(buildShareLink(entry), 'link', 'share link')}
            className="inline-flex items-center gap-1.5 border border-white/25 bg-white/5 px-3 py-2 font-mono text-xs font-semibold text-white hover:border-white"
          >
            {copied === 'link' ? <Check className="h-3.5 w-3.5 text-[#39ff88]" /> : <Link2 className="h-3.5 w-3.5" />}
            <span>Copy Share Link</span>
          </button>

          <button
            type="button"
            onClick={() => void copyText(entry.magnetURI, 'magnet', 'magnet URI')}
            className="inline-flex items-center gap-1.5 border border-white/25 bg-white/5 px-3 py-2 font-mono text-xs font-semibold text-white hover:border-white"
          >
            {copied === 'magnet' ? <Check className="h-3.5 w-3.5 text-[#39ff88]" /> : <Magnet className="h-3.5 w-3.5" />}
            <span>Copy Magnet</span>
          </button>
        </div>

        {/* Live Transfer Progress OR Idle Technical Console */}
        {transfer ? (
          <div className="space-y-3 border border-white/15 bg-black/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#39ff88] animate-pulse-dot" />
                <span className="font-bold uppercase text-[#39ff88]">
                  {transfer.state === 'seeding'
                    ? transfer.intent === 'contribute'
                      ? 'Seeding Contribution Active'
                      : 'Seeding'
                    : transfer.state}
                </span>
                <span className="text-white/75">({(transfer.progress * 100).toFixed(1)}%)</span>
              </div>
              <span className="text-[11px] text-white/60">
                {transfer.verifiedPieces}/{transfer.pieceCount || '—'} pieces · Ratio{' '}
                {formatRatio(transfer.ratio)}
              </span>
            </div>

            <PieceBar pieceMap={transfer.pieceMap} darkSurface />

            <div className="grid grid-cols-2 gap-3 font-mono text-[11px] sm:grid-cols-4">
              <div>
                <span className="text-white/50">Down: </span>
                <span>{formatSpeed(transfer.downloadSpeed)}</span>
              </div>
              <div>
                <span className="text-white/50">Up: </span>
                <span className="text-[#39ff88]">{formatSpeed(transfer.uploadSpeed)}</span>
              </div>
              <div>
                <span className="text-white/50">Peers: </span>
                <span>{transfer.numPeers}</span>
              </div>
              <div>
                <span className="text-white/50">ETA: </span>
                <span>{transfer.done ? 'Complete' : formatEta(transfer.timeRemaining)}</span>
              </div>
            </div>

            <p className="flex items-center gap-1.5 font-mono text-[10px] text-[#ffe478]">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              Keep this tab open to stay connected to the WebRTC swarm and continue seeding pieces.
            </p>
          </div>
        ) : (
          <div className="flex flex-col justify-between gap-2 border border-white/15 bg-black/40 p-4 font-mono text-xs sm:flex-row sm:items-center">
            <div className="min-w-0">
              <div className="text-[10px] uppercase text-white/45">SHA-1 Infohash</div>
              <div className="mt-0.5 break-all text-[#39ff88]">{entry.infohash}</div>
            </div>
            <button
              type="button"
              onClick={() => void copyText(entry.infohash, 'hash', 'infohash')}
              className="inline-flex shrink-0 items-center gap-1 border border-white/25 px-2.5 py-1 text-[11px] text-white hover:border-[#39ff88] hover:text-[#39ff88]"
            >
              {copied === 'hash' ? <Check className="h-3 w-3 text-[#39ff88]" /> : <Copy className="h-3 w-3" />}
              <span>Copy Hash</span>
            </button>
          </div>
        )}
      </section>

      {/* File Manifest & Trackers */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <section className="ref-card-static space-y-3 p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold">File Manifest ({displayFiles.length})</h2>
            {!blacklistHit && (
              <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#a8e8c6] px-2 py-0.5 font-mono text-[10px] font-bold">
                <ShieldCheck className="h-3 w-3" />
                Clean
              </span>
            )}
          </div>

          {displayFiles.length === 0 ? (
            <p className="border-[1.5px] border-dashed border-[var(--ink)]/40 bg-[#faf9f5] px-3 py-6 text-center font-mono text-xs text-[var(--ink-muted)]">
              Metadata not loaded yet. Click Download or Contribute Seeds to fetch file details from
              WebRTC peers.
            </p>
          ) : (
            <div className="divide-y divide-[var(--paper-line)] border-[1.5px] border-[var(--ink)] bg-[#faf9f5]">
              {displayFiles.map((f, idx) => (
                <div
                  key={`${f.path}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3 py-2 font-mono text-[11px]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileIcon className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    <span className="truncate font-medium">{f.path || f.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-[var(--ink-muted)]">{formatBytes(f.size)}</span>
                    {transfer?.ready && (
                      <button
                        type="button"
                        onClick={() => void handleSaveFile(idx)}
                        className="ref-btn-yellow px-2 py-0.5 text-[10px] font-bold"
                      >
                        Save
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ref-card-static space-y-3 p-5 lg:col-span-2">
          <h2 className="font-display text-2xl font-bold">WSS Trackers</h2>
          <div className="space-y-1.5">
            {(swarm && swarm.trackers.length > 0
              ? swarm.trackers
              : entry.trackers.map((t) => ({ tracker: t, status: 'pending' as const }))
            ).map((tr) => (
              <div
                key={tr.tracker}
                className="flex items-center justify-between gap-2 border border-[var(--ink)] bg-[#faf9f5] px-2.5 py-1.5 font-mono text-[10px]"
              >
                <span className="truncate font-medium">{tr.tracker}</span>
                {'seeders' in tr && tr.status === 'ok' ? (
                  <span className="shrink-0 bg-[#a8e8c6] px-1.5 py-0.5 font-bold">
                    S:{tr.seeders} L:{tr.leechers}
                  </span>
                ) : tr.status === 'pending' ? (
                  <span className="shrink-0 text-[var(--ink-muted)]">…</span>
                ) : (
                  <span className="shrink-0 bg-[#ffe478] px-1.5 py-0.5 font-bold">
                    {tr.status}
                  </span>
                )}
              </div>
            ))}
          </div>
          <p className="font-mono text-[10px] text-[var(--ink-muted)]">
            Browser WebTorrent peers only connect to WebRTC-capable seeders via WSS trackers.
          </p>
        </section>
      </div>
    </div>
  );
}

export default function TorrentDetailPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse border-[1.5px] border-[var(--ink)] bg-white" />}>
      <TorrentDetailInner />
    </Suspense>
  );
}
