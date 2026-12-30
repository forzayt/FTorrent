'use client';

import React, { useMemo, useState } from 'react';
import {
  HardDrive,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { TorrentCategory } from '@/types/torrent';
import { useApp } from '@/components/AppContext';
import { TorrentCard } from '@/components/TorrentCard';

type SortKey = 'newest' | 'seeds_asc' | 'seeds_desc' | 'size_desc' | 'size_asc' | 'name';
type FilterTab = 'all' | 'low-seed' | 'local' | TorrentCategory;

export default function SwarmPage() {
  const {
    entries,
    networkPeers,
    swarmMap,
    transfers,
    isScraping,
    isLoadingFeed,
    scrapeHashes,
    refreshFeed,
    lowSeedThreshold,
  } = useApp();

  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [tab, setTab] = useState<FilterTab>('all');

  const transferByHash = useMemo(() => {
    const map = new Map<string, (typeof transfers)[number]>();
    for (const t of transfers) map.set(t.infohash.toLowerCase(), t);
    return map;
  }, [transfers]);

  const liveSeedingHashes = useMemo(() => {
    const set = new Set<string>();
    for (const t of transfers) {
      if (t.state === 'seeding') set.add(t.infohash.toLowerCase());
    }
    return set;
  }, [transfers]);

  // Only show torrents with at least one live seeder (or a local active seeding
  // transfer). Dead / zero-seed / unreachable entries stay hidden.
  const liveEntries = useMemo(() => {
    return entries.filter((e) => {
      const ih = e.infohash.toLowerCase();
      if (liveSeedingHashes.has(ih)) return true;
      const s = swarmMap[ih];
      return Boolean(s && s.status === 'ok' && s.seeders !== null && s.seeders >= 1);
    });
  }, [entries, swarmMap, liveSeedingHashes]);

  const hiddenDeadCount = entries.length - liveEntries.length;

  const lowSeedCount = useMemo(() => {
    return liveEntries.filter((e) => {
      const s = swarmMap[e.infohash.toLowerCase()];
      return s && s.status === 'ok' && s.seeders !== null && s.seeders <= lowSeedThreshold;
    }).length;
  }, [liveEntries, swarmMap, lowSeedThreshold]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = liveEntries.filter((e) => {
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
  }, [liveEntries, query, sortBy, tab, swarmMap, lowSeedThreshold]);

  const tabOptions: Array<{ id: FilterTab; label: string; count?: number }> = [
    { id: 'all', label: '+ ALL', count: liveEntries.length },
    { id: 'low-seed', label: '+ LOW SEED', count: lowSeedCount },
    {
      id: 'local',
      label: '+ YOURS',
      count: liveEntries.filter((e) => e.source === 'local' || e.hasLocalHandles).length,
    },
    { id: 'video', label: 'VIDEO' },
    { id: 'audio', label: 'AUDIO' },
    { id: 'software', label: 'SOFTWARE' },
    { id: 'archive', label: 'ARCHIVE' },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="font-hand text-xl font-bold text-[var(--ink-muted)]">
            explore the swarm
          </span>
          <h1 className="font-display text-4xl font-bold tracking-tight text-[var(--ink)] sm:text-5xl">
            COMMUNITY FEED
          </h1>
          <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
            {networkPeers > 0
              ? `${networkPeers} FTorrent peer${networkPeers === 1 ? '' : 's'} online · live P2P push · auto-sync every 8s`
              : 'Live P2P mesh — waiting for other FTorrent tabs to sync… (auto-sync every 8s)'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void refreshFeed();
            if (entries.length > 0) {
              void scrapeHashes(
                entries.map((e) => e.infohash),
                undefined,
                { pruneDead: true }
              );
            }
          }}
          disabled={isScraping || isLoadingFeed}
          className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isScraping || isLoadingFeed ? 'animate-spin' : ''}`}
          />
          <span>{isScraping || isLoadingFeed ? 'Syncing…' : 'Refresh Swarm'}</span>
        </button>
      </div>

      {hiddenDeadCount > 0 && !isScraping && !isLoadingFeed && (
        <div className="flex items-center gap-2 border-[1.5px] border-dashed border-[var(--ink)]/40 bg-[#faf9f5] px-3 py-2 font-mono text-[10px] text-[var(--ink-muted)]">
          <HardDrive className="h-3.5 w-3.5 shrink-0" />
          <span>
            {hiddenDeadCount} torrent{hiddenDeadCount === 1 ? '' : 's'} hidden — no live seeder.
            Only torrents with at least 1 live seed are shown.{' '}
            <strong className="text-[var(--ink)]">Refresh Swarm</strong> cleans confirmed dead
            network entries from the feed.
          </span>
        </div>
      )}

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
      ) : isScraping && liveEntries.length === 0 ? (
        <div className="ref-card-static px-6 py-12 text-center">
          <RefreshCw className="mx-auto mb-3 h-7 w-7 animate-spin text-[var(--ink-muted)]" />
          <p className="font-display text-xl font-bold">Checking live seeders…</p>
          <p className="mx-auto mt-1 max-w-md font-mono text-xs text-[var(--ink-muted)]">
            Scraping WebSocket trackers — torrents with at least 1 live seed will appear here.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="ref-card-static px-6 py-12 text-center">
          <HardDrive className="mx-auto mb-3 h-7 w-7 text-[var(--ink-muted)]" />
          <p className="font-display text-xl font-bold">No matching torrents</p>
          <p className="mx-auto mt-1 max-w-md font-mono text-xs text-[var(--ink-muted)]">
            {tab === 'low-seed'
              ? 'No live torrents currently report low seed counts from responding WebSocket trackers. Try clicking Refresh Swarm.'
              : liveEntries.length === 0
              ? 'No torrents with at least 1 live seeder right now. Dead or zero-seed torrents are hidden — click Refresh Swarm to clean them up.'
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
  );
}
