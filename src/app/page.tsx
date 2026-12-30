'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  HardDrive,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Smile,
  Sparkles,
} from 'lucide-react';
import type { TorrentCategory } from '@/types/torrent';
import { useApp } from '@/components/AppContext';
import { TorrentCard } from '@/components/TorrentCard';

type SortKey = 'newest' | 'seeds_asc' | 'seeds_desc' | 'size_desc' | 'size_asc' | 'name';
type FilterTab = 'all' | 'low-seed' | 'local' | TorrentCategory;

export default function CommunityFeedPage() {
  const {
    entries,
    swarmMap,
    transfers,
    isScraping,
    isLoadingFeed,
    scrapeHashes,
    refreshFeed,
    lowSeedThreshold,
    caps,
  } = useApp();

  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [tab, setTab] = useState<FilterTab>('all');

  const transferByHash = useMemo(() => {
    const map = new Map<string, (typeof transfers)[number]>();
    for (const t of transfers) map.set(t.infohash.toLowerCase(), t);
    return map;
  }, [transfers]);

  const lowSeedCount = useMemo(() => {
    return entries.filter((e) => {
      const s = swarmMap[e.infohash.toLowerCase()];
      return s && s.status === 'ok' && s.seeders !== null && s.seeders <= lowSeedThreshold;
    }).length;
  }, [entries, swarmMap, lowSeedThreshold]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = entries.filter((e) => {
      if (tab === 'low-seed') {
        const s = swarmMap[e.infohash.toLowerCase()];
        if (!(s && s.status === 'ok' && s.seeders !== null && s.seeders <= lowSeedThreshold)) {
          return false;
        }
      } else if (tab === 'local') {
        if (e.source !== 'local' && !e.hasLocalHandles) return false;
      } else if (tab !== 'all' && e.category !== tab) {
        return false;
      }

      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.infohash.toLowerCase().includes(q) ||
        (e.description || '').toLowerCase().includes(q) ||
        e.files.some((f) => f.name.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      const sa = swarmMap[a.infohash.toLowerCase()]?.seeders ?? -1;
      const sb = swarmMap[b.infohash.toLowerCase()]?.seeders ?? -1;
      switch (sortBy) {
        case 'newest':
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        case 'seeds_asc':
          return (sa === -1 ? 999999 : sa) - (sb === -1 ? 999999 : sb);
        case 'seeds_desc':
          return sb - sa;
        case 'size_desc':
          return b.size - a.size;
        case 'size_asc':
          return a.size - b.size;
        case 'name':
          return a.name.localeCompare(b.name);
        default:
          return 0;
      }
    });
  }, [entries, query, sortBy, tab, swarmMap, lowSeedThreshold]);

  const tabOptions: Array<{ id: FilterTab; label: string; count?: number }> = [
    { id: 'all', label: '+ ALL', count: entries.length },
    { id: 'low-seed', label: '+ LOW SEED', count: lowSeedCount },
    {
      id: 'local',
      label: '+ YOURS',
      count: entries.filter((e) => e.source === 'local' || e.hasLocalHandles).length,
    },
    { id: 'video', label: 'VIDEO' },
    { id: 'audio', label: 'AUDIO' },
    { id: 'software', label: 'SOFTWARE' },
    { id: 'archive', label: 'ARCHIVE' },
  ];

  return (
    <div className="space-y-10">
      {/* 1. HERO — Exact layout of top-left "ROBIN" collage panel in desing_ref_ui_ux.jpg */}
      <section className="relative flex flex-col items-center px-2 pb-4 pt-6 text-center sm:pt-10">
        <span className="font-hand mb-2 text-2xl font-bold text-[var(--ink-soft)]">
          peer-to-peer · browser swarm
        </span>

        {/* Big boxed display wordmark with floating pastel stickers & blue resize handles */}
        <div className="relative inline-block">
          {/* Top-left tilted mint sticker */}
          <span className="pointer-events-none absolute -left-8 -top-5 hidden -rotate-6 border border-[var(--ink)] bg-[#a8e8c6] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            ZERO BACKEND
          </span>

          {/* Top-right tilted yellow sticker */}
          <span className="pointer-events-none absolute -right-10 -top-4 hidden rotate-3 border border-[var(--ink)] bg-[#ffe478] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            ZERO COPIES
          </span>

          {/* Selection box with blue square handles */}
          <div className="ref-selection-box px-7 py-2 sm:px-12 sm:py-3">
            <span className="ref-handle -left-1.5 -top-1.5" />
            <span className="ref-handle -right-1.5 -top-1.5" />
            <span className="ref-handle -bottom-1.5 -left-1.5" />
            <span className="ref-handle -bottom-1.5 -right-1.5" />
            <h1 className="font-display text-5xl font-bold tracking-[0.06em] text-[var(--ink)] sm:text-7xl">
              FTORRENT
            </h1>
          </div>

          {/* Bottom-left tilted peach sticker */}
          <span className="pointer-events-none absolute -bottom-4 -left-9 hidden rotate-3 border border-[var(--ink)] bg-[#ffd29d] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            WebTorrent
          </span>

          {/* Bottom-right tilted mint sticker */}
          <span className="pointer-events-none absolute -bottom-4 -right-9 hidden -rotate-3 border border-[var(--ink)] bg-[#a4d4f7] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            Chrome / Edge
          </span>
        </div>

        {/* Tiny inline status note matching "OPEN TO NEW WORK" line */}
        <div className="mt-7 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-soft)]">
          <span className="h-2 w-2 rounded-full border border-[var(--ink)] bg-[#22c55e] animate-pulse-dot" />
          <span>Public feed · Private unlisted links · blacklist.json checked</span>
        </div>

        {/* Bold centered tagline matching "I design software that gets out of your way." */}
        <p className="mt-4 max-w-xl text-2xl font-bold leading-snug tracking-tight text-[var(--ink)] sm:text-3xl">
          Share freely. Seed together.{' '}
          <span className="inline-flex h-6 w-6 -translate-y-0.5 items-center justify-center rounded-full border-[1.5px] border-[var(--ink)] bg-[#22c55e] align-middle text-xs text-white">
            ●
          </span>
          <br />
          Direct from your local files.{' '}
          <Sparkles className="inline h-6 w-6 -translate-y-0.5 text-[#ff5c9e]" />
        </p>
      </section>

      {/* Non-Chromium notice */}
      {caps.ready && !caps.fsAccess && (
        <div className="flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] bg-[#ffe478] px-4 py-2.5 font-mono text-[11px] font-semibold text-[var(--ink)] shadow-[3px_3px_0px_#171717]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Desktop Chrome/Edge recommended: this browser lacks the File System Access API
            (`showDirectoryPicker`), so seeding falls back to standard file selection without
            persistent disk handle resume.
          </p>
        </div>
      )}

      {/* 2. FEATURED WORKS / COMMUNITY FEED HEADER + TABS + GRID */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="font-hand text-xl font-bold text-[var(--ink-muted)]">
              explore the swarm
            </span>
            <h2 className="font-display text-4xl font-bold tracking-tight text-[var(--ink)] sm:text-5xl">
              COMMUNITY FEED
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void scrapeHashes(entries.map((e) => e.infohash))}
            disabled={isScraping || entries.length === 0}
            className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isScraping ? 'animate-spin' : ''}`} />
            <span>{isScraping ? 'Scraping…' : 'Refresh Swarm'}</span>
          </button>
        </div>

        {/* Slanted Folder-Tab Filters */}
        <div className="flex flex-wrap items-end gap-1 border-b-[1.5px] border-[var(--ink)]">
          {tabOptions.map((opt) => {
            const active = tab === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTab(opt.id)}
                className={`ref-folder-tab flex items-center gap-1.5 border-[1.5px] border-b-0 border-[var(--ink)] px-3 py-1.5 pr-5 font-mono text-[11px] font-bold tracking-wider transition ${
                  active
                    ? opt.id === 'low-seed'
                      ? 'bg-[#ffe478] text-[var(--ink)]'
                      : 'bg-[var(--ink)] text-[#ffe478]'
                    : 'bg-white text-[var(--ink)] hover:bg-[#f1efe6]'
                }`}
              >
                <span>{opt.label}</span>
                {typeof opt.count === 'number' && (
                  <span className={active ? 'opacity-80' : 'text-[var(--ink-muted)]'}>
                    {opt.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Search & Sort Controls */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title, filename, or infohash…"
              className="w-full border-[1.5px] border-[var(--ink)] bg-white py-2 pl-9 pr-3 font-mono text-xs text-[var(--ink)] shadow-[2px_2px_0px_#171717] placeholder:text-[var(--ink-muted)] focus:bg-[#fffef7] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-[var(--ink)]" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Sort torrents"
              className="border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-xs font-semibold text-[var(--ink)] shadow-[2px_2px_0px_#171717] focus:outline-none"
            >
              <option value="newest">Sort: Newest first</option>
              <option value="seeds_asc">Sort: Fewest seeds</option>
              <option value="seeds_desc">Sort: Most seeds</option>
              <option value="size_desc">Sort: Largest size</option>
              <option value="size_asc">Sort: Smallest size</option>
              <option value="name">Sort: Name (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Torrent Card Grid */}
        {isLoadingFeed ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-64 animate-pulse border-[1.5px] border-[var(--ink)] bg-white"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="ref-card-static px-6 py-12 text-center">
            <HardDrive className="mx-auto mb-3 h-7 w-7 text-[var(--ink-muted)]" />
            <p className="font-display text-xl font-bold">No matching torrents</p>
            <p className="mx-auto mt-1 max-w-md font-mono text-xs text-[var(--ink-muted)]">
              {tab === 'low-seed'
                ? 'No torrents currently report low seed counts from responding WebSocket trackers. Try clicking Refresh Swarm.'
                : 'Adjust your search or tab filter, or share local files to create a new torrent.'}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setTab('all');
                }}
                className="ref-btn-light px-3 py-1.5 font-mono text-xs font-bold"
              >
                Reset filters
              </button>
              <button
                type="button"
                onClick={() => void refreshFeed()}
                className="ref-btn-yellow px-3 py-1.5 font-mono text-xs font-bold"
              >
                Reload feed
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((entry, idx) => (
              <TorrentCard
                key={entry.infohash}
                entry={entry}
                index={idx}
                swarm={swarmMap[entry.infohash.toLowerCase()]}
                transfer={transferByHash.get(entry.infohash.toLowerCase())}
              />
            ))}
          </div>
        )}
      </section>

      {/* 5. CLOSING BAND — Exact "LET'S TALK" bottom-left panel from desing_ref_ui_ux.jpg */}
      <section className="flex flex-col items-center border-t-[1.5px] border-dashed border-[var(--ink)]/30 pt-10 text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full border-2 border-[var(--ink)] bg-[#f6cc36] shadow-[3px_3px_0px_#171717]">
          <Smile className="h-8 w-8 text-[var(--ink)]" strokeWidth={2.2} />
        </div>
        <h2 className="font-display text-4xl font-bold tracking-tight text-[var(--ink)] sm:text-5xl">
          SEED TOGETHER
        </h2>
        <p className="mt-2 max-w-md text-sm text-[var(--ink-soft)]">
          Zero custom backend. Zero copied files. Keep a tab open on a low-seed torrent to help keep
          the WebRTC swarm alive.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2.5">
          <Link href="/share" className="ref-btn-dark px-4 py-2 font-mono text-xs font-bold uppercase">
            Share Files
          </Link>
          <Link
            href="/about"
            className="ref-btn-light px-4 py-2 font-mono text-xs font-bold uppercase shadow-[2px_2px_0px_#171717]"
          >
            Read Limitations
          </Link>
        </div>
      </section>
    </div>
  );
}
