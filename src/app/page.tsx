'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  HardDrive,
  HeartHandshake,
  Magnet,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { TorrentCategory } from '@/types/torrent';
import { formatBytes, formatRelativeTime, truncateHash } from '@/lib/format';
import { parseMagnetURI, parseShareHash } from '@/lib/share-link';
import { useApp } from '@/components/AppContext';
import { TorrentCard } from '@/components/TorrentCard';
import { SeedHealthBadge } from '@/components/StatusBadge';

type SortKey = 'newest' | 'seeds_asc' | 'seeds_desc' | 'size_desc' | 'size_asc' | 'name';
type FilterTab = 'all' | 'low-seed' | 'local' | TorrentCategory;

export default function CommunityFeedPage() {
  const router = useRouter();
  const {
    entries,
    catalogSource,
    swarmMap,
    transfers,
    isScraping,
    isLoadingFeed,
    scrapeHashes,
    refreshFeed,
    contributeSeeds,
    lowSeedThreshold,
    blacklist,
    caps,
    pushToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [tab, setTab] = useState<FilterTab>('all');
  const [quickOpen, setQuickOpen] = useState('');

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

  const handleQuickOpen = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickOpen.trim();
    if (!raw) return;

    if (raw.includes('#ft=')) {
      const hashPart = raw.slice(raw.indexOf('#'));
      if (parseShareHash(hashPart)) {
        router.push(`/torrent/${hashPart}`);
        return;
      }
    }

    const parsedMagnet = parseMagnetURI(raw);
    if (parsedMagnet) {
      router.push(
        `/torrent/?ih=${encodeURIComponent(parsedMagnet.infohash)}&m=${encodeURIComponent(
          parsedMagnet.magnetURI
        )}`
      );
      return;
    }

    pushToast('Enter a valid magnet URI, 40-char infohash, or FTorrent share link', 'warn');
  };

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

  const seedingCount = transfers.filter((t) => t.state === 'seeding').length;
  const activePeers = transfers.reduce((acc, t) => acc + t.numPeers, 0);

  // Featured top-2 alternating dark/yellow showcase banners (matching Tandem/Forge in desing_ref_ui_ux.jpg)
  const showSpotlight = tab === 'all' && !query.trim() && sortBy === 'newest' && filtered.length >= 2;
  const spotlightPair = showSpotlight ? filtered.slice(0, 2) : [];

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

        {/* Primary sharp CTA buttons matching "CONTACT ME" */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/share"
            className="ref-btn-dark inline-flex items-center gap-2 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em]"
          >
            <Upload className="h-4 w-4" />
            <span>Share Local Files</span>
          </Link>
          <button
            type="button"
            onClick={() => setTab(tab === 'low-seed' ? 'all' : 'low-seed')}
            className="ref-btn-yellow inline-flex items-center gap-2 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em]"
          >
            <HeartHandshake className="h-4 w-4" />
            <span>Revive Low-Seed ({lowSeedCount})</span>
          </button>
        </div>
      </section>

      {/* 2. PASTEL TAPED METRIC CARDS — Exact layout of "The results" row in desing_ref_ui_ux.jpg */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] p-4 shadow-[3px_3px_0px_#171717] -rotate-[0.6deg]">
          <div className="font-display text-3xl font-bold text-[var(--ink)]">{entries.length}</div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
            Indexed ({catalogSource === 'github' ? 'GitHub' : 'local'})
          </div>
        </div>
        <button
          type="button"
          onClick={() => setTab('low-seed')}
          className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#ffe478] p-4 text-left shadow-[3px_3px_0px_#171717] rotate-[0.5deg] transition hover:-translate-y-0.5"
        >
          <div className="font-display text-3xl font-bold text-[var(--ink)]">{lowSeedCount}</div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
            Low-Seed (≤{lowSeedThreshold})
          </div>
        </button>
        <Link
          href="/transfers"
          className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] p-4 shadow-[3px_3px_0px_#171717] -rotate-[0.4deg] transition hover:-translate-y-0.5"
        >
          <div className="font-display text-3xl font-bold text-[var(--ink)]">
            {seedingCount}/{activePeers}
          </div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
            Seeding / Peers
          </div>
        </Link>
        <Link
          href="/about#blacklist"
          className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#f6b3cf] p-4 shadow-[3px_3px_0px_#171717] rotate-[0.6deg] transition hover:-translate-y-0.5"
        >
          <div className="font-display text-3xl font-bold text-[var(--ink)]">
            {blacklist?.document.entries.length ?? 0}
          </div>
          <div className="mt-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
            Blocked Hashes
          </div>
        </Link>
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

      {/* Quick Open Magnet / Private Share Link Sticky Bar */}
      <form
        onSubmit={handleQuickOpen}
        className="flex flex-col gap-2 border-[1.5px] border-[var(--ink)] bg-white p-2.5 shadow-[3px_3px_0px_#171717] sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-2.5 px-2">
          <Magnet className="h-4 w-4 shrink-0 text-[#2563eb]" />
          <input
            type="text"
            value={quickOpen}
            onChange={(e) => setQuickOpen(e.target.value)}
            placeholder="Paste a magnet URI, 40-char infohash, or Private FTorrent share link…"
            className="w-full bg-transparent py-1.5 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="ref-btn-dark inline-flex items-center justify-center gap-1.5 px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-wider"
        >
          <span>Open</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </form>

      {/* 3. ALTERNATING DARK/YELLOW SHOWCASE — Exact "Tandem / Forge" layout from Row 3 Right! */}
      {showSpotlight && (
        <section>
          <div className="flex items-end">
            <span className="ref-folder-tab border-[1.5px] border-b-0 border-[var(--ink)] bg-[#2563eb] px-4 py-1.5 pr-6 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
              + SPOTLIGHT 01
            </span>
            <span className="ref-folder-tab -ml-2 border-[1.5px] border-b-0 border-[var(--ink)] bg-[var(--ink)] px-4 py-1.5 pr-6 font-mono text-[10px] font-bold uppercase tracking-wider text-[#ffe478]">
              + SPOTLIGHT 02
            </span>
          </div>

          <div className="overflow-hidden border-[1.5px] border-[var(--ink)] shadow-[4px_4px_0px_#171717]">
            {spotlightPair.map((item, idx) => {
              const isDark = idx === 0;
              const sw = swarmMap[item.infohash.toLowerCase()];
              const seedVal = sw?.seeders ?? null;
              const leechVal = sw?.leechers ?? null;
              return (
                <div
                  key={item.infohash}
                  className={`grid grid-cols-1 gap-5 p-6 sm:p-7 md:grid-cols-5 md:items-center ${
                    isDark
                      ? 'bg-[#1c1d20] text-white'
                      : 'border-t-[1.5px] border-[var(--ink)] bg-[#f6cc36] text-[var(--ink)]'
                  }`}
                >
                  <div className="space-y-2 md:col-span-3">
                    <div
                      className={`inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider ${
                        isDark ? 'text-white/65' : 'text-[var(--ink-soft)]'
                      }`}
                    >
                      <span>● {formatRelativeTime(item.createdAt)}</span>
                      <SeedHealthBadge swarm={sw} threshold={lowSeedThreshold} />
                    </div>
                    <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                      {item.name}
                    </h2>
                    <p
                      className={`max-w-lg text-sm leading-relaxed ${
                        isDark ? 'text-white/75' : 'text-[var(--ink-soft)]'
                      }`}
                    >
                      {item.description || item.files[0]?.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <Link
                        href={`/torrent/?ih=${encodeURIComponent(item.infohash)}`}
                        className={`inline-flex items-center gap-1.5 border-[1.5px] px-3.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                          isDark
                            ? 'border-[#39ff88] bg-[#39ff88] text-[#06140c] hover:bg-[#5cff9d]'
                            : 'border-[var(--ink)] bg-[var(--ink)] text-[#ffe478] hover:bg-[#2f2f34]'
                        }`}
                      >
                        <span>View Torrent</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => void contributeSeeds(item)}
                        className={`inline-flex items-center gap-1.5 border-[1.5px] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                          isDark
                            ? 'border-white/30 text-white hover:border-[#ffe478] hover:text-[#ffe478]'
                            : 'border-[var(--ink)] bg-white text-[var(--ink)] hover:bg-[#a8e8c6]'
                        }`}
                      >
                        <HeartHandshake className="h-3.5 w-3.5" />
                        <span>Contribute Seeds</span>
                      </button>
                    </div>
                  </div>

                  {/* Right preview ticket card echoing angled phone mockups in reference */}
                  <div className="md:col-span-2">
                    <div
                      className={`border-[1.5px] p-4 font-mono text-xs transition hover:rotate-0 ${
                        isDark
                          ? 'rotate-1 border-white/25 bg-[#111214] text-white'
                          : '-rotate-1 border-[var(--ink)] bg-white text-[var(--ink)] shadow-[3px_3px_0px_#171717]'
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between text-[10px] opacity-70">
                        <span>INFOHASH</span>
                        <span>{formatBytes(item.size)}</span>
                      </div>
                      <div
                        className={`break-all border px-2.5 py-2 text-[11px] font-bold ${
                          isDark
                            ? 'border-[#39ff88]/30 bg-black text-[#39ff88]'
                            : 'border-[var(--ink)] bg-[#faf9f5] text-[var(--ink)]'
                        }`}
                      >
                        {truncateHash(item.infohash, 12, 8)}
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[11px]">
                        <div
                          className={`border px-2 py-1.5 ${
                            isDark ? 'border-white/15 bg-white/5' : 'border-[var(--ink)] bg-[#a8e8c6]'
                          }`}
                        >
                          <div className="text-[9px] uppercase opacity-70">Seeds</div>
                          <div className="text-base font-bold">
                            {seedVal !== null ? seedVal : '—'}
                          </div>
                        </div>
                        <div
                          className={`border px-2 py-1.5 ${
                            isDark ? 'border-white/15 bg-white/5' : 'border-[var(--ink)] bg-[#a4d4f7]'
                          }`}
                        >
                          <div className="text-[9px] uppercase opacity-70">Leech</div>
                          <div className="text-base font-bold">
                            {leechVal !== null ? leechVal : '—'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. FEATURED WORKS / COMMUNITY FEED HEADER + TABS + GRID */}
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
