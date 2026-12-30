'use client';

import type { TorrentCategory, TorrentEntry, TorrentFileMeta } from '@/types/torrent';
import { DEFAULT_WSS_TRACKERS } from './constants';

/**
 * Zero-backend community feed gossip layer.
 *
 * Every open FTorrent tab joins a well-known WebRTC "room" using the same
 * BitTorrent WebSocket trackers as file swarms (trackers are only used for
 * signaling). Peers exchange TorrentEntry announcements over WebRTC
 * DataChannels and re-broadcast new ones so the feed spreads peer-to-peer
 * without any central catalog or database.
 */

/** Exactly 20 ASCII chars — the tracker info_hash for the feed room. */
const ROOM_INFO_HASH = 'FTorrentFeedRoom0001';
const PROTOCOL_TAG = 'ftorrent-gossip-v1';
const MAX_SNAPSHOT_ENTRIES = 80;
const OFFERS_PER_ANNOUNCE = 3;
const ANNOUNCE_INTERVAL_MS = 15_000;
const FEED_PULL_INTERVAL_MS = 8_000;
const TRACKER_RECONNECT_MS = 15_000;
const ICE_GATHER_TIMEOUT_MS = 3_500;
const PENDING_OFFER_TIMEOUT_MS = 45_000;
const ANSWER_TIMEOUT_MS = 30_000;
const MAX_MESSAGE_CHARS = 512 * 1024;
const MAX_FILES_PER_ENTRY = 500;

const VALID_CATEGORIES = new Set<TorrentCategory>([
  'video',
  'audio',
  'archive',
  'software',
  'documents',
  'dataset',
  'other',
]);

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {
      urls: ['stun:stun.l.google.com:19302', 'stun:global.stun.twilio.com:3478'],
    },
  ],
};

type GossipMessage =
  | { t: typeof PROTOCOL_TAG; k: 'sync'; entries: TorrentEntry[] }
  | { t: typeof PROTOCOL_TAG; k: 'entry'; entry: TorrentEntry }
  | { t: typeof PROTOCOL_TAG; k: 'pull' };

interface TrackerSignalMessage {
  action?: string;
  info_hash?: string;
  peer_id?: string;
  offer?: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
  offer_id?: string;
  interval?: number;
  'failure reason'?: string;
}

interface PeerLink {
  id: string;
  role: 'initiator' | 'answerer';
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  trackerUrl: string;
  offerId: string;
  remotePeerId: string | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

export interface GossipStatus {
  trackersOnline: number;
  peers: number;
}

export interface GossipClientOptions {
  trackers?: string[];
  initialEntries?: TorrentEntry[];
  onEntries: (entries: TorrentEntry[]) => void;
  onStatus?: (status: GossipStatus) => void;
  acceptEntry?: (entry: TorrentEntry) => boolean;
}

export interface GossipClient {
  start: () => void;
  stop: () => void;
  publish: (entry: TorrentEntry) => void;
  remove: (infohash: string) => void;
  requestSync: () => void;
  getPeerCount: () => number;
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < arr.length; i++) out += arr[i].toString(16).padStart(2, '0');
  return out;
}

function makePeerId(): string {
  // 8 + 12 = 20 ASCII chars, tracked as 20 bytes by bittorrent-tracker.
  return `-FT1000-${randomHex(6)}`;
}

function makeOfferId(): string {
  // 20 ASCII hex chars; the tracker only forwards this ID opaquely.
  return randomHex(10);
}

function sanitizeEntry(raw: unknown): TorrentEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.infohash !== 'string' || !/^[0-9a-f]{40}$/i.test(r.infohash)) return null;
  if (typeof r.name !== 'string' || !r.name.trim() || r.name.length > 300) return null;
  if (typeof r.magnetURI !== 'string' || !r.magnetURI.startsWith('magnet:?')) return null;
  if (typeof r.createdAt !== 'string' || Number.isNaN(Date.parse(r.createdAt))) return null;
  if (r.visibility !== 'public') return null;
  if (typeof r.size !== 'number' || !Number.isFinite(r.size) || r.size < 0) return null;

  const category: TorrentCategory =
    typeof r.category === 'string' && VALID_CATEGORIES.has(r.category as TorrentCategory)
      ? (r.category as TorrentCategory)
      : 'other';

  const files: TorrentFileMeta[] = Array.isArray(r.files)
    ? r.files
        .filter((f): f is Record<string, unknown> => Boolean(f) && typeof f === 'object')
        .slice(0, MAX_FILES_PER_ENTRY)
        .map((f) => {
          const name = typeof f.name === 'string' ? f.name.slice(0, 300) : 'file';
          return {
            name,
            path: typeof f.path === 'string' ? f.path.slice(0, 600) : name,
            size:
              typeof f.size === 'number' && Number.isFinite(f.size) && f.size >= 0
                ? f.size
                : 0,
          };
        })
    : [];

  const trackers: string[] = Array.isArray(r.trackers)
    ? r.trackers
        .filter(
          (t): t is string =>
            typeof t === 'string' && (t.startsWith('wss://') || t.startsWith('ws://'))
        )
        .slice(0, 20)
    : [];

  return {
    infohash: r.infohash.toLowerCase(),
    name: r.name.trim(),
    description:
      typeof r.description === 'string' && r.description.trim()
        ? r.description.slice(0, 2000)
        : undefined,
    size: r.size,
    files,
    category,
    license: typeof r.license === 'string' ? r.license.slice(0, 120) : undefined,
    visibility: 'public',
    source: 'network',
    createdAt: new Date(r.createdAt).toISOString(),
    trackers,
    magnetURI: r.magnetURI.slice(0, 4000),
  };
}

function waitForIceGathering(pc: RTCPeerConnection): Promise<string> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve(pc.localDescription?.sdp || '');
    };

    if (pc.iceGatheringState === 'complete') {
      finish();
      return;
    }

    timer = setTimeout(finish, ICE_GATHER_TIMEOUT_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') finish();
    });
  });
}

export function createGossipClient(options: GossipClientOptions): GossipClient {
  const trackers = (options.trackers && options.trackers.length > 0
    ? options.trackers
    : DEFAULT_WSS_TRACKERS
  ).filter((t) => t.startsWith('wss://') || t.startsWith('ws://'));

  const peerId = makePeerId();
  const entries = new Map<string, TorrentEntry>();
  const sockets = new Map<string, WebSocket>();
  const announceTimers = new Map<string, ReturnType<typeof setInterval>>();
  let feedPullTimer: ReturnType<typeof setInterval> | null = null;
  const reconnectTimers = new Set<ReturnType<typeof setTimeout>>();
  const peers = new Map<string, PeerLink>();
  const onlineTrackers = new Set<string>();

  let started = false;
  let stopped = false;

  for (const entry of options.initialEntries || []) {
    const safe = sanitizeEntry({ ...entry, source: 'network', visibility: 'public' });
    if (safe) entries.set(safe.infohash, safe);
  }

  const emitStatus = () => {
    options.onStatus?.({
      trackersOnline: onlineTrackers.size,
      peers: getPeerCount(),
    });
  };

  const hasOpenLinkTo = (remotePeerId: string, exceptLinkId?: string): boolean => {
    for (const link of peers.values()) {
      if (link.id === exceptLinkId) continue;
      if (
        link.remotePeerId === remotePeerId &&
        link.dc &&
        link.dc.readyState === 'open'
      ) {
        return true;
      }
    }
    return false;
  };

  const getPeerCount = (): number => {
    const ids = new Set<string>();
    for (const link of peers.values()) {
      if (link.remotePeerId && link.dc && link.dc.readyState === 'open') {
        ids.add(link.remotePeerId);
      }
    }
    return ids.size;
  };

  const sendJSON = (link: PeerLink, payload: GossipMessage): boolean => {
    if (!link.dc || link.dc.readyState !== 'open') return false;
    try {
      link.dc.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  };

  const broadcast = (payload: GossipMessage, exceptLinkId?: string) => {
    for (const link of peers.values()) {
      if (link.id === exceptLinkId) continue;
      sendJSON(link, payload);
    }
  };

  const sendSnapshot = (link: PeerLink) => {
    const snapshot = Array.from(entries.values())
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, MAX_SNAPSHOT_ENTRIES);
    if (snapshot.length === 0) return;
    sendJSON(link, { t: PROTOCOL_TAG, k: 'sync', entries: snapshot });
  };

  const dropPeer = (linkId: string) => {
    const link = peers.get(linkId);
    if (!link) return;
    peers.delete(linkId);
    if (link.cleanupTimer) clearTimeout(link.cleanupTimer);
    try {
      link.dc?.close();
    } catch {
      // ignore
    }
    try {
      link.pc.close();
    } catch {
      // ignore
    }
    emitStatus();
  };

  const ingestRawEntry = (raw: unknown, originLinkId?: string): TorrentEntry | null => {
    const safe = sanitizeEntry(raw);
    if (!safe) return null;
    if (entries.has(safe.infohash)) return null;
    if (options.acceptEntry && !options.acceptEntry(safe)) return null;
    entries.set(safe.infohash, safe);
    // Epidemic gossip: forward to every peer except the one that told us.
    broadcast({ t: PROTOCOL_TAG, k: 'entry', entry: safe }, originLinkId);
    return safe;
  };

  const requestSync = () => {
    for (const link of peers.values()) {
      sendJSON(link, { t: PROTOCOL_TAG, k: 'pull' });
    }
  };

  const handleGossipData = (link: PeerLink, raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_CHARS) return;
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const m = msg as { t?: unknown; k?: unknown; entries?: unknown; entry?: unknown };
    if (m.t !== PROTOCOL_TAG) return;

    if (m.k === 'pull') {
      sendSnapshot(link);
      return;
    }

    const fresh: TorrentEntry[] = [];

    if (m.k === 'sync' && Array.isArray(m.entries)) {
      for (const item of m.entries.slice(0, MAX_SNAPSHOT_ENTRIES)) {
        const accepted = ingestRawEntry(item, link.id);
        if (accepted) fresh.push(accepted);
      }
    } else if (m.k === 'entry') {
      const accepted = ingestRawEntry(m.entry, link.id);
      if (accepted) fresh.push(accepted);
    }

    if (fresh.length > 0) {
      try {
        options.onEntries(fresh);
      } catch {
        // ignore consumer errors
      }
      emitStatus();
    }
  };

  const wireChannel = (link: PeerLink, dc: RTCDataChannel) => {
    link.dc = dc;

    dc.addEventListener('open', () => {
      if (stopped) return;
      if (link.remotePeerId && hasOpenLinkTo(link.remotePeerId, link.id)) {
        dropPeer(link.id);
        return;
      }
      if (link.cleanupTimer) {
        clearTimeout(link.cleanupTimer);
        link.cleanupTimer = null;
      }
      sendSnapshot(link);
      emitStatus();
    });

    dc.addEventListener('message', (event) => {
      handleGossipData(link, event.data);
    });

    dc.addEventListener('close', () => dropPeer(link.id));
    dc.addEventListener('error', () => dropPeer(link.id));
  };

  const wirePeerConnection = (link: PeerLink) => {
    link.pc.addEventListener('connectionstatechange', () => {
      const state = link.pc.connectionState;
      if (state === 'failed' || state === 'closed') {
        dropPeer(link.id);
      }
    });
  };

  const sendAnswer = (
    trackerUrl: string,
    answer: RTCSessionDescriptionInit,
    toPeerId: string,
    offerId: string
  ) => {
    const ws = sockets.get(trackerUrl);
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(
        JSON.stringify({
          action: 'announce',
          info_hash: ROOM_INFO_HASH,
          peer_id: peerId,
          to_peer_id: toPeerId,
          answer,
          offer_id: offerId,
        })
      );
    } catch {
      // ignore send failures on closing sockets
    }
  };

  const handleRemoteOffer = async (
    trackerUrl: string,
    msg: TrackerSignalMessage
  ) => {
    if (
      !msg.offer ||
      !msg.offer_id ||
      !msg.peer_id ||
      msg.peer_id === peerId ||
      typeof msg.offer_id !== 'string'
    ) {
      return;
    }
    const remotePeerId = msg.peer_id;
    const remoteOffer = msg.offer;
    if (hasOpenLinkTo(remotePeerId)) return;

    const offerId = msg.offer_id;
    const linkId = `ans:${remotePeerId}:${offerId}`;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const link: PeerLink = {
      id: linkId,
      role: 'answerer',
      pc,
      dc: null,
      trackerUrl,
      offerId,
      remotePeerId,
      cleanupTimer: null,
    };
    peers.set(linkId, link);
    wirePeerConnection(link);

    link.cleanupTimer = setTimeout(() => {
      if (peers.get(linkId)?.dc?.readyState !== 'open') dropPeer(linkId);
    }, ANSWER_TIMEOUT_MS);

    pc.addEventListener('datachannel', (event) => {
      wireChannel(link, event.channel);
    });

    try {
      await pc.setRemoteDescription(remoteOffer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const sdp = await waitForIceGathering(pc);
      if (stopped) return;
      sendAnswer(
        trackerUrl,
        { type: 'answer', sdp: sdp || pc.localDescription?.sdp || '' },
        remotePeerId,
        offerId
      );
    } catch {
      dropPeer(linkId);
    }
  };

  const handleRemoteAnswer = async (msg: TrackerSignalMessage) => {
    if (
      !msg.answer ||
      !msg.offer_id ||
      !msg.peer_id ||
      typeof msg.offer_id !== 'string'
    ) {
      return;
    }
    const remotePeerId = msg.peer_id;
    const remoteAnswer = msg.answer;
    const link = peers.get(msg.offer_id);
    if (!link || link.role !== 'initiator' || link.remotePeerId) return;

    if (hasOpenLinkTo(remotePeerId, link.id)) {
      dropPeer(link.id);
      return;
    }

    link.remotePeerId = remotePeerId;
    try {
      await link.pc.setRemoteDescription(remoteAnswer);
    } catch {
      dropPeer(link.id);
    }
  };

  const handleTrackerMessage = (trackerUrl: string, raw: unknown) => {
    if (typeof raw !== 'string') return;
    let msg: TrackerSignalMessage;
    try {
      msg = JSON.parse(raw) as TrackerSignalMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg['failure reason']) return;
    if (msg.info_hash && msg.info_hash !== ROOM_INFO_HASH) return;
    if (msg.peer_id && msg.peer_id === peerId) return;

    if (msg.offer && msg.peer_id) {
      void handleRemoteOffer(trackerUrl, msg);
      return;
    }
    if (msg.answer && msg.peer_id) {
      void handleRemoteAnswer(msg);
    }
  };

  const createOfferForTracker = (
    trackerUrl: string
  ): Promise<{ offer_id: string; offer: RTCSessionDescriptionInit } | null> => {
    return new Promise((resolve) => {
      const offerId = makeOfferId();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const dc = pc.createDataChannel('ftorrent-feed', { ordered: true });
      const link: PeerLink = {
        id: offerId,
        role: 'initiator',
        pc,
        dc: null,
        trackerUrl,
        offerId,
        remotePeerId: null,
        cleanupTimer: null,
      };
      peers.set(offerId, link);
      wirePeerConnection(link);
      wireChannel(link, dc);

      link.cleanupTimer = setTimeout(() => {
        if (!link.dc || link.dc.readyState !== 'open') dropPeer(offerId);
      }, PENDING_OFFER_TIMEOUT_MS);

      (async () => {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          const sdp = await waitForIceGathering(pc);
          if (stopped || !peers.has(offerId)) {
            resolve(null);
            return;
          }
          resolve({
            offer_id: offerId,
            offer: { type: 'offer', sdp: sdp || pc.localDescription?.sdp || '' },
          });
        } catch {
          dropPeer(offerId);
          resolve(null);
        }
      })();
    });
  };

  const announceOnTracker = async (trackerUrl: string, event: 'started' | 'update') => {
    const offerPromises: Array<
      Promise<{ offer_id: string; offer: RTCSessionDescriptionInit } | null>
    > = [];
    for (let i = 0; i < OFFERS_PER_ANNOUNCE; i++) {
      offerPromises.push(createOfferForTracker(trackerUrl));
    }
    const generated = await Promise.all(offerPromises);
    const offers = generated.filter(
      (o): o is { offer_id: string; offer: RTCSessionDescriptionInit } => Boolean(o)
    );
    if (stopped) return;
    const ws = sockets.get(trackerUrl);
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(
        JSON.stringify({
          action: 'announce',
          info_hash: ROOM_INFO_HASH,
          peer_id: peerId,
          event,
          left: 0,
          numwant: offers.length,
          offers,
        })
      );
    } catch {
      // ignore send failures
    }
  };

  const scheduleReconnect = (trackerUrl: string) => {
    if (stopped) return;
    const timer = setTimeout(() => {
      reconnectTimers.delete(timer);
      if (!stopped) connectTracker(trackerUrl);
    }, TRACKER_RECONNECT_MS);
    reconnectTimers.add(timer);
  };

  const cleanupTracker = (trackerUrl: string) => {
    const timer = announceTimers.get(trackerUrl);
    if (timer) {
      clearInterval(timer);
      announceTimers.delete(trackerUrl);
    }
    onlineTrackers.delete(trackerUrl);
    sockets.delete(trackerUrl);
    emitStatus();
  };

  const connectTracker = (trackerUrl: string) => {
    if (stopped) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(trackerUrl);
    } catch {
      scheduleReconnect(trackerUrl);
      return;
    }
    sockets.set(trackerUrl, ws);

    ws.addEventListener('open', () => {
      if (stopped || sockets.get(trackerUrl) !== ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        return;
      }
      onlineTrackers.add(trackerUrl);
      emitStatus();
      void announceOnTracker(trackerUrl, 'started');
      const existingTimer = announceTimers.get(trackerUrl);
      if (existingTimer) clearInterval(existingTimer);
      const interval = setInterval(() => {
        const current = sockets.get(trackerUrl);
        if (current && current.readyState === WebSocket.OPEN) {
          void announceOnTracker(trackerUrl, 'update');
        }
      }, ANNOUNCE_INTERVAL_MS);
      announceTimers.set(trackerUrl, interval);
    });

    ws.addEventListener('message', (event) => {
      if (sockets.get(trackerUrl) !== ws) return;
      handleTrackerMessage(trackerUrl, event.data);
    });

    ws.addEventListener('error', () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    });

    ws.addEventListener('close', () => {
      if (sockets.get(trackerUrl) === ws) {
        cleanupTracker(trackerUrl);
        scheduleReconnect(trackerUrl);
      }
    });
  };

  return {
    start() {
      if (started || stopped) return;
      started = true;
      if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
        emitStatus();
        return;
      }
      for (const trackerUrl of trackers) connectTracker(trackerUrl);
      if (feedPullTimer) clearInterval(feedPullTimer);
      feedPullTimer = setInterval(() => {
        if (stopped) return;
        requestSync();
      }, FEED_PULL_INTERVAL_MS);
    },

    stop() {
      stopped = true;
      started = false;
      if (feedPullTimer) {
        clearInterval(feedPullTimer);
        feedPullTimer = null;
      }
      for (const timer of reconnectTimers) clearTimeout(timer);
      reconnectTimers.clear();
      for (const [url, timer] of announceTimers.entries()) {
        clearInterval(timer);
        announceTimers.delete(url);
      }
      for (const [url, ws] of sockets.entries()) {
        sockets.delete(url);
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      onlineTrackers.clear();
      for (const linkId of Array.from(peers.keys())) {
        const link = peers.get(linkId);
        if (!link) continue;
        peers.delete(linkId);
        if (link.cleanupTimer) clearTimeout(link.cleanupTimer);
        try {
          link.dc?.close();
        } catch {
          // ignore
        }
        try {
          link.pc.close();
        } catch {
          // ignore
        }
      }
      emitStatus();
    },

    publish(entry: TorrentEntry) {
      const safe = sanitizeEntry({ ...entry, source: 'network', visibility: 'public' });
      if (!safe) return;
      entries.set(safe.infohash, safe);
      broadcast({ t: PROTOCOL_TAG, k: 'entry', entry: safe });
    },

    remove(infohash: string) {
      const ih = infohash.trim().toLowerCase();
      if (ih) entries.delete(ih);
    },

    requestSync,

    getPeerCount,
  };
}
