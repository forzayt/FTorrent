'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveTransferSnapshot,
  BlacklistEntry,
  BlacklistSnapshot,
  SavedHandleRecord,
  SavedSaveLocation,
  SwarmStats,
  TorrentEntry,
} from '@/types/torrent';
import {
  DEFAULT_WSS_TRACKERS,
  LOW_SEED_THRESHOLD,
  STORAGE_KEYS,
} from '@/lib/constants';
import {
  checkInfohashBlacklist,
  fetchBlacklist,
  getConfiguredBlacklistUrl,
  readCachedBlacklist,
  setConfiguredBlacklistUrl,
} from '@/lib/blacklist';
import { fetchExternalTorrents } from '@/lib/external-feed';
import {
  isFsAccessSupported,
  isWebRTCSupported,
  verifyHandlePermission,
  queryHandlePermission,
  readDirectoryFiles,
  pickSaveLocationDirectory,
  saveBlobToDirectory,
  triggerBrowserDownload,
} from '@/lib/fs-access';
import {
  deleteLocalHandles,
  deleteLocalPublicEntry,
  deleteNetworkEntry,
  deletePrivateHistoryEntry,
  deleteSavedSaveLocation,
  getAllLocalHandles,
  getLocalPublicEntries,
  getNetworkEntries,
  getPrivateHistoryEntries,
  getSavedSaveLocation,
  saveLocalHandles,
  saveNetworkEntries,
  savePrivateHistoryEntry,
  savePublicEntry,
  saveSavedSaveLocation,
} from '@/lib/storage';
import {
  createGossipClient,
  type GossipClient,
} from '@/lib/network-gossip';
import { scrapeSwarmStats } from '@/lib/tracker-scrape';
import {
  getLiveTorrentInstance,
  pauseOrResumeTransfer,
  removeTransfer,
  seedLocalFiles,
  startDownloadOrContribute,
  subscribeTransfers,
} from '@/lib/webtorrent-client';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warn' | 'error';
}

function mergeEntriesByHash(
  current: TorrentEntry[],
  incoming: TorrentEntry[]
): TorrentEntry[] {
  const map = new Map<string, TorrentEntry>();
  for (const item of current) map.set(item.infohash.toLowerCase(), item);
  for (const item of incoming) map.set(item.infohash.toLowerCase(), item);
  return Array.from(map.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

function readDeletedFeedHashes(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.deletedFeedHashes);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .filter((item): item is string => typeof item === 'string' && item.length > 0)
        .map((item) => item.toLowerCase())
        .slice(-200)
    );
  } catch {
    return new Set();
  }
}

function persistDeletedFeedHashes(hashes: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEYS.deletedFeedHashes,
      JSON.stringify(Array.from(hashes).slice(-200))
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface AppContextValue {
  // Network feed
  entries: TorrentEntry[];
  networkPeers: number;
  privateHistory: TorrentEntry[];
  localHandles: SavedHandleRecord[];
  isLoadingFeed: boolean;
  refreshFeed: () => Promise<void>;
  publishPublicEntry: (entry: TorrentEntry) => Promise<{ ok: true } | { ok: false; blockedBy: BlacklistEntry }>;
  recordPrivateEntry: (entry: TorrentEntry) => Promise<void>;

  // Local save/seed location (File System Access directory handle)
  saveLocation: SavedSaveLocation | null;
  saveLocationGranted: boolean;
  saveLocationLoading: boolean;
  chooseSaveLocation: () => Promise<boolean>;
  regrantSaveLocation: () => Promise<boolean>;
  clearSaveLocation: () => Promise<void>;
  saveLocationPrompt: { action: 'contribute'; entryName?: string } | null;
  dismissSaveLocationPrompt: () => void;
  removeLocalEntry: (infohash: string) => Promise<void>;
  removePrivateEntry: (infohash: string) => Promise<void>;
  removeLocalArtifacts: (infohash: string) => Promise<void>;
  persistHandleRecord: (record: SavedHandleRecord) => Promise<void>;
  forgetHandleRecord: (infohash: string) => Promise<void>;
  resumeSeedingFromHandle: (record: SavedHandleRecord) => Promise<boolean>;

  // Blacklist
  blacklist: BlacklistSnapshot | null;
  blacklistLoading: boolean;
  blacklistUrl: string;
  refreshBlacklist: (overrideUrl?: string) => Promise<BlacklistSnapshot>;
  updateBlacklistUrl: (url: string) => Promise<BlacklistSnapshot>;
  checkBlacklist: (infohash: string) => BlacklistEntry | null;

  // Swarm stats (live tracker scrape)
  swarmMap: Record<string, SwarmStats>;
  isScraping: boolean;
  scrapeHashes: (
    hashes: string[],
    trackers?: string[],
    options?: { pruneDead?: boolean }
  ) => Promise<void>;

  // Active WebTorrent transfers
  transfers: ActiveTransferSnapshot[];
  startDownload: (entry: { magnetURI: string; infohash: string; name?: string; trackers?: string[] }) => Promise<void>;
  contributeSeeds: (entry: { magnetURI: string; infohash: string; name?: string; trackers?: string[] }) => Promise<void>;
  togglePauseTransfer: (infohash: string) => void;
  stopTransfer: (infohash: string) => Promise<void>;

  // Capabilities
  caps: {
    fsAccess: boolean;
    webrtc: boolean;
    ready: boolean;
  };
  lowSeedThreshold: number;

  // Toasts
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [networkEntries, setNetworkEntries] = useState<TorrentEntry[]>([]);
  const [networkPeers, setNetworkPeers] = useState(0);
  const [localEntries, setLocalEntries] = useState<TorrentEntry[]>([]);
  const [privateHistory, setPrivateHistory] = useState<TorrentEntry[]>([]);
  const [localHandles, setLocalHandles] = useState<SavedHandleRecord[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState(true);

  const [saveLocation, setSaveLocation] = useState<SavedSaveLocation | null>(null);
  const [saveLocationGranted, setSaveLocationGranted] = useState(false);
  const [saveLocationLoading, setSaveLocationLoading] = useState(true);
  const [saveLocationPrompt, setSaveLocationPrompt] = useState<{
    action: 'contribute';
    entryName?: string;
  } | null>(null);

  const [blacklist, setBlacklist] = useState<BlacklistSnapshot | null>(null);
  const [blacklistLoading, setBlacklistLoading] = useState(true);
  const [blacklistUrl, setBlacklistUrl] = useState('');

  const [swarmMap, setSwarmMap] = useState<Record<string, SwarmStats>>({});
  const [isScraping, setIsScraping] = useState(false);

  const [transfers, setTransfers] = useState<ActiveTransferSnapshot[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [caps, setCaps] = useState({ fsAccess: false, webrtc: true, ready: false });

  const scrapedOnceRef = useRef(false);
  const blacklistRef = useRef<BlacklistSnapshot | null>(null);
  const gossipRef = useRef<GossipClient | null>(null);
  const autoSavingRef = useRef<Set<string>>(new Set());
  const autoSavedRef = useRef<Set<string>>(new Set());
  const autoSaveFailedRef = useRef<Set<string>>(new Set());
  const autoSaveWarnedRef = useRef<Set<string>>(new Set());
  const browserDownloadedRef = useRef<Set<string>>(new Set());
  const seedingHashesRef = useRef<Set<string>>(new Set());
  const networkHashesRef = useRef<Set<string>>(new Set());
  const deletedFeedHashesRef = useRef<Set<string> | null>(null);

  const getDeletedFeedHashes = useCallback((): Set<string> => {
    if (!deletedFeedHashesRef.current) {
      deletedFeedHashesRef.current = readDeletedFeedHashes();
    }
    return deletedFeedHashesRef.current;
  }, []);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshBlacklist = useCallback(async (overrideUrl?: string) => {
    setBlacklistLoading(true);
    const snap = await fetchBlacklist({ forceRefresh: true, url: overrideUrl });
    setBlacklist(snap);
    setBlacklistLoading(false);
    return snap;
  }, []);

  const updateBlacklistUrl = useCallback(
    async (url: string) => {
      setConfiguredBlacklistUrl(url);
      setBlacklistUrl(getConfiguredBlacklistUrl());
      const snap = await refreshBlacklist(url);
      pushToast(
        snap.mode === 'error'
          ? 'Could not reach custom blacklist URL'
          : `Blacklist updated (${snap.document.entries.length} entries)`,
        snap.mode === 'error' ? 'warn' : 'success'
      );
      return snap;
    },
    [pushToast, refreshBlacklist]
  );

  const scrapeHashes = useCallback(
    async (
      hashes: string[],
      trackers?: string[],
      options?: { pruneDead?: boolean }
    ) => {
      const clean = Array.from(new Set(hashes.map((h) => h.trim().toLowerCase()).filter(Boolean)));
      if (clean.length === 0) return;

      setIsScraping(true);
      setSwarmMap((prev) => {
        const next = { ...prev };
        for (const h of clean) {
          next[h] = prev[h]
            ? { ...prev[h], status: 'scraping' }
            : {
                infohash: h,
                status: 'scraping',
                seeders: null,
                leechers: null,
                downloaded: null,
                trackers: [],
              };
        }
        return next;
      });

      try {
        const scraped = await scrapeSwarmStats(
          clean,
          trackers && trackers.length > 0 ? trackers : DEFAULT_WSS_TRACKERS
        );
        setSwarmMap((prev) => ({ ...prev, ...scraped }));

        if (options?.pruneDead) {
          const activeSeeding = seedingHashesRef.current;
          const knownNetwork = networkHashesRef.current;
          const deadHashes = Object.values(scraped)
            .filter(
              (s) =>
                s.status === 'ok' &&
                s.seeders !== null &&
                s.seeders < 1 &&
                knownNetwork.has(s.infohash.toLowerCase()) &&
                !activeSeeding.has(s.infohash.toLowerCase())
            )
            .map((s) => s.infohash.toLowerCase());

          if (deadHashes.length > 0) {
            const deadSet = new Set(deadHashes);
            setNetworkEntries((prev) =>
              prev.filter((entry) => !deadSet.has(entry.infohash.toLowerCase()))
            );
            await Promise.all(deadHashes.map((h) => deleteNetworkEntry(h)));
            pushToast(
              `Removed ${deadHashes.length} dead torrent${
                deadHashes.length === 1 ? '' : 's'
              } with no live seeds`,
              'info'
            );
          }
        }
      } finally {
        setIsScraping(false);
      }
    },
    [pushToast]
  );

  const refreshExternalFeed = useCallback(async () => {
    const fetched = await fetchExternalTorrents();
    if (fetched.length === 0) return;
    const deleted = getDeletedFeedHashes();
    const fresh = fetched.filter(
      (entry) =>
        !deleted.has(entry.infohash.toLowerCase()) &&
        !checkInfohashBlacklist(entry.infohash, blacklistRef.current)
    );
    if (fresh.length === 0) return;
    setNetworkEntries((prev) => mergeEntriesByHash(prev, fresh));
    void saveNetworkEntries(fresh);
    void scrapeHashes(fresh.map((e) => e.infohash));
  }, [getDeletedFeedHashes, scrapeHashes]);

  const refreshFeed = useCallback(async () => {
    setIsLoadingFeed(true);
    try {
      const [localsRaw, privsRaw, handlesRaw, cachedNetworkRaw, external] = await Promise.all([
        getLocalPublicEntries(),
        getPrivateHistoryEntries(),
        getAllLocalHandles(),
        getNetworkEntries(),
        fetchExternalTorrents(),
      ]);
      const deleted = getDeletedFeedHashes();
      const isDeleted = (infohash: string) =>
        deleted.has(infohash.toLowerCase());
      const locals = localsRaw.filter((e) => !isDeleted(e.infohash));
      const privs = privsRaw.filter((e) => !isDeleted(e.infohash));
      const handles = handlesRaw.filter((h) => !isDeleted(h.infohash));
      const cachedNetwork = cachedNetworkRaw.filter((e) => !isDeleted(e.infohash));
      const externalFresh = external.filter(
        (entry) =>
          !isDeleted(entry.infohash) &&
          !checkInfohashBlacklist(entry.infohash, blacklistRef.current)
      );
      const combinedNetwork = mergeEntriesByHash(cachedNetwork, externalFresh);
      setLocalEntries(locals);
      setPrivateHistory(privs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
      setLocalHandles(handles.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
      if (combinedNetwork.length > 0) {
        setNetworkEntries((prev) => mergeEntriesByHash(prev, combinedNetwork));
      }
      if (externalFresh.length > 0) {
        void saveNetworkEntries(externalFresh);
      }
      // Ask connected peers for their latest feed snapshot immediately.
      gossipRef.current?.requestSync();

      const allHashes = Array.from(
        new Set([
          ...combinedNetwork.map((e) => e.infohash),
          ...locals.map((e) => e.infohash),
        ])
      );
      if (allHashes.length > 0) {
        void scrapeHashes(allHashes);
      }
    } finally {
      setIsLoadingFeed(false);
    }
  }, [getDeletedFeedHashes, scrapeHashes]);

  // Periodically refresh the auto-fetched WebTorrent-compatible feed.
  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshExternalFeed();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refreshExternalFeed]);

  useEffect(() => {
    setCaps({
      fsAccess: isFsAccessSupported(),
      webrtc: isWebRTCSupported(),
      ready: true,
    });
    setBlacklistUrl(getConfiguredBlacklistUrl());

    const cached = readCachedBlacklist();
    if (cached) {
      blacklistRef.current = cached;
      setBlacklist(cached);
    }

    const unsub = subscribeTransfers(setTransfers);
    void refreshBlacklist();

    if (!scrapedOnceRef.current) {
      scrapedOnceRef.current = true;
      void refreshFeed();
    }

    return () => {
      unsub();
    };
  }, [refreshBlacklist, refreshFeed]);

  useEffect(() => {
    blacklistRef.current = blacklist;
  }, [blacklist]);

  useEffect(() => {
    seedingHashesRef.current = new Set(
      transfers
        .filter((t) => t.state === 'seeding')
        .map((t) => t.infohash.toLowerCase())
    );
  }, [transfers]);

  useEffect(() => {
    networkHashesRef.current = new Set(
      networkEntries.map((entry) => entry.infohash.toLowerCase())
    );
  }, [networkEntries]);

  // Restore the persisted local save/seed folder handle and check permission.
  useEffect(() => {
    let cancelled = false;
    const loadSaveLocation = async () => {
      try {
        const saved = await getSavedSaveLocation();
        if (cancelled) return;
        if (saved) {
          setSaveLocation(saved);
          const granted = await queryHandlePermission(saved.directoryHandle, 'readwrite');
          if (!cancelled) setSaveLocationGranted(granted);
        }
      } finally {
        if (!cancelled) setSaveLocationLoading(false);
      }
    };
    void loadSaveLocation();
    return () => {
      cancelled = true;
    };
  }, []);

  const chooseSaveLocation = useCallback(async () => {
    if (!caps.fsAccess) {
      pushToast(
        'File System Access API is required to choose a local folder. Use desktop Chrome or Edge.',
        'error'
      );
      return false;
    }
    try {
      const dirHandle = await pickSaveLocationDirectory();
      if (!dirHandle) return false;
      const granted = await verifyHandlePermission(dirHandle, 'readwrite');
      if (!granted) {
        pushToast('Write permission is required for the local save folder', 'warn');
        return false;
      }
      const record: SavedSaveLocation = {
        name: dirHandle.name,
        directoryHandle: dirHandle,
        grantedAt: new Date().toISOString(),
      };
      await saveSavedSaveLocation(record);
      setSaveLocation(record);
      setSaveLocationGranted(true);
      pushToast(`Local torrent folder set to "${dirHandle.name}"`, 'success');
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      pushToast(
        err instanceof Error ? err.message : 'Could not set local save folder',
        'error'
      );
      return false;
    }
  }, [caps.fsAccess, pushToast]);

  const regrantSaveLocation = useCallback(async () => {
    const record = saveLocation;
    if (!record) return chooseSaveLocation();
    try {
      const granted = await verifyHandlePermission(record.directoryHandle, 'readwrite');
      setSaveLocationGranted(granted);
      if (!granted) {
        pushToast(`Permission denied for "${record.name}"`, 'warn');
        return false;
      }
      const updated: SavedSaveLocation = {
        ...record,
        grantedAt: new Date().toISOString(),
      };
      await saveSavedSaveLocation(updated);
      setSaveLocation(updated);
      pushToast(`Access to "${record.name}" restored`, 'success');
      return true;
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Could not re-grant folder permission',
        'error'
      );
      return false;
    }
  }, [chooseSaveLocation, pushToast, saveLocation]);

  const clearSaveLocation = useCallback(async () => {
    await deleteSavedSaveLocation();
    setSaveLocation(null);
    setSaveLocationGranted(false);
    pushToast('Cleared local save folder reference', 'info');
  }, [pushToast]);

  const dismissSaveLocationPrompt = useCallback(() => {
    setSaveLocationPrompt(null);
  }, []);

  // Normal browser downloads for completed download transfers.
  // Downloads are download-only: once handed to the browser, the torrent is
  // removed from the engine so it never keeps seeding/uploading.
  useEffect(() => {
    for (const t of transfers) {
      if (!t.done || t.intent !== 'download') continue;
      const ih = t.infohash.toLowerCase();
      const key = `${ih}:${t.startedAt}`;
      if (!ih || browserDownloadedRef.current.has(key)) continue;

      const live = getLiveTorrentInstance(ih);
      if (!live || live.files.length === 0) continue;

      browserDownloadedRef.current.add(key);
      void (async () => {
        try {
          for (const f of live.files) {
            const blob = await f.blob();
            triggerBrowserDownload(blob, f.name);
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
          pushToast(`Download complete — browser saving "${t.name}" (seeding stopped)`, 'success');
          await removeTransfer(ih);
        } catch (err) {
          browserDownloadedRef.current.delete(key);
          pushToast(
            `Download failed for "${t.name}": ${
              err instanceof Error ? err.message : String(err)
            }`,
            'error'
          );
        }
      })();
    }
  }, [transfers, pushToast]);

  // Save completed contributed pieces to <save-folder>/<infohash>/ while permission is granted.
  useEffect(() => {
    for (const t of transfers) {
      if (!t.done || t.intent !== 'contribute') continue;
      const ih = t.infohash.toLowerCase();
      if (!ih) continue;
      if (
        autoSavedRef.current.has(ih) ||
        autoSavingRef.current.has(ih) ||
        autoSaveFailedRef.current.has(ih)
      ) {
        continue;
      }

      if (!saveLocation || !saveLocationGranted) {
        if (!autoSaveWarnedRef.current.has(ih)) {
          autoSaveWarnedRef.current.add(ih);
          pushToast(
            `"${t.name}" completed in memory — grant a save folder to auto-save it before closing`,
            'warn'
          );
        }
        continue;
      }

      autoSavingRef.current.add(ih);
      const dirHandle = saveLocation.directoryHandle;
      const rootName = saveLocation.name;

      void (async () => {
        try {
          const granted = await queryHandlePermission(dirHandle, 'readwrite');
          if (!granted) {
            setSaveLocationGranted(false);
            if (!autoSaveWarnedRef.current.has(ih)) {
              autoSaveWarnedRef.current.add(ih);
              pushToast(
                `Permission needed for "${rootName}" — "${t.name}" is still only in memory`,
                'warn'
              );
            }
            return;
          }

          const live = getLiveTorrentInstance(ih);
          if (!live || live.files.length === 0) return;

          const hashDir = await dirHandle.getDirectoryHandle(ih, { create: true });
          for (const f of live.files) {
            const blob = await f.blob();
            await saveBlobToDirectory(hashDir, f.path || f.name, blob);
          }

          autoSavedRef.current.add(ih);
          pushToast(
            `Auto-saved "${t.name}" to ${rootName}/${ih}`,
            'success'
          );
        } catch (err) {
          autoSaveFailedRef.current.add(ih);
          pushToast(
            `Auto-save failed for "${t.name}": ${
              err instanceof Error ? err.message : String(err)
            }`,
            'error'
          );
        } finally {
          autoSavingRef.current.delete(ih);
        }
      })();
    }
  }, [transfers, saveLocation, saveLocationGranted, pushToast]);

  // Join the live WebRTC gossip mesh for the community feed.
  useEffect(() => {
    let cancelled = false;
    let client: GossipClient | null = null;

    const boot = async () => {
      const [cachedRaw, localPublicRaw] = await Promise.all([
        getNetworkEntries(),
        getLocalPublicEntries(),
      ]);
      if (cancelled) return;

      const deleted = getDeletedFeedHashes();
      const isDeleted = (infohash: string) => deleted.has(infohash.toLowerCase());
      const cached = cachedRaw.filter((e) => !isDeleted(e.infohash));
      const localPublic = localPublicRaw.filter((e) => !isDeleted(e.infohash));

      const staleNetwork = cachedRaw.filter((e) => isDeleted(e.infohash));
      if (staleNetwork.length > 0) {
        void Promise.all(staleNetwork.map((e) => deleteNetworkEntry(e.infohash)));
      }
      const staleLocal = localPublicRaw.filter((e) => isDeleted(e.infohash));
      if (staleLocal.length > 0) {
        void Promise.all(
          staleLocal.flatMap((e) => [
            deleteLocalPublicEntry(e.infohash),
            deletePrivateHistoryEntry(e.infohash),
            deleteLocalHandles(e.infohash),
          ])
        );
      }

      if (cached.length > 0) {
        setNetworkEntries((prev) => mergeEntriesByHash(prev, cached));
      }

      client = createGossipClient({
        // Include our own public entries so they are re-announced to peers after a reload.
        initialEntries: mergeEntriesByHash(cached, localPublic),
        acceptEntry: (entry) =>
          !checkInfohashBlacklist(entry.infohash, blacklistRef.current) &&
          !getDeletedFeedHashes().has(entry.infohash.toLowerCase()),
        onEntries: (freshRaw) => {
          if (cancelled || freshRaw.length === 0) return;
          const deletedNow = getDeletedFeedHashes();
          const fresh = freshRaw.filter(
            (entry) => !deletedNow.has(entry.infohash.toLowerCase())
          );
          if (fresh.length === 0) return;
          setNetworkEntries((prev) => mergeEntriesByHash(prev, fresh));
          void saveNetworkEntries(fresh);
          void scrapeHashes(fresh.map((e) => e.infohash));
          const first = fresh[0];
          if (first) {
            pushToast(
              fresh.length > 1
                ? `${fresh.length} new torrents synced from FTorrent peers`
                : `New torrent from network: ${first.name}`,
              'info'
            );
          }
        },
        onStatus: (status) => {
          if (!cancelled) setNetworkPeers(status.peers);
        },
      });
      gossipRef.current = client;
      client.start();
    };

    void boot();

    return () => {
      cancelled = true;
      gossipRef.current = null;
      client?.stop();
    };
  }, [getDeletedFeedHashes, pushToast, scrapeHashes]);

  // Merge network gossip entries + local public entries (deduplicated, local overrides, newest first)
  const entries = useMemo(() => {
    const handleSet = new Set(localHandles.map((h) => h.infohash.toLowerCase()));
    const map = new Map<string, TorrentEntry>();
    for (const item of networkEntries) {
      const ih = item.infohash.toLowerCase();
      map.set(ih, {
        ...item,
        infohash: ih,
        source: 'network',
        hasLocalHandles: handleSet.has(ih),
      });
    }
    for (const item of localEntries) {
      const ih = item.infohash.toLowerCase();
      map.set(ih, { ...item, infohash: ih, hasLocalHandles: handleSet.has(ih) });
    }
    const deleted = getDeletedFeedHashes();
    return Array.from(map.values())
      .filter(
        (item) =>
          item.visibility === 'public' &&
          !deleted.has(item.infohash.toLowerCase())
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [networkEntries, localEntries, localHandles, getDeletedFeedHashes]);

  const checkBlacklist = useCallback(
    (infohash: string) => checkInfohashBlacklist(infohash, blacklist),
    [blacklist]
  );

  const publishPublicEntry = useCallback(
    async (entry: TorrentEntry) => {
      const latestBlacklist = blacklist || (await refreshBlacklist());
      const hit = checkInfohashBlacklist(entry.infohash, latestBlacklist);
      if (hit) {
        pushToast(`Blocked from public feed: ${hit.category}`, 'error');
        return { ok: false as const, blockedBy: hit };
      }
      const restoredDeleted = getDeletedFeedHashes();
      if (restoredDeleted.delete(entry.infohash.toLowerCase())) {
        persistDeletedFeedHashes(restoredDeleted);
      }
      await savePublicEntry(entry);
      const locals = await getLocalPublicEntries();
      setLocalEntries(locals);
      gossipRef.current?.publish(entry);
      const peers = gossipRef.current?.getPeerCount() ?? 0;
      pushToast(
        peers > 0
          ? `Announced "${entry.name}" to ${peers} FTorrent peer${peers === 1 ? '' : 's'}`
          : `Published "${entry.name}" — waiting for FTorrent peers to sync`,
        'success'
      );
      return { ok: true as const };
    },
    [blacklist, getDeletedFeedHashes, pushToast, refreshBlacklist]
  );

  const recordPrivateEntry = useCallback(
    async (entry: TorrentEntry) => {
      const restoredDeleted = getDeletedFeedHashes();
      if (restoredDeleted.delete(entry.infohash.toLowerCase())) {
        persistDeletedFeedHashes(restoredDeleted);
      }
      await savePrivateHistoryEntry(entry);
      const privs = await getPrivateHistoryEntries();
      setPrivateHistory(privs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
    },
    [getDeletedFeedHashes]
  );

  const removeLocalEntry = useCallback(
    async (infohash: string) => {
      await deleteLocalPublicEntry(infohash);
      await deleteNetworkEntry(infohash);
      const locals = await getLocalPublicEntries();
      setLocalEntries(locals);
      setNetworkEntries((prev) =>
        prev.filter((e) => e.infohash.toLowerCase() !== infohash.toLowerCase())
      );
      pushToast('Removed local entry from feed', 'info');
    },
    [pushToast]
  );

  const removePrivateEntry = useCallback(
    async (infohash: string) => {
      await deletePrivateHistoryEntry(infohash);
      const privs = await getPrivateHistoryEntries();
      setPrivateHistory(privs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
      pushToast('Removed private share record', 'info');
    },
    [pushToast]
  );

  const removeLocalArtifacts = useCallback(
    async (infohash: string) => {
      const ih = infohash.trim().toLowerCase();
      if (!ih) return;

      const deleted = getDeletedFeedHashes();
      deleted.add(ih);
      persistDeletedFeedHashes(deleted);

      if (getLiveTorrentInstance(ih)) {
        try {
          await removeTransfer(ih);
        } catch {
          // ignore transfer cleanup errors
        }
      }

      await Promise.all([
        deleteLocalPublicEntry(ih),
        deletePrivateHistoryEntry(ih),
        deleteLocalHandles(ih),
        deleteNetworkEntry(ih),
      ]);
      gossipRef.current?.remove(ih);
      setNetworkEntries((prev) =>
        prev.filter((entry) => entry.infohash.toLowerCase() !== ih)
      );
      setSwarmMap((prev) => {
        if (!(ih in prev)) return prev;
        const next = { ...prev };
        delete next[ih];
        return next;
      });
      const [locals, privs, handles] = await Promise.all([
        getLocalPublicEntries(),
        getPrivateHistoryEntries(),
        getAllLocalHandles(),
      ]);
      setLocalEntries(locals.filter((e) => e.infohash.toLowerCase() !== ih));
      setPrivateHistory(
        privs
          .filter((e) => e.infohash.toLowerCase() !== ih)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      );
      setLocalHandles(
        handles
          .filter((h) => h.infohash.toLowerCase() !== ih)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      );
    },
    [getDeletedFeedHashes]
  );

  const persistHandleRecord = useCallback(async (record: SavedHandleRecord) => {
    await saveLocalHandles(record);
    const handles = await getAllLocalHandles();
    setLocalHandles(handles.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
  }, []);

  const forgetHandleRecord = useCallback(
    async (infohash: string) => {
      await deleteLocalHandles(infohash);
      const handles = await getAllLocalHandles();
      setLocalHandles(handles.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
      pushToast('Cleared saved local file handle reference', 'info');
    },
    [pushToast]
  );

  const resumeSeedingFromHandle = useCallback(
    async (record: SavedHandleRecord) => {
      try {
        const files: File[] = [];
        if (record.kind === 'directory' && record.directoryHandle) {
          const ok = await verifyHandlePermission(record.directoryHandle, 'read');
          if (!ok) {
            pushToast('Permission denied for local folder', 'warn');
            return false;
          }
          const read = await readDirectoryFiles(record.directoryHandle, record.directoryHandle.name);
          files.push(...read.files);
        } else if (record.fileHandles && record.fileHandles.length > 0) {
          for (const fh of record.fileHandles) {
            const ok = await verifyHandlePermission(fh, 'read');
            if (!ok) {
              pushToast('Permission denied for one or more local files', 'warn');
              return false;
            }
            files.push(await fh.getFile());
          }
        }

        if (files.length === 0) {
          pushToast('No readable files found at the saved handle', 'error');
          return false;
        }

        pushToast(`Re-hashing & seeding "${record.name}" from disk…`, 'info');
        await seedLocalFiles({
          files,
          name: record.name,
          isPrivate: record.visibility === 'private',
        });
        pushToast(`Seeding "${record.name}" directly from original files`, 'success');
        return true;
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Failed to resume seeding from local handle',
          'error'
        );
        return false;
      }
    },
    [pushToast]
  );

  const startDownload = useCallback(
    async (entry: { magnetURI: string; infohash: string; name?: string; trackers?: string[] }) => {
      if (!caps.webrtc) {
        pushToast('WebRTC is unavailable in this browser', 'error');
        return;
      }

      const label = entry.name || entry.infohash.slice(0, 8);
      try {
        pushToast(`Joining WebRTC swarm for ${label}…`, 'info');
        await startDownloadOrContribute({
          magnetURI: entry.magnetURI,
          infohash: entry.infohash,
          trackers: entry.trackers,
          intent: 'download',
        });
        pushToast(
          'Connected to WebTorrent engine — browser download starts when complete',
          'success'
        );
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Download failed to start', 'error');
      }
    },
    [caps.webrtc, pushToast]
  );

  const contributeSeeds = useCallback(
    async (entry: { magnetURI: string; infohash: string; name?: string; trackers?: string[] }) => {
      const hit = checkInfohashBlacklist(entry.infohash, blacklist);
      if (hit) {
        pushToast(`Cannot seed blacklisted torrent (${hit.category})`, 'error');
        return;
      }
      if (!caps.webrtc) {
        pushToast('WebRTC is unavailable in this browser', 'error');
        return;
      }

      const label = entry.name || entry.infohash.slice(0, 8);

      // Safety/consistency gate: never contribute via memory-only mode.
      // A granted local save/seed folder is mandatory before joining the swarm.
      if (!saveLocation || !saveLocationGranted) {
        setSaveLocationPrompt({
          action: 'contribute',
          entryName: entry.name || entry.infohash.slice(0, 8),
        });
        pushToast(
          `Choose and grant a local save/seed folder before contributing seeds`,
          'warn'
        );
        return;
      }

      const stillGranted = await queryHandlePermission(
        saveLocation.directoryHandle,
        'readwrite'
      );
      if (!stillGranted) {
        setSaveLocationGranted(false);
        setSaveLocationPrompt({
          action: 'contribute',
          entryName: entry.name || entry.infohash.slice(0, 8),
        });
        pushToast(
          `Folder access needed for "${saveLocation.name}" before contributing seeds`,
          'warn'
        );
        return;
      }

      try {
        pushToast(`Contributing seeds for ${label} into "${saveLocation.name}"…`, 'info');
        await startDownloadOrContribute({
          magnetURI: entry.magnetURI,
          infohash: entry.infohash,
          trackers: entry.trackers,
          intent: 'contribute',
        });
        pushToast('Swarm joined — missing pieces will auto-seed once fetched', 'success');
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Contribute Seeds failed to start', 'error');
      }
    },
    [blacklist, caps.webrtc, pushToast, saveLocation, saveLocationGranted]
  );

  const togglePauseTransfer = useCallback((infohash: string) => {
    pauseOrResumeTransfer(infohash);
  }, []);

  const stopTransfer = useCallback(
    async (infohash: string) => {
      await removeTransfer(infohash);
      pushToast('Stopped transfer and released in-memory pieces', 'info');
    },
    [pushToast]
  );

  const value: AppContextValue = {
    entries,
    networkPeers,
    privateHistory,
    localHandles,
    isLoadingFeed,
    refreshFeed,
    publishPublicEntry,
    recordPrivateEntry,
    saveLocation,
    saveLocationGranted,
    saveLocationLoading,
    chooseSaveLocation,
    regrantSaveLocation,
    clearSaveLocation,
    saveLocationPrompt,
    dismissSaveLocationPrompt,
    removeLocalEntry,
    removePrivateEntry,
    removeLocalArtifacts,
    persistHandleRecord,
    forgetHandleRecord,
    resumeSeedingFromHandle,
    blacklist,
    blacklistLoading,
    blacklistUrl,
    refreshBlacklist,
    updateBlacklistUrl,
    checkBlacklist,
    swarmMap,
    isScraping,
    scrapeHashes,
    transfers,
    startDownload,
    contributeSeeds,
    togglePauseTransfer,
    stopTransfer,
    caps,
    lowSeedThreshold: LOW_SEED_THRESHOLD,
    toasts,
    pushToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
