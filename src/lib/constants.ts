export const DEFAULT_BLACKLIST_URL =
  'https://raw.githubusercontent.com/forzayt/FTorrent/main/blacklist.json';

export const FALLBACK_BLACKLIST_URL = '/blacklist.json';

export const DEFAULT_REPO_URL = 'https://github.com/forzayt/FTorrent';

/**
 * Public WebTorrent-compatible WebSocket trackers (WebRTC signaling).
 * Standard UDP/TCP trackers cannot be dialed directly from browsers.
 */
export const DEFAULT_WSS_TRACKERS = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
  'wss://tracker.webtorrent.dev',
];

/** Torrents with seeders <= this number (when known) trigger low-seed indicators. */
export const LOW_SEED_THRESHOLD = 2;

/** Flip to `true` to re-enable the blacklist.json inspector, nav pill, and top-bar link. */
export const SHOW_BLACKLIST_INSPECTOR = false;

/**
 * Suggested folder name / default label for the local torrent storage location.
 * Browsers cannot open arbitrary filesystem paths directly — the user grants a
 * folder once via File System Access API and FTorrent stores only the handle.
 */
export const DEFAULT_SAVE_LOCATION_NAME = 'FTorrent';

/**
 * Feature flag: gate the User Console behind picking (and granting permission
 * for) a local save/seed folder. Set to `false` to allow using the console
 * without selecting a location.
 */
export const REQUIRE_SAVE_LOCATION = true;

export const STORAGE_KEYS = {
  blacklistUrl: 'ftorrent:blacklist-url',
  blacklistCache: 'ftorrent:blacklist-cache',
  customTrackers: 'ftorrent:custom-trackers',
  lowSeedThreshold: 'ftorrent:low-seed-threshold',
  deletedFeedHashes: 'ftorrent:deleted-feed-hashes',
} as const;

export const CATEGORY_LABELS: Record<string, string> = {
  video: 'Video',
  audio: 'Audio',
  archive: 'Archive',
  software: 'Software',
  documents: 'Docs',
  dataset: 'Dataset',
  other: 'Other',
};

export const BITFIELD_BUCKETS = 48;
