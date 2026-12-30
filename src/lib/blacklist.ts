import type {
  BlacklistDocument,
  BlacklistEntry,
  BlacklistSnapshot,
} from '@/types/torrent';
import {
  DEFAULT_BLACKLIST_URL,
  FALLBACK_BLACKLIST_URL,
  STORAGE_KEYS,
} from './constants';

const EMPTY_DOC: BlacklistDocument = {
  version: '0.0.0',
  updatedAt: new Date(0).toISOString(),
  entries: [],
};

function isValidBlacklistDoc(data: unknown): data is BlacklistDocument {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (!Array.isArray(obj.entries)) return false;
  return obj.entries.every(
    (item) =>
      item &&
      typeof item === 'object' &&
      typeof (item as Record<string, unknown>).infohash === 'string'
  );
}

function normalizeDoc(doc: BlacklistDocument): BlacklistDocument {
  return {
    version: typeof doc.version === 'string' ? doc.version : '1.0.0',
    updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : new Date().toISOString(),
    description: typeof doc.description === 'string' ? doc.description : undefined,
    entries: doc.entries.map((e) => ({
      infohash: e.infohash.trim().toLowerCase(),
      reason: e.reason || 'Listed in community blacklist',
      category: e.category || 'unspecified',
      addedAt: e.addedAt || '',
    })),
  };
}

export function getConfiguredBlacklistUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_BLACKLIST_URL;
  return window.localStorage.getItem(STORAGE_KEYS.blacklistUrl) || DEFAULT_BLACKLIST_URL;
}

export function setConfiguredBlacklistUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = url.trim();
  if (!trimmed || trimmed === DEFAULT_BLACKLIST_URL) {
    window.localStorage.removeItem(STORAGE_KEYS.blacklistUrl);
  } else {
    window.localStorage.setItem(STORAGE_KEYS.blacklistUrl, trimmed);
  }
}

export function readCachedBlacklist(): BlacklistSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.blacklistCache);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BlacklistSnapshot;
    if (parsed && isValidBlacklistDoc(parsed.document)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveCachedBlacklist(snapshot: BlacklistSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.blacklistCache, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches community `blacklist.json` from GitHub (or configured custom URL).
 * Falls back honestly to the bundled `/blacklist.json` or last cached snapshot when unreachable.
 */
export async function fetchBlacklist(opts?: {
  forceRefresh?: boolean;
  url?: string;
}): Promise<BlacklistSnapshot> {
  const targetUrl = opts?.url?.trim() || getConfiguredBlacklistUrl();
  const isCustom = targetUrl !== DEFAULT_BLACKLIST_URL;

  try {
    const raw = await fetchJsonWithTimeout(targetUrl);
    if (!isValidBlacklistDoc(raw)) {
      throw new Error('Invalid blacklist.json schema');
    }
    const snapshot: BlacklistSnapshot = {
      document: normalizeDoc(raw),
      sourceUrl: targetUrl,
      mode: isCustom ? 'custom' : 'github',
      fetchedAt: new Date().toISOString(),
    };
    saveCachedBlacklist(snapshot);
    return snapshot;
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Network error';

    // Try bundled static fallback next so offline/pre-push repos still enforce test fixtures
    try {
      const localRaw = await fetchJsonWithTimeout(FALLBACK_BLACKLIST_URL, 3500);
      if (isValidBlacklistDoc(localRaw)) {
        const snapshot: BlacklistSnapshot = {
          document: normalizeDoc(localRaw),
          sourceUrl: FALLBACK_BLACKLIST_URL,
          mode: 'fallback',
          fetchedAt: new Date().toISOString(),
          error: `Remote source (${targetUrl}) unavailable: ${errorMsg}. Using bundled blacklist.json fallback.`,
        };
        return snapshot;
      }
    } catch {
      // Fall through to cache
    }

    const cached = readCachedBlacklist();
    if (cached) {
      return {
        ...cached,
        mode: 'cache',
        error: `Remote source unavailable: ${errorMsg}. Using cached copy from ${cached.fetchedAt}.`,
      };
    }

    return {
      document: EMPTY_DOC,
      sourceUrl: targetUrl,
      mode: 'error',
      fetchedAt: new Date().toISOString(),
      error: `Could not fetch blacklist.json: ${errorMsg}`,
    };
  }
}

export function checkInfohashBlacklist(
  infohash: string,
  snapshot: BlacklistSnapshot | null
): BlacklistEntry | null {
  if (!snapshot) return null;
  const target = infohash.trim().toLowerCase();
  return snapshot.document.entries.find((e) => e.infohash === target) || null;
}
