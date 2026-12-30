import type { SwarmStats, TrackerScrapeResult } from '@/types/torrent';
import { DEFAULT_WSS_TRACKERS } from './constants';

/**
 * Converts a 40-char SHA-1 hex infohash into the 20-byte binary string
 * expected by WebSocket BitTorrent trackers (`bittorrent-tracker` protocol).
 */
function hexToBinaryString(hex: string): string | null {
  const clean = hex.trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(clean)) return null;
  let out = '';
  for (let i = 0; i < clean.length; i += 2) {
    out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  }
  return out;
}

function scrapeSingleTracker(
  trackerUrl: string,
  infohashesHex: string[],
  timeoutMs = 5500
): Promise<{
  tracker: string;
  status: 'ok' | 'timeout' | 'error';
  data: Record<string, { complete?: number; incomplete?: number; downloaded?: number }>;
  error?: string;
}> {
  return new Promise((resolve) => {
    const hashMap = new Map<string, string>();
    const binaryList: string[] = [];
    for (const hex of infohashesHex) {
      const bin = hexToBinaryString(hex);
      if (bin) {
        hashMap.set(bin, hex.toLowerCase());
        binaryList.push(bin);
      }
    }

    if (binaryList.length === 0) {
      resolve({ tracker: trackerUrl, status: 'error', data: {}, error: 'No valid SHA-1 infohashes' });
      return;
    }

    let settled = false;
    let ws: WebSocket | null = null;

    const finish = (result: {
      tracker: string;
      status: 'ok' | 'timeout' | 'error';
      data: Record<string, { complete?: number; incomplete?: number; downloaded?: number }>;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({ tracker: trackerUrl, status: 'timeout', data: {}, error: 'Timed out' });
    }, timeoutMs);

    try {
      ws = new WebSocket(trackerUrl);
    } catch (err) {
      finish({
        tracker: trackerUrl,
        status: 'error',
        data: {},
        error: err instanceof Error ? err.message : 'WebSocket creation failed',
      });
      return;
    }

    ws.addEventListener('open', () => {
      try {
        ws?.send(
          JSON.stringify({
            action: 'scrape',
            info_hash: binaryList.length === 1 ? binaryList[0] : binaryList,
          })
        );
      } catch (err) {
        finish({
          tracker: trackerUrl,
          status: 'error',
          data: {},
          error: err instanceof Error ? err.message : 'Send failed',
        });
      }
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          action?: string;
          files?: Record<string, { complete?: number; incomplete?: number; downloaded?: number }>;
          'failure reason'?: string;
        };

        if (msg['failure reason']) {
          finish({
            tracker: trackerUrl,
            status: 'error',
            data: {},
            error: msg['failure reason'],
          });
          return;
        }

        if (msg.action !== 'scrape' || !msg.files || typeof msg.files !== 'object') {
          return;
        }

        const mapped: Record<string, { complete?: number; incomplete?: number; downloaded?: number }> = {};
        for (const [binKey, stats] of Object.entries(msg.files)) {
          const hex = hashMap.get(binKey);
          if (hex && stats && typeof stats === 'object') {
            mapped[hex] = {
              complete: typeof stats.complete === 'number' ? stats.complete : undefined,
              incomplete: typeof stats.incomplete === 'number' ? stats.incomplete : undefined,
              downloaded: typeof stats.downloaded === 'number' ? stats.downloaded : undefined,
            };
          }
        }

        finish({ tracker: trackerUrl, status: 'ok', data: mapped });
      } catch (err) {
        finish({
          tracker: trackerUrl,
          status: 'error',
          data: {},
          error: err instanceof Error ? err.message : 'Malformed scrape response',
        });
      }
    });

    ws.addEventListener('error', () => {
      finish({ tracker: trackerUrl, status: 'error', data: {}, error: 'Connection failed' });
    });

    ws.addEventListener('close', () => {
      if (!settled) {
        finish({ tracker: trackerUrl, status: 'error', data: {}, error: 'Closed before response' });
      }
    });
  });
}

/**
 * Scrapes real peer counts from WebRTC WebSocket trackers directly from the browser.
 * Never invents counts when trackers are offline or reject scrape.
 */
export async function scrapeSwarmStats(
  infohashes: string[],
  trackers: string[] = DEFAULT_WSS_TRACKERS
): Promise<Record<string, SwarmStats>> {
  const uniqueHashes = Array.from(new Set(infohashes.map((h) => h.trim().toLowerCase())));
  const wssTrackers = Array.from(
    new Set(trackers.filter((t) => t.startsWith('wss://') || t.startsWith('ws://')))
  );

  const results = await Promise.all(
    wssTrackers.map((tr) => scrapeSingleTracker(tr, uniqueHashes))
  );

  const out: Record<string, SwarmStats> = {};
  const checkedAt = new Date().toISOString();

  for (const ih of uniqueHashes) {
    const perTracker: TrackerScrapeResult[] = [];
    let bestSeeders: number | null = null;
    let bestLeechers: number | null = null;
    let bestDownloaded: number | null = null;
    let anyOk = false;

    for (const r of results) {
      if (r.status === 'ok' && r.data[ih]) {
        anyOk = true;
        const entry = r.data[ih];
        const s = typeof entry.complete === 'number' ? entry.complete : 0;
        const l = typeof entry.incomplete === 'number' ? entry.incomplete : 0;
        const d = typeof entry.downloaded === 'number' ? entry.downloaded : 0;
        bestSeeders = bestSeeders === null ? s : Math.max(bestSeeders, s);
        bestLeechers = bestLeechers === null ? l : Math.max(bestLeechers, l);
        bestDownloaded = bestDownloaded === null ? d : Math.max(bestDownloaded, d);
        perTracker.push({
          tracker: r.tracker,
          status: 'ok',
          seeders: s,
          leechers: l,
          downloaded: d,
        });
      } else {
        perTracker.push({
          tracker: r.tracker,
          status: r.status === 'ok' ? 'error' : r.status,
          error: r.status === 'ok' ? 'Infohash absent in response' : r.error,
        });
      }
    }

    out[ih] = {
      infohash: ih,
      status: anyOk ? 'ok' : 'unreachable',
      seeders: bestSeeders,
      leechers: bestLeechers,
      downloaded: bestDownloaded,
      checkedAt,
      trackers: perTracker,
    };
  }

  return out;
}
