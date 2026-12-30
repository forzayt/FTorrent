'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpToLine,
  Bell,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  FolderOpen,
  Gauge,
  HardDrive,
  Hash,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  Magnet,
  Network,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { useApp } from '@/components/AppContext';
import { SaveLocationModal } from '@/components/SaveLocationModal';
import { SaveFolderManager } from '@/components/SaveFolderManager';
import TransfersPage from '@/app/transfers/page';
import {
  CATEGORY_LABELS,
  DEFAULT_SAVE_LOCATION_NAME,
  DEFAULT_WSS_TRACKERS,
  REQUIRE_SAVE_LOCATION,
} from '@/lib/constants';
import {
  pickLocalDirectory,
  pickLocalFiles,
  sourceFromFileList,
  triggerBrowserDownload,
  type SelectedLocalSource,
} from '@/lib/fs-access';
import { buildShareLink } from '@/lib/share-link';
import {
  verifyTorrentSource,
  type ImportSourceMode,
  type VerifiedTorrentSource,
} from '@/lib/import-source';
import {
  deleteMyFile,
  deleteMyFilesByInfohash,
  getAllLocalHandles,
  getAllMyFiles,
  getLocalPublicEntries,
  getPrivateHistoryEntries,
  saveMyFile,
} from '@/lib/storage';
import {
  formatBytes,
  formatSpeed,
  inferCategoryFromFiles,
  truncateHash,
} from '@/lib/format';
import { seedLocalFiles } from '@/lib/webtorrent-client';
import type {
  MyFileRecord,
  MyFileStatus,
  TorrentCategory,
  TorrentEntry,
  TorrentVisibility,
} from '@/types/torrent';

type ConsoleTab = 'overview' | 'transfers' | 'files' | 'network' | 'settings';

const NAV: Array<{ id: ConsoleTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: string }> = [
  { id: 'overview', label: 'OVERVIEW', icon: LayoutDashboard },
  { id: 'transfers', label: 'TRANSFERS', icon: Activity },
  { id: 'files', label: 'MY FILES', icon: HardDrive },
  { id: 'network', label: 'NETWORK', icon: Network },
  { id: 'settings', label: 'SETTINGS', icon: Settings },
];

const FILE_TYPES = ['ARCHIVE', 'AUDIO', 'VIDEO', 'SOFTWARE', 'DOCUMENTS', 'DATASET', 'OTHER'];
const FILE_STATUSES: MyFileStatus[] = ['Seeding', 'Idle', 'Active'];

function formatUptime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((n) => String(n).padStart(2, '0')).join(':');
}

function inferFileType(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext)) return 'ARCHIVE';
  if (['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac'].includes(ext)) return 'AUDIO';
  if (['mp4', 'mkv', 'avi', 'mov', 'webm', 'mpg'].includes(ext)) return 'VIDEO';
  if (['pdf', 'doc', 'docx', 'txt', 'md', 'epub', 'rtf'].includes(ext)) return 'DOCUMENTS';
  if (['csv', 'json', 'xml', 'parquet', 'tsv'].includes(ext)) return 'DATASET';
  if (['exe', 'dmg', 'iso', 'msi', 'apk', 'deb', 'rpm', 'pkg', 'appimage'].includes(ext)) return 'SOFTWARE';
  return 'OTHER';
}

function makeLibraryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

interface FileFormState {
  name: string;
  sizeMB: string;
  type: string;
  kind: 'file' | 'folder';
  visibility: TorrentVisibility;
  status: MyFileStatus;
}

const EMPTY_FILE_FORM: FileFormState = {
  name: '',
  sizeMB: '',
  type: 'OTHER',
  kind: 'file',
  visibility: 'public',
  status: 'Idle',
};

const ADD_SOURCE_META: Record<
  ImportSourceMode,
  { title: string; fieldLabel: string; placeholder: string; hint: string }
> = {
  url: {
    title: 'Add Torrent URL',
    fieldLabel: 'Torrent URL (.torrent)',
    placeholder: 'https://example.com/file.torrent',
    hint: 'The URL is fetched and parsed as a real .torrent file; the infohash is computed from its metadata.',
  },
  infohash: {
    title: 'Add Info Hash',
    fieldLabel: 'Info Hash',
    placeholder: '40-character hex or 32-character base32 infohash',
    hint: 'Accepts a 40-character hex or 32-character base32 BitTorrent v1 infohash and builds a magnet URI.',
  },
  magnet: {
    title: 'Add Magnet URI',
    fieldLabel: 'Magnet URI',
    placeholder: 'magnet:?xt=urn:btih:…',
    hint: 'The magnet URI is parsed and its xt=urn:btih infohash is verified before adding.',
  },
};

interface UploadResultState {
  name: string;
  infohash: string;
  magnetURI: string;
  shareLink: string;
  visibility: TorrentVisibility;
  published: boolean;
  fileCount: number;
  torrentBlobUrl?: string;
  torrentBytes?: Uint8Array;
}

function statusStyle(status: string) {
  switch (status) {
    case 'seeding':
    case 'Seeding':
    case 'done':
    case 'online':
      return 'bg-[#a8e8c6] text-[var(--ink)]';
    case 'downloading':
    case 'Active':
    case 'connecting':
    case 'metadata':
      return 'bg-[#a4d4f7] text-[var(--ink)]';
    case 'paused':
    case 'Idle':
    case 'idle':
      return 'bg-[#ffe478] text-[var(--ink)]';
    case 'timeout':
    case 'error':
      return 'bg-[#ffb3c1] text-[var(--ink)]';
    default:
      return 'bg-white text-[var(--ink)]';
  }
}

export default function ConsolePage() {
  const {
    transfers,
    entries,
    privateHistory,
    networkPeers,
    blacklist,
    blacklistLoading,
    checkBlacklist,
    refreshBlacklist,
    swarmMap,
    isScraping,
    scrapeHashes,
    isLoadingFeed,
    refreshFeed,
    publishPublicEntry,
    recordPrivateEntry,
    removeLocalArtifacts,
    persistHandleRecord,
    togglePauseTransfer,
    stopTransfer,
    saveLocation,
    saveLocationGranted,
    saveLocationLoading,
    chooseSaveLocation,
    regrantSaveLocation,
    clearSaveLocation,
    caps,
    pushToast,
  } = useApp();
  const [tab, setTab] = useState<ConsoleTab>('overview');
  const [query, setQuery] = useState('');
  const [nowMs, setNowMs] = useState(0);
  const sessionStartRef = useRef(Date.now());

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Local library (MY FILES: uploaded files + folders) persisted in IndexedDB
  const [myFiles, setMyFiles] = useState<MyFileRecord[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [fileForm, setFileForm] = useState<FileFormState>(EMPTY_FILE_FORM);
  const [deleteFileTarget, setDeleteFileTarget] = useState<MyFileRecord | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);

  const [pendingUpload, setPendingUpload] = useState<SelectedLocalSource | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadCategory, setUploadCategory] = useState<TorrentCategory>('other');
  const [uploadVisibility, setUploadVisibility] = useState<TorrentVisibility>('public');
  const [extraTrackers, setExtraTrackers] = useState<string[]>([]);
  const [trackerInput, setTrackerInput] = useState('');
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<UploadResultState | null>(null);

  // Add to My Files from URL / info hash / magnet (verify before adding)
  const [addSourceMode, setAddSourceMode] = useState<ImportSourceMode | null>(null);
  const [addInput, setAddInput] = useState('');
  const [addVisibility, setAddVisibility] = useState<TorrentVisibility>('public');
  const [addError, setAddError] = useState<string | null>(null);
  const [addVerifying, setAddVerifying] = useState(false);
  const [addSaving, setAddSaving] = useState(false);
  const [verifiedAdd, setVerifiedAdd] = useState<VerifiedTorrentSource | null>(null);

  const sortFiles = (items: MyFileRecord[]) =>
    [...items].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [files, locals, privates, handles] = await Promise.all([
          getAllMyFiles(),
          getLocalPublicEntries(),
          getPrivateHistoryEntries(),
          getAllLocalHandles(),
        ]);
        if (cancelled) return;

        // Backfill entries uploaded to the swarm before My Files existed
        // (or created elsewhere) so they appear in the console library.
        const knownHashes = new Set(
          files.map((f) => f.infohash?.toLowerCase()).filter(Boolean) as string[]
        );
        const knownKeys = new Set(files.map((f) => `${f.name.toLowerCase()}|${f.size}`));
        const handleByHash = new Map(
          handles.map((h) => [h.infohash.toLowerCase(), h] as const)
        );
        const now = new Date().toISOString();
        const additions: MyFileRecord[] = [];

        const considerEntry = (
          entry: {
            infohash: string;
            name: string;
            size: number;
            visibility?: TorrentVisibility;
            createdAt?: string;
          },
          fallbackVisibility: TorrentVisibility
        ) => {
          const ih = entry.infohash.toLowerCase();
          const key = `${entry.name.toLowerCase()}|${entry.size}`;
          if (knownHashes.has(ih) || knownKeys.has(key)) return;
          knownHashes.add(ih);
          knownKeys.add(key);
          const handle = handleByHash.get(ih);
          const isFolder = handle?.kind === 'directory';
          const stamp = entry.createdAt || now;
          additions.push({
            id: makeLibraryId(),
            infohash: ih,
            name: entry.name,
            size: entry.size,
            type: isFolder ? 'FOLDER' : inferFileType(entry.name),
            kind: isFolder ? 'folder' : 'file',
            fileCount: handle?.fileCount,
            visibility: entry.visibility || fallbackVisibility,
            status: handle ? 'Seeding' : 'Idle',
            createdAt: stamp,
            updatedAt: stamp,
          });
        };

        locals.forEach((entry) => considerEntry(entry, 'public'));
        privates.forEach((entry) => considerEntry(entry, 'private'));
        handles.forEach((handle) => {
          const ih = handle.infohash.toLowerCase();
          const key = `${handle.name.toLowerCase()}|${handle.totalSize}`;
          if (knownHashes.has(ih) || knownKeys.has(key)) return;
          knownHashes.add(ih);
          knownKeys.add(key);
          const stamp = handle.createdAt || now;
          additions.push({
            id: makeLibraryId(),
            infohash: ih,
            name: handle.name,
            size: handle.totalSize,
            type: handle.kind === 'directory' ? 'FOLDER' : inferFileType(handle.name),
            kind: handle.kind === 'directory' ? 'folder' : 'file',
            fileCount: handle.fileCount,
            visibility: handle.visibility,
            status: 'Seeding',
            createdAt: stamp,
            updatedAt: stamp,
          });
        });

        for (const record of additions) {
          await saveMyFile(record);
        }
        if (!cancelled) setMyFiles(sortFiles([...files, ...additions]));
      } finally {
        if (!cancelled) setLibraryLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Allow deep-linking to a console section, e.g. /console?tab=transfers
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (
      requested === 'overview' ||
      requested === 'transfers' ||
      requested === 'files' ||
      requested === 'network' ||
      requested === 'settings'
    ) {
      setTab(requested);
    }
  }, []);

  const needsSaveLocation =
    REQUIRE_SAVE_LOCATION &&
    !saveLocationLoading &&
    (!saveLocation || !saveLocationGranted);

  // --- Live console metrics ---
  const uptimeSec = nowMs > 0 ? Math.max(0, (nowMs - sessionStartRef.current) / 1000) : 0;
  const liveClock = nowMs > 0 ? new Date(nowMs).toLocaleTimeString() : '--:--:--';
  const totalDown = transfers.reduce((sum, t) => sum + t.downloadSpeed, 0);
  const totalUp = transfers.reduce((sum, t) => sum + t.uploadSpeed, 0);
  const totalPeers = transfers.reduce((sum, t) => sum + t.numPeers, 0);
  const seedingCount = transfers.filter((t) => t.state === 'seeding').length;
  const downloadingCount = transfers.filter((t) => t.state === 'downloading').length;
  const uploadedTotal = transfers.reduce((sum, t) => sum + t.uploaded, 0);
  const downloadedTotal = transfers.reduce((sum, t) => sum + t.downloaded, 0);
  const ratio = downloadedTotal > 0 ? uploadedTotal / downloadedTotal : 0;
  const myFilesBytes = myFiles.reduce((sum, f) => sum + f.size, 0);

  const trackerStatuses = DEFAULT_WSS_TRACKERS.map((url) => {
    let probes = 0;
    let ok = 0;
    let timeout = 0;
    let seeders = 0;
    let leechers = 0;
    for (const stats of Object.values(swarmMap)) {
      const result = stats.trackers.find((t) => t.tracker === url);
      if (!result) continue;
      probes += 1;
      if (result.status === 'ok') {
        ok += 1;
        seeders += result.seeders ?? 0;
        leechers += result.leechers ?? 0;
      } else if (result.status === 'timeout') {
        timeout += 1;
      }
    }
    const status =
      probes === 0 ? 'idle' : ok > 0 ? 'online' : timeout > 0 ? 'timeout' : 'error';
    return { url, status, probes, ok, seeders, leechers };
  });
  const onlineTrackers = trackerStatuses.filter((t) => t.status === 'online').length;
  const trackedHashes = Array.from(
    new Set(
      [...entries.map((e) => e.infohash), ...privateHistory.map((e) => e.infohash)].filter(
        (h) => /^[0-9a-f]{40}$/i.test(h)
      )
    )
  );

  const healthChecks = [
    caps.webrtc,
    caps.fsAccess,
    Boolean(saveLocation && saveLocationGranted),
    Boolean(blacklist && blacklist.mode !== 'error'),
  ];
  const healthPct = Math.round(
    (healthChecks.filter(Boolean).length / healthChecks.length) * 100
  );

  const liveStats = [
    {
      label: 'Download Speed',
      value: formatSpeed(totalDown),
      hint: `${downloadingCount} downloading · ${transfers.length} active`,
      bg: 'bg-[#a4d4f7]',
      icon: ArrowDownToLine,
    },
    {
      label: 'Upload Speed',
      value: formatSpeed(totalUp),
      hint: `Seeding ${seedingCount} torrent${seedingCount === 1 ? '' : 's'}`,
      bg: 'bg-[#a8e8c6]',
      icon: ArrowUpToLine,
    },
    {
      label: 'Active Peers',
      value: String(totalPeers),
      hint: `${networkPeers} gossip peer${networkPeers === 1 ? '' : 's'} online`,
      bg: 'bg-[#ffe478]',
      icon: Users,
    },
    {
      label: 'Uploaded',
      value: formatBytes(uploadedTotal),
      hint: 'Sent this session · zero-copy',
      bg: 'bg-[#f6b3cf]',
      icon: HardDrive,
    },
  ];

  const activityLines: Array<{ time: string; text: string; tone: string }> = [];
  activityLines.push(
    networkPeers > 0
      ? {
          time: liveClock,
          text: `Gossip mesh active · ${networkPeers} FTorrent peer${networkPeers === 1 ? '' : 's'} connected`,
          tone: 'text-[#16a34a]',
        }
      : {
          time: liveClock,
          text: 'Gossip mesh waiting for other FTorrent tabs',
          tone: 'text-[var(--ink-muted)]',
        }
  );
  if (blacklist) {
    activityLines.push({
      time: new Date(blacklist.fetchedAt).toLocaleTimeString(),
      text: `Blacklist ${blacklist.mode} · ${blacklist.document.entries.length} entries`,
      tone: blacklist.mode === 'error' ? 'text-[#e53950]' : 'text-[var(--ink-soft)]',
    });
  }
  activityLines.push({
    time: saveLocation ? new Date(saveLocation.grantedAt).toLocaleTimeString() : '—',
    text: saveLocation
      ? `Save folder "${saveLocation.name}" · ${saveLocationGranted ? 'granted' : 'permission needed'}`
      : 'No local save folder selected',
    tone: saveLocation && saveLocationGranted ? 'text-[var(--ink-soft)]' : 'text-[#b45309]',
  });
  for (const t of transfers.slice(0, 3)) {
    activityLines.push({
      time: new Date(t.startedAt).toLocaleTimeString(),
      text: `${t.state} · ${t.name} · ${formatSpeed(t.downloadSpeed + t.uploadSpeed)}`,
      tone: t.state === 'seeding' ? 'text-[#16a34a]' : 'text-[#2563eb]',
    });
  }
  activityLines.push({
    time: liveClock,
    text: `My Files library · ${myFiles.length} entr${myFiles.length === 1 ? 'y' : 'ies'}`,
    tone: 'text-[var(--ink-soft)]',
  });

  const handleScrapeNow = async () => {
    if (trackedHashes.length === 0) {
      pushToast('No torrents in the feed to scrape yet', 'info');
      return;
    }
    await scrapeHashes(trackedHashes);
    pushToast(
      `Scraped ${trackedHashes.length} infohash${trackedHashes.length === 1 ? '' : 'es'} across ${DEFAULT_WSS_TRACKERS.length} trackers`,
      'info'
    );
  };

  const handleRefreshBlacklist = async () => {
    await refreshBlacklist();
    pushToast('Blacklist refreshed', 'success');
  };

  const handleRefreshFeed = async () => {
    await refreshFeed();
    pushToast('Community feed refreshed', 'success');
  };

  const filteredFiles = myFiles.filter((f) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return f.name.toLowerCase().includes(q) || f.type.toLowerCase().includes(q);
  });

  // --- MY FILES CRUD ---
  const openEditFileModal = (file: MyFileRecord) => {
    setEditingFileId(file.id);
    setFileForm({
      name: file.name,
      sizeMB: file.size > 0 ? (file.size / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, '') : '',
      type: file.type,
      kind: file.kind === 'folder' ? 'folder' : 'file',
      visibility: file.visibility,
      status: file.status,
    });
    setFileModalOpen(true);
  };

  const submitFileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFileId) return;
    const existing = myFiles.find((f) => f.id === editingFileId);
    if (!existing) return;
    const name = fileForm.name.trim();
    if (!name) {
      pushToast('Name is required', 'warn');
      return;
    }
    const sizeMB = Number.parseFloat(fileForm.sizeMB);
    const size = Number.isFinite(sizeMB) && sizeMB > 0 ? Math.round(sizeMB * 1024 * 1024) : 0;
    const now = new Date().toISOString();
    const updated: MyFileRecord = {
      ...existing,
      name,
      size,
      type: fileForm.kind === 'folder' ? 'FOLDER' : fileForm.type,
      kind: fileForm.kind,
      visibility: fileForm.visibility,
      status: fileForm.status,
      updatedAt: now,
    };
    await saveMyFile(updated);
    setMyFiles((prev) => sortFiles(prev.map((f) => (f.id === updated.id ? updated : f))));
    pushToast(`Updated "${name}"`, 'success');
    setFileModalOpen(false);
    setEditingFileId(null);
  };

  const confirmDeleteFile = async () => {
    if (!deleteFileTarget || deletingFileId) return;
    const file = deleteFileTarget;
    const ih = file.infohash?.toLowerCase();
    setDeletingFileId(file.id);
    try {
      if (ih) {
        await removeLocalArtifacts(ih);
      }
      await deleteMyFile(file.id);
      if (ih) {
        await deleteMyFilesByInfohash(ih);
      }
      setMyFiles((prev) =>
        prev.filter(
          (f) =>
            f.id !== file.id &&
            !(ih && f.infohash?.toLowerCase() === ih)
        )
      );
      setDeleteFileTarget(null);
      pushToast(`Deleted "${file.name}" and its local swarm data`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setDeletingFileId(null);
    }
  };

  const queueUpload = (source: SelectedLocalSource | null) => {
    if (!source || source.files.length === 0) return;
    setPendingUpload(source);
    setUploadTitle(source.name);
    setUploadDescription('');
    setUploadCategory(inferCategoryFromFiles(source.metas.map((m) => m.name)));
    setUploadVisibility('public');
    setExtraTrackers([]);
    setTrackerInput('');
    setTrackerError(null);
    setUploadResult(null);
  };

  const addUploadTracker = () => {
    const raw = trackerInput.trim();
    if (!raw) return;
    let valid = false;
    try {
      const parsed = new URL(raw);
      valid = parsed.protocol === 'wss:';
    } catch {
      valid = false;
    }
    if (!valid) {
      setTrackerError('Enter a valid wss:// tracker URL (WSS only).');
      return;
    }
    const duplicate =
      DEFAULT_WSS_TRACKERS.some((t) => t.toLowerCase() === raw.toLowerCase()) ||
      extraTrackers.some((t) => t.toLowerCase() === raw.toLowerCase());
    if (duplicate) {
      setTrackerError('That tracker is already in the list.');
      return;
    }
    setExtraTrackers((prev) => [...prev, raw]);
    setTrackerInput('');
    setTrackerError(null);
  };

  const removeUploadTracker = (tracker: string) => {
    setExtraTrackers((prev) => prev.filter((t) => t !== tracker));
  };

  const handlePickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picks = Array.from(e.target.files || []);
    e.target.value = '';
    if (picks.length === 0) return;
    queueUpload(sourceFromFileList(picks, 'files'));
  };

  const handlePickFolder = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picks = Array.from(e.target.files || []);
    e.target.value = '';
    if (picks.length === 0) return;
    queueUpload(sourceFromFileList(picks, 'directory'));
  };

  const handleUploadFilesClick = async () => {
    if (!caps.fsAccess) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const picked = await pickLocalFiles();
      if (picked) queueUpload(picked);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast(err instanceof Error ? err.message : 'File selection failed', 'error');
    }
  };

  const handleUploadFolderClick = async () => {
    if (!caps.fsAccess) {
      folderInputRef.current?.click();
      return;
    }
    try {
      const picked = await pickLocalDirectory();
      if (picked) queueUpload(picked);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      pushToast(err instanceof Error ? err.message : 'Folder access failed', 'error');
    }
  };

  const submitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUpload || uploading) return;
    if (!caps.webrtc) {
      pushToast('WebRTC is unavailable in this browser', 'error');
      return;
    }

    const source = pendingUpload;
    const finalName = uploadTitle.trim() || source.name;
    const trackers = Array.from(
      new Set([...DEFAULT_WSS_TRACKERS, ...extraTrackers])
    );

    setUploading(true);
    try {
      pushToast(
        `Hashing & seeding "${finalName}" (${source.files.length} file${
          source.files.length === 1 ? '' : 's'
        })…`,
        'info'
      );
      const { snapshot, torrent } = await seedLocalFiles({
        files: source.files,
        name: finalName,
        comment: uploadDescription.trim() || undefined,
        trackers,
        isPrivate: uploadVisibility === 'private',
      });
      const infohash = snapshot.infohash.toLowerCase();
      const now = new Date().toISOString();
      const entry: TorrentEntry = {
        infohash,
        name: finalName,
        description: uploadDescription.trim() || undefined,
        size: snapshot.totalSize || source.totalSize,
        files: source.metas.length > 0 ? source.metas : snapshot.files,
        category: uploadCategory,
        visibility: uploadVisibility,
        source: 'local',
        createdAt: now,
        trackers,
        magnetURI: torrent.magnetURI,
        hasLocalHandles: Boolean(source.directoryHandle || source.fileHandles?.length),
      };

      let published = false;
      if (uploadVisibility === 'public') {
        const pubRes = await publishPublicEntry(entry);
        if (!pubRes.ok) {
          pushToast(
            `"${finalName}" blocked from public swarm: ${pubRes.blockedBy.category}`,
            'error'
          );
          await stopTransfer(infohash);
          return;
        }
        published = true;
      } else {
        await recordPrivateEntry(entry);
        pushToast('Private torrent created & seeding — share link is unlisted', 'success');
      }

      if (source.directoryHandle || source.fileHandles?.length) {
        await persistHandleRecord({
          infohash: entry.infohash,
          name: entry.name,
          kind: source.kind,
          directoryHandle: source.directoryHandle,
          fileHandles: source.fileHandles,
          visibility: uploadVisibility,
          createdAt: entry.createdAt,
          totalSize: entry.size,
          fileCount: source.files.length,
        });
      }

      const record: MyFileRecord = {
        id: makeLibraryId(),
        infohash,
        name: finalName,
        size: entry.size,
        type:
          source.kind === 'directory'
            ? 'FOLDER'
            : inferFileType(source.metas[0]?.name || finalName),
        kind: source.kind === 'directory' ? 'folder' : 'file',
        fileCount: source.files.length,
        visibility: uploadVisibility,
        status: 'Seeding',
        createdAt: now,
        updatedAt: now,
      };
      await saveMyFile(record);
      setMyFiles((prev) => sortFiles([...prev, record]));
      setUploadResult({
        name: finalName,
        infohash,
        magnetURI: entry.magnetURI,
        shareLink: buildShareLink(entry),
        visibility: uploadVisibility,
        published,
        fileCount: source.files.length,
        torrentBlobUrl: torrent.torrentFileBlobURL,
        torrentBytes: torrent.torrentFile,
      });
      setPendingUpload(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const copyUploadValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast(`Copied ${label}`, 'success');
    } catch {
      pushToast('Clipboard access blocked', 'warn');
    }
  };

  const handleDownloadUploadTorrent = () => {
    if (!uploadResult) return;
    if (uploadResult.torrentBytes) {
      const copy = new Uint8Array(uploadResult.torrentBytes.length);
      copy.set(uploadResult.torrentBytes);
      triggerBrowserDownload(
        new Blob([copy], { type: 'application/x-bittorrent' }),
        `${uploadResult.name}.torrent`
      );
      return;
    }
    if (uploadResult.torrentBlobUrl) {
      const a = document.createElement('a');
      a.href = uploadResult.torrentBlobUrl;
      a.download = `${uploadResult.name}.torrent`;
      a.click();
    }
  };

  const openAddSourceModal = (mode: ImportSourceMode) => {
    setAddSourceMode(mode);
    setAddInput('');
    setAddVisibility('public');
    setAddError(null);
    setAddVerifying(false);
    setAddSaving(false);
    setVerifiedAdd(null);
  };

  const closeAddSourceModal = () => {
    if (addVerifying || addSaving) return;
    setAddSourceMode(null);
    setAddInput('');
    setAddError(null);
    setVerifiedAdd(null);
  };

  const handleVerifyAddSource = async () => {
    if (!addSourceMode || addVerifying) return;
    const raw = addInput.trim();
    setAddError(null);
    setVerifiedAdd(null);
    if (!raw) {
      setAddError('Paste a value to verify first.');
      return;
    }

    setAddVerifying(true);
    try {
      const result = await verifyTorrentSource(addSourceMode, raw);
      const hit = checkBlacklist(result.infohash);
      if (hit) {
        setAddError(`Blocked by blacklist (${hit.category}): ${hit.reason}`);
        return;
      }
      const duplicate = myFiles.some(
        (f) => f.infohash?.toLowerCase() === result.infohash.toLowerCase()
      );
      if (duplicate) {
        setAddError('This torrent is already in My Files.');
        return;
      }
      setVerifiedAdd(result);
      pushToast(`Verified "${result.name}"`, 'success');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setAddVerifying(false);
    }
  };

  const submitAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedAdd || addSaving) return;
    const result = verifiedAdd;

    const hit = checkBlacklist(result.infohash);
    if (hit) {
      setVerifiedAdd(null);
      setAddError(`Blocked by blacklist (${hit.category}): ${hit.reason}`);
      return;
    }
    const duplicate = myFiles.some(
      (f) => f.infohash?.toLowerCase() === result.infohash.toLowerCase()
    );
    if (duplicate) {
      setVerifiedAdd(null);
      setAddError('This torrent is already in My Files.');
      return;
    }

    setAddSaving(true);
    try {
      const now = new Date().toISOString();
      const isFolder =
        result.files.length > 1 || result.files.some((f) => f.path.includes('/'));
      const record: MyFileRecord = {
        id: makeLibraryId(),
        infohash: result.infohash,
        name: result.name,
        size: result.size,
        type: isFolder ? 'FOLDER' : inferFileType(result.name),
        kind: isFolder ? 'folder' : 'file',
        fileCount: result.files.length > 0 ? result.files.length : undefined,
        visibility: addVisibility,
        status: 'Idle',
        createdAt: now,
        updatedAt: now,
        magnetURI: result.magnetURI,
      };
      await saveMyFile(record);
      setMyFiles((prev) => sortFiles([...prev, record]));
      pushToast(`Added "${record.name}" to My Files`, 'success');
      setAddSourceMode(null);
      setAddInput('');
      setAddError(null);
      setVerifiedAdd(null);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not add torrent');
    } finally {
      setAddSaving(false);
    }
  };

  const activeAddMeta = addSourceMode ? ADD_SOURCE_META[addSourceMode] : null;

  return (
    <div className="space-y-6">
      {/* Console header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="font-hand text-xl font-bold text-[var(--ink-muted)]">
            your personal node dashboard
          </span>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
            USER CONSOLE
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] px-2.5 py-1 font-mono text-[10px] font-bold shadow-[2px_2px_0px_#171717]">
            <span className="h-2 w-2 rounded-full bg-[#16a34a] animate-pulse-dot" />
            NODE ONLINE
          </span>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 border-[1.5px] border-[var(--ink)] bg-white p-2 text-[var(--ink)] shadow-[2px_2px_0px_#171717] hover:bg-[var(--paper-alt)]"
            aria-label="Notifications"
          >
            <Bell className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left sidebar nav — sticky on desktop */}
        <aside className="lg:col-span-3">
          <div className="space-y-3 lg:sticky lg:top-16">
          <div className="ref-card-static overflow-hidden">
            <div className="flex items-center justify-between border-b-[1.5px] border-[var(--ink)] bg-[var(--ink)] px-3 py-2 text-white">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider">
                <Terminal className="h-3 w-3 text-[#39ff88]" />
                CONSOLE
              </span>
              <span className="font-mono text-[9px] text-white/50">v0.1</span>
            </div>
            <nav className="flex flex-row flex-wrap gap-1.5 p-2 lg:flex-col" aria-label="Console sections">
              {NAV.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                const count =
                  item.id === 'transfers'
                    ? transfers.length > 0
                      ? String(transfers.length)
                      : undefined
                    : item.id === 'files'
                      ? myFiles.length > 0
                        ? String(myFiles.length)
                        : undefined
                      : item.count;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex items-center gap-2 border-[1.5px] px-2.5 py-1.5 text-left font-mono text-[11px] font-bold tracking-wide transition ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[#ffe478]'
                        : 'border-transparent text-[var(--ink)] hover:border-[var(--ink)] hover:bg-[#fff6cf]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                    {count && (
                      <span
                        className={`ml-auto px-1 text-[9px] font-bold ${
                          active ? 'bg-[#39ff88] text-[var(--ink)]' : 'bg-[#f1efe6] text-[var(--ink-muted)]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Local save/seed location card */}
          <div className="ref-card-static space-y-2 p-3">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              <span>Local Save Folder</span>
              <span
                className={`border border-[var(--ink)] px-1.5 py-0.5 text-[9px] ${
                  saveLocation && saveLocationGranted
                    ? 'bg-[#a8e8c6] text-[var(--ink)]'
                    : 'bg-[#ffb3c1] text-[var(--ink)]'
                }`}
              >
                {saveLocationLoading
                  ? '...'
                  : saveLocation && saveLocationGranted
                    ? 'Ready'
                    : 'Needed'}
              </span>
            </div>
            <div className="flex items-center gap-2 border-[1.5px] border-[var(--ink)] bg-[#faf9f5] px-2.5 py-1.5 font-mono text-[10px]">
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-bold">
                {saveLocationLoading
                  ? 'Checking…'
                  : saveLocation
                    ? saveLocation.name
                    : 'Not selected'}
              </span>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void (saveLocation && !saveLocationGranted
                    ? regrantSaveLocation()
                    : chooseSaveLocation())
                }
                className="ref-btn-light flex-1 px-2 py-1 font-mono text-[10px] font-bold"
              >
                {saveLocation
                  ? saveLocationGranted
                    ? 'Change'
                    : 'Re-grant'
                  : 'Select'}
              </button>
              {saveLocation && (
                <button
                  type="button"
                  onClick={() => void clearSaveLocation()}
                  className="ref-btn-light px-2 py-1 font-mono text-[10px] font-bold hover:bg-[#ffb3c1]"
                >
                  Clear
                </button>
              )}
            </div>
            {saveLocation && saveLocationGranted && (
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="ref-btn-light w-full px-2 py-1 font-mono text-[10px] font-bold hover:bg-[#a4d4f7]"
              >
                Manage Files Inside →
              </button>
            )}
          </div>

          {/* Node snapshot mini card */}
          <div className="ref-card-dark space-y-3 p-3.5">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-white/50">
              <span>Node Health</span>
              <span className={healthPct === 100 ? 'text-[#39ff88]' : 'text-[#ffe478]'}>
                {healthPct}%
              </span>
            </div>
            <div className="h-2 border border-white/20 bg-black/40">
              <div
                className="h-full bg-[#39ff88] transition-all"
                style={{ width: `${healthPct}%` }}
              />
            </div>
            <div className="space-y-1.5 font-mono text-[10px] text-white/70">
              <div className="flex justify-between">
                <span>WebRTC</span>
                <span className={caps.webrtc ? 'text-[#39ff88]' : 'text-[#ffb3c1]'}>
                  {caps.webrtc ? 'READY' : 'MISSING'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>FS Access</span>
                <span className={caps.fsAccess ? 'text-[#39ff88]' : 'text-[#ffe478]'}>
                  {caps.fsAccess ? 'READY' : 'FALLBACK'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Save Folder</span>
                <span
                  className={
                    saveLocation && saveLocationGranted
                      ? 'text-[#39ff88]'
                      : 'text-[#ffe478]'
                  }
                >
                  {saveLocation && saveLocationGranted ? 'GRANTED' : 'NEEDED'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Gossip</span>
                <span className={networkPeers > 0 ? 'text-[#39ff88]' : 'text-[#ffe478]'}>
                  {networkPeers} PEER{networkPeers === 1 ? '' : 'S'}
                </span>
              </div>
            </div>
          </div>
          </div>
        </aside>

        {/* Main console content */}
        <div className="space-y-6 lg:col-span-9">
          {tab === 'overview' && (
            <>
              {/* Stat cards */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {liveStats.map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className={`ref-tape ${stat.bg} border-[1.5px] border-[var(--ink)] p-4 shadow-[3px_3px_0px_#171717]`}
                    >
                      <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase tracking-wider">
                        <span>{stat.label}</span>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="mt-1 font-display text-2xl font-bold">{stat.value}</div>
                      <div className="mt-0.5 font-mono text-[9px] text-[var(--ink-soft)]">{stat.hint}</div>
                    </div>
                  );
                })}
              </div>

              {/* Active transfers panel */}
              <section className="ref-card-static">
                <div className="flex items-center justify-between border-b-[1.5px] border-[var(--ink)] bg-[#fff6cf] px-4 py-2.5">
                  <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold">
                    <Activity className="h-4 w-4" />
                    Active Transfers ({transfers.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('transfers')}
                    className="font-mono text-[10px] font-bold underline underline-offset-2 hover:text-[#2563eb]"
                  >
                    VIEW ALL
                  </button>
                </div>
                <div className="divide-y divide-[var(--paper-line)]">
                  {transfers.length === 0 ? (
                    <div className="space-y-2 px-4 py-8 text-center">
                      <p className="font-mono text-xs text-[var(--ink-muted)]">
                        No active downloads or seeds in this tab yet.
                      </p>
                      <Link
                        href="/swarm"
                        className="ref-btn-yellow inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                      >
                        <Radio className="h-3 w-3" />
                        <span>Browse Swarm</span>
                      </Link>
                    </div>
                  ) : (
                    transfers.slice(0, 3).map((t) => {
                      const pct = Math.round(t.progress * 100);
                      const accent =
                        t.state === 'seeding' || t.state === 'done'
                          ? 'bg-[#a8e8c6]'
                          : t.state === 'paused'
                            ? 'bg-[#ffe478]'
                            : t.state === 'error'
                              ? 'bg-[#ffb3c1]'
                              : 'bg-[#a4d4f7]';
                      return (
                        <div key={t.infohash} className="space-y-2 px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                href={`/torrent/?ih=${encodeURIComponent(t.infohash)}&m=${encodeURIComponent(t.magnetURI)}`}
                                className="block truncate font-mono text-xs font-bold hover:text-[#2563eb]"
                              >
                                {t.name}
                              </Link>
                              <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                                {formatBytes(t.totalSize)} · {t.numPeers} peers ·{' '}
                                {formatSpeed(t.downloadSpeed)} down / {formatSpeed(t.uploadSpeed)} up
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`border border-[var(--ink)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${statusStyle(
                                  t.state
                                )}`}
                              >
                                {t.state}
                              </span>
                              <button
                                type="button"
                                onClick={() => togglePauseTransfer(t.infohash)}
                                className="flex h-7 w-7 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[var(--paper-alt)]"
                                aria-label={`${t.state === 'paused' ? 'Resume' : 'Pause'} ${t.name}`}
                                title={t.state === 'paused' ? 'Resume' : 'Pause'}
                              >
                                {t.state === 'paused' ? (
                                  <Play className="h-3 w-3" />
                                ) : (
                                  <Pause className="h-3 w-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!window.confirm(`Stop "${t.name}" and release its pieces?`)) return;
                                  void stopTransfer(t.infohash).then(() =>
                                    pushToast(`Stopped "${t.name}"`, 'info')
                                  );
                                }}
                                className="flex h-7 w-7 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                                aria-label={`Stop ${t.name}`}
                                title="Stop"
                              >
                                <Square className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          <div className="h-2.5 overflow-hidden border-[1.5px] border-[var(--ink)] bg-white">
                            <div className={`h-full ${accent}`} style={{ width: `${pct}%` }} />
                          </div>
                          <div className="flex justify-between font-mono text-[10px] text-[var(--ink-muted)]">
                            <span>{pct}% complete</span>
                            <span className="truncate pl-2">
                              {truncateHash(t.infohash, 8, 6)}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {/* Activity feed */}
                <section className="ref-card-static">
                  <div className="flex items-center justify-between border-b-[1.5px] border-[var(--ink)] bg-[#a4d4f7] px-4 py-2.5">
                    <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold">
                      <Terminal className="h-4 w-4" />
                      Activity Log
                    </h2>
                    <span className="font-mono text-[9px] font-bold uppercase">LIVE</span>
                  </div>
                  <div className="space-y-2 p-4 font-mono text-[11px]">
                    {activityLines.map((line, index) => (
                      <div key={`${line.time}-${index}`} className="flex items-start gap-2">
                        <span className="shrink-0 text-[var(--ink-muted)]">{line.time}</span>
                        <span className={line.tone}>{line.text}</span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Storage + session card */}
                <section className="ref-card-dark space-y-4 p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="inline-flex items-center gap-2 font-display text-xl font-bold">
                      <Gauge className="h-4 w-4 text-[#39ff88]" />
                      Session Overview
                    </h2>
                    <span className="border border-[#39ff88] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#39ff88]">
                      LIVE
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-white/65">
                        <span>Local library indexed</span>
                        <span>
                          {myFiles.length} entr{myFiles.length === 1 ? 'y' : 'ies'} ·{' '}
                          {formatBytes(myFilesBytes)}
                        </span>
                      </div>
                      <div className="h-2.5 border border-white/25 bg-black/50">
                        <div
                          className="h-full bg-[#39ff88] transition-all"
                          style={{ width: `${Math.min(100, myFiles.length * 10)}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-white/65">
                        <span>Session uptime</span>
                        <span>{formatUptime(uptimeSec)}</span>
                      </div>
                      <div className="h-2.5 border border-white/25 bg-black/50">
                        <div
                          className="h-full bg-[#ffe478] transition-all"
                          style={{ width: `${((uptimeSec % 3600) / 3600) * 100}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-white/65">
                        <span>Seeding ratio</span>
                        <span>{ratio.toFixed(2)}</span>
                      </div>
                      <div className="h-2.5 border border-white/25 bg-black/50">
                        <div
                          className="h-full bg-[#a4d4f7] transition-all"
                          style={{ width: `${Math.min(100, ratio * 50)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-white/45">DOWN</div>
                      <div className="mt-0.5 text-sm font-bold text-[#39ff88]">
                        {formatSpeed(totalDown)}
                      </div>
                    </div>
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-white/45">UP</div>
                      <div className="mt-0.5 text-sm font-bold text-[#ffe478]">
                        {formatSpeed(totalUp)}
                      </div>
                    </div>
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-white/45">PEERS</div>
                      <div className="mt-0.5 text-sm font-bold text-white">{totalPeers}</div>
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}

          {tab === 'transfers' && <TransfersPage />}

          {tab === 'files' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-3xl font-bold">MY FILES</h2>
                  <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Upload files or folders to hash, seed, and announce them to the swarm. Configure
                    title, category, visibility, and trackers before publishing.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={handlePickFiles}
                    className="hidden"
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    multiple
                    webkitdirectory=""
                    onChange={handlePickFolder}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => void handleUploadFilesClick()}
                    className="ref-btn-yellow inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <HardDrive className="h-3.5 w-3.5" />
                    <span>{uploading ? 'Uploading…' : 'Upload Files'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => void handleUploadFolderClick()}
                    className="ref-btn-yellow inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>{uploading ? 'Uploading…' : 'Upload Folder'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => openAddSourceModal('url')}
                    className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#171717] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Add URL</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => openAddSourceModal('infohash')}
                    className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#171717] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Hash className="h-3.5 w-3.5" />
                    <span>Add Info Hash</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => openAddSourceModal('magnet')}
                    className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#171717] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Magnet className="h-3.5 w-3.5" />
                    <span>Add Magnet</span>
                  </button>
                </div>
              </div>

              {uploadResult && (
                <section className="space-y-3 border-[1.5px] border-[var(--ink)] bg-[#fff6cf] p-4 shadow-[4px_4px_0px_#171717]">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="inline-flex items-center gap-1.5 border border-[var(--ink)] bg-white px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider">
                        {uploadResult.visibility === 'public' ? (
                          <>
                            <Radio className="h-3 w-3 text-[#16a34a]" />
                            <span>Announced &amp; Seeding Live</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3 text-[#6d28d9]" />
                            <span>Private Unlisted Link Ready</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 font-display text-2xl font-bold">{uploadResult.name}</h3>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {uploadResult.fileCount} file{uploadResult.fileCount === 1 ? '' : 's'} ·{' '}
                        {uploadResult.infohash}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUploadResult(null)}
                      className="flex h-7 w-7 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                      aria-label="Dismiss upload result"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      readOnly
                      value={uploadResult.shareLink}
                      className="flex-1 border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-[10px] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void copyUploadValue(uploadResult.shareLink, 'share link')}
                      className="ref-btn-dark inline-flex items-center justify-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                    >
                      <Link2 className="h-3 w-3" />
                      <span>Copy Link</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyUploadValue(uploadResult.magnetURI, 'magnet URI')}
                      className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                    >
                      <span>Copy Magnet</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadUploadTorrent}
                      className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                    >
                      <Download className="h-3 w-3" />
                      <span>Download .torrent</span>
                    </button>
                    <Link
                      href={`/torrent/?ih=${encodeURIComponent(uploadResult.infohash)}&m=${encodeURIComponent(uploadResult.magnetURI)}`}
                      className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                    >
                      <span>Open Torrent</span>
                    </Link>
                  </div>

                  <p className="font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
                    {uploadResult.visibility === 'public'
                      ? 'This torrent is announced over WebRTC gossip to connected FTorrent peers and appears live in the Community Feed. Keep this tab open to continue seeding.'
                      : 'Unlisted — never added to the Community Feed. Share the link or magnet URI only with people you trust; keep this tab open to seed.'}
                  </p>
                </section>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search your files by name or type…"
                  className="w-full border-[1.5px] border-[var(--ink)] bg-white py-2 pl-9 pr-3 font-mono text-xs shadow-[2px_2px_0px_#171717] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
              </div>

              <div className="ref-card-static overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left font-mono text-[11px]">
                  <thead>
                    <tr className="border-b-[1.5px] border-[var(--ink)] bg-[#fff6cf] text-[10px] uppercase tracking-wider">
                      <th className="px-4 py-2.5 font-bold">Name</th>
                      <th className="px-3 py-2.5 font-bold">Size</th>
                      <th className="px-3 py-2.5 font-bold">Visibility</th>
                      <th className="px-3 py-2.5 font-bold">Status</th>
                      <th className="px-3 py-2.5 text-right font-bold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {libraryLoading ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                          Loading library…
                        </td>
                      </tr>
                    ) : filteredFiles.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                          {myFiles.length === 0
                            ? 'No files or folders yet. Upload files/folders or add by URL, info hash, or magnet.'
                            : `No files match “${query}”.`}
                        </td>
                      </tr>
                    ) : (
                      filteredFiles.map((file) => {
                        const isFolder = file.kind === 'folder';
                        return (
                        <tr key={file.id} className="border-b border-[var(--paper-line)] last:border-b-0">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-[var(--ink)] bg-[#f1efe6]">
                                {isFolder ? (
                                  <FolderOpen className="h-3 w-3" />
                                ) : file.visibility === 'private' ? (
                                  <Lock className="h-3 w-3" />
                                ) : (
                                  <HardDrive className="h-3 w-3" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="truncate font-bold">{file.name}</div>
                                <div className="text-[9px] text-[var(--ink-muted)]">
                                  {isFolder && file.fileCount
                                    ? `FOLDER · ${file.fileCount} file${file.fileCount === 1 ? '' : 's'}`
                                    : file.type}
                                  {file.infohash ? ` · ${file.infohash.slice(0, 8)}…${file.infohash.slice(-4)}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-[var(--ink-soft)]">{formatBytes(file.size)}</td>
                          <td className="px-3 py-3">
                            <span
                              className={`border border-[var(--ink)] px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                file.visibility === 'private' ? 'bg-[#d6c8ff]' : 'bg-[#a8e8c6]'
                              }`}
                            >
                              {file.visibility}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`border border-[var(--ink)] px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusStyle(
                                file.status
                              )}`}
                            >
                              {file.status}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              {file.infohash ? (
                                <Link
                                  href={`/torrent/?ih=${encodeURIComponent(file.infohash)}${
                                    file.magnetURI
                                      ? `&m=${encodeURIComponent(file.magnetURI)}`
                                      : ''
                                  }`}
                                  className="inline-flex items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 text-[10px] font-bold hover:bg-[#a4d4f7]"
                                  aria-label={`View details for ${file.name}`}
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>View</span>
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  className="inline-flex items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 text-[10px] font-bold opacity-40"
                                  title="Upload or share this file to the swarm to view details"
                                  aria-label={`View details for ${file.name} (not available yet)`}
                                >
                                  <Eye className="h-3 w-3" />
                                  <span>View</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditFileModal(file)}
                                className="inline-flex items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 text-[10px] font-bold hover:bg-[#fff6cf]"
                                aria-label={`Edit ${file.name}`}
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteFileTarget(file)}
                                className="inline-flex items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 text-[10px] font-bold hover:bg-[#ffb3c1]"
                                aria-label={`Delete ${file.name}`}
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'network' && (
            <section className="space-y-5">
              <div>
                <h2 className="font-display text-3xl font-bold">NETWORK</h2>
                <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Live WebRTC gossip mesh, tracker scrape results, and active swarm peers.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div
                  className={`ref-tape border-[1.5px] border-[var(--ink)] p-4 shadow-[3px_3px_0px_#171717] ${
                    caps.webrtc ? 'bg-[#a8e8c6]' : 'bg-[#ffb3c1]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase">
                    <span>WebRTC</span>
                    <Wifi className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold">
                    {caps.webrtc ? 'Connected' : 'Unavailable'}
                  </div>
                  <div className="mt-0.5 font-mono text-[9px] text-[var(--ink-soft)]">
                    {networkPeers} gossip peer{networkPeers === 1 ? '' : 's'} · {totalPeers} swarm peer
                    {totalPeers === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] p-4 shadow-[3px_3px_0px_#171717]">
                  <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase">
                    <span>WSS Trackers</span>
                    <Network className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold">
                    {onlineTrackers} / {DEFAULT_WSS_TRACKERS.length}
                  </div>
                  <div className="mt-0.5 font-mono text-[9px] text-[var(--ink-soft)]">
                    {trackedHashes.length > 0
                      ? `${trackedHashes.length} infohash${trackedHashes.length === 1 ? '' : 'es'} probed`
                      : 'No scrape run yet'}
                  </div>
                </div>
                <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#ffe478] p-4 shadow-[3px_3px_0px_#171717]">
                  <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase">
                    <span>Gossip Mesh</span>
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold">{networkPeers}</div>
                  <div className="mt-0.5 font-mono text-[9px] text-[var(--ink-soft)]">
                    {entries.length} feed entr{entries.length === 1 ? 'y' : 'ies'} synced
                  </div>
                </div>
              </div>

              <div className="ref-card-static">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-[var(--ink)] bg-[#fff6cf] px-4 py-2.5">
                  <h3 className="inline-flex items-center gap-2 font-display text-xl font-bold">
                    <Radio className="h-4 w-4" />
                    WebSocket Trackers
                  </h3>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[9px] font-bold uppercase text-[var(--ink-muted)]">
                      {DEFAULT_WSS_TRACKERS.length} configured
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleScrapeNow()}
                      disabled={isScraping || trackedHashes.length === 0}
                      className="ref-btn-dark inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <RefreshCw className={`h-3 w-3 ${isScraping ? 'animate-spin' : ''}`} />
                      <span>{isScraping ? 'Scraping…' : 'Scrape Now'}</span>
                    </button>
                  </div>
                </div>
                <div className="divide-y divide-[var(--paper-line)]">
                  {trackerStatuses.map((tracker) => (
                    <div
                      key={tracker.url}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full border border-[var(--ink)] ${
                            tracker.status === 'online'
                              ? 'bg-[#22c55e]'
                              : tracker.status === 'idle'
                                ? 'bg-[#f59e0b]'
                                : 'bg-[#ef4444]'
                          }`}
                        />
                        <span className="truncate">{tracker.url}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-[var(--ink-muted)]">
                        <span>
                          {tracker.probes > 0
                            ? `${tracker.seeders} seeders · ${tracker.leechers} leechers`
                            : 'not probed'}
                        </span>
                        <span
                          className={`border border-[var(--ink)] px-1.5 py-0.5 font-bold uppercase ${statusStyle(
                            tracker.status
                          )}`}
                        >
                          {tracker.status === 'online'
                            ? `online (${tracker.ok}/${tracker.probes})`
                            : tracker.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                {trackedHashes.length === 0 && (
                  <p className="border-t border-[var(--paper-line)] px-4 py-3 font-mono text-[10px] text-[var(--ink-muted)]">
                    Tracker status probes the latest scraped feed entries. Add or sync a torrent in
                    the Community Feed to populate scrape results.
                  </p>
                )}
              </div>

              <div className="ref-card-static p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-2 font-display text-xl font-bold">
                    <Users className="h-4 w-4" />
                    Active Swarms ({transfers.length})
                  </h3>
                  <Link
                    href="/swarm"
                    className="font-mono text-[10px] font-bold underline underline-offset-2 hover:text-[#2563eb]"
                  >
                    Explore Swarm →
                  </Link>
                </div>
                {transfers.length === 0 ? (
                  <p className="border-[1.5px] border-dashed border-[var(--ink)]/30 bg-[#faf9f5] px-4 py-6 text-center font-mono text-[11px] text-[var(--ink-muted)]">
                    No active swarms in this tab. Contribute from the Community Feed to download,
                    auto-save, and seed and see live peers here.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {transfers.map((t) => (
                      <div
                        key={t.infohash}
                        className="flex items-center justify-between gap-3 border-[1.5px] border-[var(--ink)] bg-[#faf9f5] px-3 py-2.5 font-mono text-[10px]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-bold">{t.name}</div>
                          <div className="truncate text-[var(--ink-muted)]">
                            {truncateHash(t.infohash, 8, 6)} · {t.state}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-bold">{t.numPeers} peer{t.numPeers === 1 ? '' : 's'}</div>
                          <div className="text-[var(--ink-muted)]">
                            ↓ {formatSpeed(t.downloadSpeed)} · ↑ {formatSpeed(t.uploadSpeed)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {tab === 'settings' && (
            <section className="space-y-5">
              <div>
                <h2 className="font-display text-3xl font-bold">CONSOLE SETTINGS</h2>
                <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Live node configuration and maintenance actions for this browser tab.
                </p>
              </div>

              <div className="ref-card-static space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#ffe478]">
                      <FolderOpen className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-mono text-xs font-bold">Default Save &amp; Seed Location</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        Local folder for downloading, seeding, contributing, and managing files
                        under <code className="font-bold text-[var(--ink)]">&lt;infohash&gt;/</code>.
                        Every download requires this folder and keeps seeding automatically once
                        complete. Suggested name: {DEFAULT_SAVE_LOCATION_NAME}.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`border-[1.5px] border-[var(--ink)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0px_#171717] ${
                      saveLocation && saveLocationGranted ? 'bg-[#a8e8c6]' : 'bg-[#ffb3c1]'
                    }`}
                  >
                    {saveLocationLoading
                      ? 'checking'
                      : saveLocation && saveLocationGranted
                        ? 'granted'
                        : saveLocation
                          ? 'permission needed'
                          : 'not selected'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-[1.5px] border-[var(--ink)] bg-[#faf9f5] px-3 py-2 font-mono text-[11px]">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <HardDrive className="h-3.5 w-3.5" />
                    {saveLocation ? saveLocation.name : `No folder selected (default: ${DEFAULT_SAVE_LOCATION_NAME})`}
                  </span>
                  {saveLocation && (
                    <span className="text-[10px] text-[var(--ink-muted)]">
                      Granted {new Date(saveLocation.grantedAt).toLocaleString()}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void (saveLocation && !saveLocationGranted
                        ? regrantSaveLocation()
                        : chooseSaveLocation())
                    }
                    className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>
                      {saveLocation
                        ? saveLocationGranted
                          ? 'Change Folder'
                          : 'Re-grant Access'
                        : 'Choose Folder'}
                    </span>
                  </button>
                  {saveLocation && (
                    <button
                      type="button"
                      onClick={() => void clearSaveLocation()}
                      className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Clear Location</span>
                    </button>
                  )}
                </div>

                <SaveFolderManager />
              </div>

              <div className="ref-card-static divide-y divide-[var(--paper-line)]">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#d6c8ff]">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-mono text-xs font-bold">Blacklist Protection</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        {blacklist
                          ? `${blacklist.document.entries.length} blocked infohash${blacklist.document.entries.length === 1 ? '' : 'es'} · mode: ${blacklist.mode}`
                          : 'Blacklist not loaded yet'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRefreshBlacklist()}
                    disabled={blacklistLoading}
                    className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RefreshCw className={`h-3 w-3 ${blacklistLoading ? 'animate-spin' : ''}`} />
                    <span>{blacklistLoading ? 'Syncing…' : 'Refresh'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#a4d4f7]">
                      <Network className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-mono text-xs font-bold">Tracker Scraping</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        {trackedHashes.length} infohash{trackedHashes.length === 1 ? '' : 'es'} in
                        feed · {onlineTrackers}/{DEFAULT_WSS_TRACKERS.length} trackers responding
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleScrapeNow()}
                    disabled={isScraping || trackedHashes.length === 0}
                    className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RefreshCw className={`h-3 w-3 ${isScraping ? 'animate-spin' : ''}`} />
                    <span>{isScraping ? 'Scraping…' : 'Scrape Now'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#a8e8c6]">
                      <Radio className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-mono text-xs font-bold">Community Feed Sync</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        {entries.length} feed entr{entries.length === 1 ? 'y' : 'ies'} ·{' '}
                        {networkPeers} gossip peer{networkPeers === 1 ? '' : 's'} online
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRefreshFeed()}
                    disabled={isLoadingFeed}
                    className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <RefreshCw className={`h-3 w-3 ${isLoadingFeed ? 'animate-spin' : ''}`} />
                    <span>{isLoadingFeed ? 'Refreshing…' : 'Refresh Feed'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#ffe478]">
                      <Cpu className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-mono text-xs font-bold">Browser Capabilities</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        WebRTC {caps.webrtc ? 'ready' : 'missing'} · FS Access{' '}
                        {caps.fsAccess ? 'ready' : 'unsupported'} · Save-folder gate{' '}
                        {REQUIRE_SAVE_LOCATION ? 'enabled' : 'disabled'}
                      </div>
                    </div>
                  </div>
                  <span className="border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1 font-mono text-[10px] font-bold shadow-[2px_2px_0px_#171717]">
                    {caps.webrtc && caps.fsAccess ? 'All available' : 'Limited'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] bg-[#fff6cf] px-4 py-3 font-mono text-[11px] shadow-[3px_3px_0px_#171717]">
                <Cpu className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Console panels are wired to live browser state. Transfer limits are not throttled —
                  WebTorrent uses the browser connection defaults.
                </span>
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t-[1.5px] border-dashed border-[var(--ink)]/25 pt-4 font-mono text-[10px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#16a34a]" />
              Overview, transfers, My Files, network, and settings are all wired to live browser state.
            </span>
            <Link href="/swarm" className="font-bold text-[var(--ink)] underline underline-offset-2 hover:text-[#2563eb]">
              Go to Swarm →
            </Link>
          </div>
        </div>
      </div>

      {/* MY FILES create/edit modal */}
      {fileModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#171717]/55 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="file-modal-title"
        >
          <form
            onSubmit={(e) => void submitFileForm(e)}
            className="my-auto w-full max-w-md space-y-4 border-[1.5px] border-[var(--ink)] bg-white p-5 shadow-[6px_6px_0px_#171717]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--ink-muted)]">
                  My Files
                </div>
                <h2 id="file-modal-title" className="font-display text-2xl font-bold">
                  Edit Entry
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFileModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Name
              <input
                type="text"
                required
                value={fileForm.name}
                onChange={(e) => setFileForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="example.zip"
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal normal-case focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
                Size (MB)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={fileForm.sizeMB}
                  onChange={(e) => setFileForm((f) => ({ ...f, sizeMB: e.target.value }))}
                  placeholder="0"
                  className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
                />
              </label>
              <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
                Type
                <select
                  value={fileForm.type}
                  onChange={(e) => setFileForm((f) => ({ ...f, type: e.target.value }))}
                  className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
                >
                  {FILE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
                Visibility
                <select
                  value={fileForm.visibility}
                  onChange={(e) =>
                    setFileForm((f) => ({
                      ...f,
                      visibility: e.target.value as TorrentVisibility,
                    }))
                  }
                  className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
                >
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </label>
              <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
                Status
                <select
                  value={fileForm.status}
                  onChange={(e) =>
                    setFileForm((f) => ({ ...f, status: e.target.value as MyFileStatus }))
                  }
                  className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
                >
                  {FILE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Kind
              <select
                value={fileForm.kind}
                onChange={(e) =>
                  setFileForm((f) => ({
                    ...f,
                    kind: e.target.value as 'file' | 'folder',
                  }))
                }
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
              >
                <option value="file">File</option>
                <option value="folder">Folder</option>
              </select>
            </label>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFileModalOpen(false)}
                className="ref-btn-light px-3 py-1.5 font-mono text-[11px] font-bold uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="ref-btn-dark px-4 py-1.5 font-mono text-[11px] font-bold uppercase"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MY FILES delete confirmation modal */}
      {deleteFileTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/55 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-file-modal-title"
        >
          <div className="w-full max-w-sm space-y-4 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[6px_6px_0px_#171717]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Trash2 className="h-5 w-5 text-[#e53950]" />
                <h2 id="delete-file-modal-title" className="font-display text-xl font-bold">
                  Delete from My Files?
                </h2>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingFileId)}
                onClick={() => setDeleteFileTarget(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1] disabled:opacity-45"
                aria-label="Close delete confirmation"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
              Remove{' '}
              <strong className="break-all text-[var(--ink)]">{deleteFileTarget.name}</strong> (
              {formatBytes(deleteFileTarget.size)})? This also stops seeding, removes its local
              feed/publish record, and clears its saved file handle so it will not reappear after
              reload.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingFileId)}
                onClick={() => setDeleteFileTarget(null)}
                className="ref-btn-light px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingFileId)}
                onClick={() => void confirmDeleteFile()}
                className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase disabled:opacity-45"
              >
                {deletingFileId ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                <span>{deletingFileId ? 'Deleting…' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload & publish modal */}
      {pendingUpload && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#171717]/55 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-modal-title"
        >
          <form
            onSubmit={(e) => void submitUpload(e)}
            className="my-auto w-full max-w-lg space-y-4 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[6px_6px_0px_#171717]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--ink-muted)]">
                  My Files · Upload
                </div>
                <h2 id="upload-modal-title" className="font-display text-2xl font-bold">
                  Publish Torrent
                </h2>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setPendingUpload(null)}
                className="flex h-8 w-8 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1] disabled:opacity-45"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-[1.5px] border-[var(--ink)] bg-white p-3 font-mono">
              <div className="truncate text-xs font-bold">{pendingUpload.name}</div>
              <div className="mt-0.5 text-[10px] text-[var(--ink-muted)]">
                {pendingUpload.files.length} file
                {pendingUpload.files.length === 1 ? '' : 's'} ·{' '}
                {formatBytes(pendingUpload.totalSize)} ·{' '}
                {pendingUpload.viaFsAccess
                  ? 'Zero-copy handle linked (resumable)'
                  : 'In-session only (re-upload after reload)'}
              </div>
            </div>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Torrent Title
              <input
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g., Linux-ISO-Bundle"
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal normal-case focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
                Category
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value as TorrentCategory)}
                  className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
                >
                  {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
                Visibility
                <select
                  value={uploadVisibility}
                  onChange={(e) =>
                    setUploadVisibility(e.target.value as TorrentVisibility)
                  }
                  className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
                >
                  <option value="public">Public — announce to swarm</option>
                  <option value="private">Private — unlisted share link</option>
                </select>
              </label>
            </div>

            <p className="font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
              {uploadVisibility === 'public'
                ? 'Public torrents are checked against the blacklist, announced live over WebRTC gossip, and listed in the Community Feed.'
                : 'Private torrents are never added to the Community Feed. They are reachable only via their encoded share link or magnet URI.'}
            </p>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Description (optional)
              <textarea
                rows={2}
                value={uploadDescription}
                onChange={(e) => setUploadDescription(e.target.value)}
                placeholder="Brief note, checksum hint, or license info…"
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal normal-case focus:outline-none"
              />
            </label>

            <div className="space-y-2 font-mono text-[10px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wider">
                  WebSocket Trackers (WSS only)
                </span>
                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase text-[var(--ink-muted)]">
                  <Lock className="h-3 w-3" />
                  Defaults locked
                </span>
              </div>

              <div className="space-y-1 border-[1.5px] border-[var(--ink)] bg-white p-2">
                {DEFAULT_WSS_TRACKERS.map((tracker) => (
                  <div
                    key={tracker}
                    className="flex items-center gap-2 px-1 py-0.5 text-[10px] text-[var(--ink-soft)]"
                  >
                    <Lock className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
                    <code className="truncate font-bold text-[var(--ink)]" title={tracker}>
                      {tracker}
                    </code>
                    <span className="ml-auto shrink-0 text-[9px] font-bold uppercase text-[var(--ink-muted)]">
                      Default
                    </span>
                  </div>
                ))}
                {extraTrackers.map((tracker) => (
                  <div
                    key={tracker}
                    className="flex items-center gap-2 border-t border-dashed border-[var(--ink)]/20 px-1 py-0.5 text-[10px]"
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#16a34a]" />
                    <code className="truncate text-[var(--ink)]" title={tracker}>
                      {tracker}
                    </code>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => removeUploadTracker(tracker)}
                      className="ml-auto flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--ink)] bg-white hover:bg-[#ffb3c1] disabled:opacity-40"
                      aria-label={`Remove tracker ${tracker}`}
                      title="Remove tracker"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={trackerInput}
                  disabled={uploading}
                  onChange={(e) => {
                    setTrackerInput(e.target.value);
                    if (trackerError) setTrackerError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addUploadTracker();
                    }
                  }}
                  placeholder="Add another wss://tracker.example.com"
                  className="min-w-0 flex-1 border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-[10px] normal-case focus:outline-none disabled:opacity-45"
                />
                <button
                  type="button"
                  disabled={uploading || !trackerInput.trim()}
                  onClick={addUploadTracker}
                  className="ref-btn-light inline-flex shrink-0 items-center gap-1 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add</span>
                </button>
              </div>

              {trackerError && (
                <p className="font-mono text-[10px] font-bold text-[#e53950]">{trackerError}</p>
              )}
              <p className="text-[9px] leading-relaxed text-[var(--ink-muted)]">
                Default trackers are fixed for reliable discovery. Add extra WSS trackers if you
                want this torrent announced on additional WebRTC trackers.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t-[1.5px] border-dashed border-[var(--ink)]/30 pt-3">
              <span className="max-w-[230px] font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
                Hashing happens locally in your browser. Keep this tab open while seeding.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setPendingUpload(null)}
                  className="ref-btn-light px-3 py-1.5 font-mono text-[11px] font-bold uppercase disabled:opacity-45"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="ref-btn-dark inline-flex items-center gap-1.5 px-4 py-1.5 font-mono text-[11px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Hashing &amp; Seeding…</span>
                    </>
                  ) : (
                    <span>
                      {uploadVisibility === 'public'
                        ? 'Check Blacklist & Announce'
                        : 'Create Private Link'}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MY FILES add by URL / info hash / magnet modal */}
      {addSourceMode && activeAddMeta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#171717]/55 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-source-modal-title"
        >
          <form
            onSubmit={(e) => void submitAddSource(e)}
            className="my-auto w-full max-w-lg space-y-4 border-[1.5px] border-[var(--ink)] bg-white p-5 shadow-[6px_6px_0px_#171717]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--ink-muted)]">
                  My Files · Add
                </div>
                <h2 id="add-source-modal-title" className="font-display text-2xl font-bold">
                  {activeAddMeta.title}
                </h2>
              </div>
              <button
                type="button"
                disabled={addVerifying || addSaving}
                onClick={closeAddSourceModal}
                className="flex h-8 w-8 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1] disabled:opacity-45"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              {activeAddMeta.fieldLabel}
              <input
                type="text"
                value={addInput}
                disabled={addVerifying || addSaving}
                onChange={(e) => {
                  setAddInput(e.target.value);
                  setVerifiedAdd(null);
                  if (addError) setAddError(null);
                }}
                placeholder={activeAddMeta.placeholder}
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal normal-case focus:outline-none disabled:opacity-45"
              />
            </label>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Visibility
              <select
                value={addVisibility}
                disabled={addVerifying || addSaving}
                onChange={(e) => setAddVisibility(e.target.value as TorrentVisibility)}
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none disabled:opacity-45"
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </label>

            <p className="font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
              {activeAddMeta.hint}
            </p>

            {addError && (
              <p className="border-[1.5px] border-[var(--ink)] bg-[#ffb3c1] px-3 py-2 font-mono text-[10px] font-bold">
                {addError}
              </p>
            )}

            {verifiedAdd && (
              <div className="space-y-1.5 border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] p-3 font-mono text-[10px]">
                <div className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Verified — ready to add</span>
                </div>
                <div className="truncate text-xs font-bold">{verifiedAdd.name}</div>
                <div className="text-[var(--ink-soft)]">
                  {formatBytes(verifiedAdd.size)} ·{' '}
                  {verifiedAdd.files.length > 0
                    ? `${verifiedAdd.files.length} file${verifiedAdd.files.length === 1 ? '' : 's'}`
                    : 'Metadata loads when peers connect'}{' '}
                  · {verifiedAdd.source.toUpperCase()}
                </div>
                <div className="break-all text-[9px] text-[var(--ink-soft)]">
                  {verifiedAdd.infohash}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t-[1.5px] border-dashed border-[var(--ink)]/30 pt-3">
              <span className="max-w-[230px] font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
                Inputs are checked for valid format, duplicates, and blacklist hits before adding.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={addVerifying || addSaving}
                  onClick={closeAddSourceModal}
                  className="ref-btn-light px-3 py-1.5 font-mono text-[11px] font-bold uppercase disabled:opacity-45"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={addVerifying || addSaving || !addInput.trim()}
                  onClick={() => void handleVerifyAddSource()}
                  className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {addVerifying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {addVerifying ? 'Verifying…' : verifiedAdd ? 'Re-verify' : 'Verify'}
                  </span>
                </button>
                <button
                  type="submit"
                  disabled={!verifiedAdd || addVerifying || addSaving}
                  className="ref-btn-dark inline-flex items-center gap-1.5 px-4 py-1.5 font-mono text-[11px] font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {addSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>{addSaving ? 'Adding…' : 'Add to My Files'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <SaveLocationModal
        open={needsSaveLocation}
        showHomeLink
        footerNote="The console stays locked behind this prompt until a folder is selected and permission is granted. Choosing the option above returns you to the home page."
      />
    </div>
  );
}
