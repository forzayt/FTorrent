'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  HardDrive,
  HeartHandshake,
  Link2,
  ShieldAlert,
} from 'lucide-react';
import type { ActiveTransferSnapshot, SwarmStats, TorrentEntry } from '@/types/torrent';
import { CATEGORY_LABELS } from '@/lib/constants';
import { formatBytes, formatRelativeTime, formatSpeed, truncateHash } from '@/lib/format';
import { buildShareLink } from '@/lib/share-link';
import { useApp } from './AppContext';
import { PieceBar } from './PieceBar';
import { SeedHealthBadge, VisibilityBadge } from './StatusBadge';

interface TorrentCardProps {
  entry: TorrentEntry;
  index?: number;
  swarm?: SwarmStats;
  transfer?: ActiveTransferSnapshot;
}

/**
 * Modeled after the "FEATURED WORKS" cards in desing_ref_ui_ux.jpg:
 * Crisp white bordered frame, bold dark inner technical header strip with timestamp + hash,
 * clean title, monospace file/size/seed/leech row, and tactile action bar.
 */
export function TorrentCard({ entry, index, swarm, transfer }: TorrentCardProps) {
  const { checkBlacklist, contributeSeeds, startDownload, pushToast, lowSeedThreshold } = useApp();
  const [copiedField, setCopiedField] = useState<'hash' | 'link' | null>(null);

  const blacklistHit = checkBlacklist(entry.infohash);
  const seeders = swarm?.seeders ?? null;
  const leechers = swarm?.leechers ?? null;
  const isLowSeed =
    !blacklistHit &&
    swarm?.status === 'ok' &&
    seeders !== null &&
    seeders <= lowSeedThreshold;

  const isSeedingNow = transfer?.state === 'seeding';
  const isActive = Boolean(transfer);

  const copyText = async (text: string, field: 'hash' | 'link', label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      pushToast(`Copied ${label}`, 'success');
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      pushToast('Clipboard unavailable — copy manually from details page', 'warn');
    }
  };

  const detailHref =
    entry.visibility === 'private'
      ? buildShareLink(entry, '')
      : `/torrent/?ih=${encodeURIComponent(entry.infohash)}`;

  const primaryFileLabel =
    entry.files.length > 1
      ? `${entry.files.length} files`
      : entry.files[0]?.name || entry.name;

  return (
    <article
      className={`group flex flex-col justify-between overflow-hidden ${
        blacklistHit
          ? 'border-[1.5px] border-[var(--ink)] bg-[#ffe5ea] shadow-[3px_3px_0px_#e53950]'
          : isLowSeed
          ? 'ref-card-lowseed'
          : 'ref-card'
      }`}
    >
      <div>
        {/* Inner dark/colored technical header strip matching reference card thumbnail */}
        <div
          className={`flex flex-col justify-between gap-3 border-b-[1.5px] border-[var(--ink)] p-3.5 ${
            blacklistHit
              ? 'bg-[#2a1216] text-white'
              : index !== undefined && index % 2 === 1
              ? 'bg-[#1c1d20] text-white'
              : 'bg-[#f6cc36] text-[var(--ink)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-wider">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  blacklistHit
                    ? 'bg-[#ff5c77]'
                    : index !== undefined && index % 2 === 1
                    ? 'bg-[#39ff88]'
                    : 'bg-[var(--ink)]'
                }`}
              />
              {formatRelativeTime(entry.createdAt)}
            </span>
            <SeedHealthBadge
              swarm={swarm}
              threshold={lowSeedThreshold}
              isBlacklisted={Boolean(blacklistHit)}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void copyText(entry.infohash, 'hash', 'infohash')}
              className={`inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                blacklistHit || (index !== undefined && index % 2 === 1)
                  ? 'border-white/25 bg-black/35 text-[#39ff88] hover:border-[#39ff88]'
                  : 'border-[var(--ink)] bg-white/85 text-[var(--ink)] hover:bg-white'
              }`}
              title="Click to copy full infohash"
            >
              <span>{truncateHash(entry.infohash, 9, 5)}</span>
              {copiedField === 'hash' ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3 opacity-75" />
              )}
            </button>

            <span
              className={`border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                blacklistHit || (index !== undefined && index % 2 === 1)
                  ? 'border-white/25 bg-white/10 text-white'
                  : 'border-[var(--ink)] bg-[var(--ink)] text-[#ffe478]'
              }`}
            >
              {CATEGORY_LABELS[entry.category] || 'Other'}
            </span>
          </div>
        </div>

        {/* White card body */}
        <div className="p-4">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <VisibilityBadge visibility={entry.visibility} />
            {entry.hasLocalHandles && (
              <span
                className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#a4d4f7] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--ink)]"
                title="Original local disk handle linked (zero-copy)"
              >
                <HardDrive className="h-2.5 w-2.5" />
                DISK
              </span>
            )}
          </div>

          <Link href={detailHref} className="block focus:outline-none">
            <h3 className="font-display line-clamp-1 text-xl font-bold tracking-tight text-[var(--ink)] transition group-hover:text-[#2563eb]">
              {entry.name}
            </h3>
          </Link>

          <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--ink-muted)]" title={primaryFileLabel}>
            {primaryFileLabel}
          </p>

          {/* Compact pastel stats row */}
          <div className="mt-3 grid grid-cols-3 gap-1.5 font-mono text-[11px]">
            <div className="border border-[var(--ink)] bg-[#f4f2ea] px-2 py-1">
              <div className="text-[9px] font-bold uppercase text-[var(--ink-muted)]">Size</div>
              <div className="font-bold text-[var(--ink)]">
                {entry.size > 0 ? formatBytes(entry.size) : '—'}
              </div>
            </div>
            <div
              className={`border border-[var(--ink)] px-2 py-1 ${
                seeders === null
                  ? 'bg-[#f4f2ea]'
                  : seeders <= lowSeedThreshold
                  ? 'bg-[#ffe478]'
                  : 'bg-[#a8e8c6]'
              }`}
            >
              <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">Seeds</div>
              <div className="font-bold text-[var(--ink)]">
                {seeders !== null ? seeders : '—'}
              </div>
            </div>
            <div className="border border-[var(--ink)] bg-[#e6f2fc] px-2 py-1">
              <div className="text-[9px] font-bold uppercase text-[var(--ink-soft)]">Leech</div>
              <div className="font-bold text-[var(--ink)]">
                {leechers !== null ? leechers : '—'}
              </div>
            </div>
          </div>

          {/* Live transfer progress bar */}
          {transfer && (
            <div className="mt-3 border-[1.5px] border-[var(--ink)] bg-[#1c1d20] p-2 text-white">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px]">
                <span className="font-bold uppercase text-[#39ff88]">
                  {transfer.state === 'seeding'
                    ? 'Seeding'
                    : transfer.state === 'downloading'
                    ? `Fetching ${(transfer.progress * 100).toFixed(0)}%`
                    : transfer.state}
                </span>
                <span className="text-white/75">
                  ↓{formatSpeed(transfer.downloadSpeed)} ↑{formatSpeed(transfer.uploadSpeed)}
                </span>
              </div>
              <PieceBar pieceMap={transfer.pieceMap} compact darkSurface />
            </div>
          )}

          {blacklistHit && (
            <div className="mt-3 flex items-start gap-2 border border-[var(--ink)] bg-[#ff5c77] px-2.5 py-1.5 font-mono text-[10px] font-semibold text-white">
              <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />
              <span className="line-clamp-2">{blacklistHit.reason}</span>
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5 border-t-[1.5px] border-[var(--ink)] bg-[#faf9f5] px-4 py-2.5">
        {isLowSeed && !isSeedingNow ? (
          <button
            type="button"
            disabled={Boolean(blacklistHit)}
            onClick={() => void contributeSeeds(entry)}
            className="ref-btn-yellow flex flex-1 items-center justify-center gap-1.5 px-2.5 py-1.5 font-mono text-[11px] font-bold disabled:opacity-40"
          >
            <HeartHandshake className="h-3.5 w-3.5" />
            <span>Contribute Seeds</span>
          </button>
        ) : isActive ? (
          <Link
            href="/transfers"
            className="ref-btn-neon flex flex-1 items-center justify-center gap-1.5 px-2.5 py-1.5 font-mono text-[11px] font-bold"
          >
            <span>{isSeedingNow ? 'Seeding Live' : 'View Transfer'}</span>
          </Link>
        ) : (
          <button
            type="button"
            disabled={Boolean(blacklistHit)}
            onClick={() => void startDownload(entry)}
            className="ref-btn-dark flex flex-1 items-center justify-center gap-1.5 px-2.5 py-1.5 font-mono text-[11px] font-bold disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </button>
        )}

        {!isLowSeed && !isActive && !blacklistHit && (
          <button
            type="button"
            onClick={() => void contributeSeeds(entry)}
            className="ref-btn-light flex h-[31px] w-[31px] shrink-0 items-center justify-center hover:bg-[#ffe478]"
            title="Contribute Seeds (requires a granted save/seed folder)"
            aria-label="Contribute Seeds"
          >
            <HeartHandshake className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => void copyText(buildShareLink(entry), 'link', 'share link')}
          className="ref-btn-light flex h-[31px] w-[31px] shrink-0 items-center justify-center hover:bg-[#a8e8c6]"
          title="Copy share link"
          aria-label="Copy share link"
        >
          {copiedField === 'link' ? (
            <Check className="h-3.5 w-3.5 text-[#16a34a]" />
          ) : (
            <Link2 className="h-3.5 w-3.5" />
          )}
        </button>

        <Link
          href={detailHref}
          className="ref-btn-light flex h-[31px] w-[31px] shrink-0 items-center justify-center hover:bg-[#a4d4f7]"
          title="Open torrent details"
          aria-label="Open torrent details"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}
