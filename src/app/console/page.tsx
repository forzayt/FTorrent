'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpToLine,
  Bell,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  FolderOpen,
  FolderPlus,
  Gauge,
  HardDrive,
  LayoutDashboard,
  Lock,
  Network,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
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
import TransfersPage from '@/app/transfers/page';
import { DEFAULT_SAVE_LOCATION_NAME, REQUIRE_SAVE_LOCATION } from '@/lib/constants';
import {
  deleteMyFile,
  deleteMyFolder,
  getAllMyFiles,
  getAllMyFolders,
  saveMyFile,
  saveMyFolder,
} from '@/lib/storage';
import { formatBytes } from '@/lib/format';
import type {
  MyFileRecord,
  MyFileStatus,
  MyFolderRecord,
  TorrentVisibility,
} from '@/types/torrent';

type ConsoleTab = 'overview' | 'transfers' | 'files' | 'folders' | 'network' | 'settings';

const NAV: Array<{ id: ConsoleTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: string }> = [
  { id: 'overview', label: 'OVERVIEW', icon: LayoutDashboard },
  { id: 'transfers', label: 'TRANSFERS', icon: Activity, count: '3' },
  { id: 'files', label: 'MY FILES', icon: HardDrive },
  { id: 'folders', label: 'MY FOLDER', icon: FolderOpen },
  { id: 'network', label: 'NETWORK', icon: Network },
  { id: 'settings', label: 'SETTINGS', icon: Settings },
];

const FILE_TYPES = ['ARCHIVE', 'AUDIO', 'VIDEO', 'SOFTWARE', 'DOCUMENTS', 'DATASET', 'OTHER'];
const FILE_STATUSES: MyFileStatus[] = ['Seeding', 'Idle', 'Active'];

const STATS = [
  {
    label: 'Download Speed',
    value: '4.8 MB/s',
    hint: '+12% vs last min',
    bg: 'bg-[#a4d4f7]',
    icon: ArrowDownToLine,
  },
  {
    label: 'Upload Speed',
    value: '1.2 MB/s',
    hint: 'Seeding 3 torrents',
    bg: 'bg-[#a8e8c6]',
    icon: ArrowUpToLine,
  },
  {
    label: 'Active Peers',
    value: '27',
    hint: '8 direct WebRTC',
    bg: 'bg-[#ffe478]',
    icon: Users,
  },
  {
    label: 'Seeded Data',
    value: '18.6 GB',
    hint: 'Zero bytes copied',
    bg: 'bg-[#f6b3cf]',
    icon: HardDrive,
  },
];

const TRANSFERS = [
  {
    name: 'linux-distro-2026.iso',
    hash: 'a1b2c3d4e5f6…9f8e',
    size: '2.4 GB',
    progress: 72,
    speed: '3.1 MB/s',
    peers: 14,
    status: 'downloading',
    accent: 'bg-[#a4d4f7]',
  },
  {
    name: 'design-assets-pack.zip',
    hash: '7c8d9e0f1a2b…3c4d',
    size: '864 MB',
    progress: 100,
    speed: '0.6 MB/s',
    peers: 9,
    status: 'seeding',
    accent: 'bg-[#a8e8c6]',
  },
  {
    name: 'open-source-docs.tar',
    hash: '4e5f6a7b8c9d…0e1f',
    size: '212 MB',
    progress: 100,
    speed: '0.4 MB/s',
    peers: 4,
    status: 'seeding',
    accent: 'bg-[#ffe478]',
  },
  {
    name: 'archive-backup-2025.7z',
    hash: '9a8b7c6d5e4f…1a2b',
    size: '1.1 GB',
    progress: 38,
    speed: 'Paused',
    peers: 0,
    status: 'paused',
    accent: 'bg-[#f6b3cf]',
  },
];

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
  visibility: TorrentVisibility;
  status: MyFileStatus;
  folderId: string;
}

interface FolderFormState {
  name: string;
  description: string;
  visibility: TorrentVisibility;
}

const EMPTY_FILE_FORM: FileFormState = {
  name: '',
  sizeMB: '',
  type: 'OTHER',
  visibility: 'public',
  status: 'Idle',
  folderId: '',
};

const EMPTY_FOLDER_FORM: FolderFormState = {
  name: '',
  description: '',
  visibility: 'public',
};

const ACTIVITY_LOG = [
  { time: '12:41:08', text: 'Peer connected via WebRTC · 4e5f6a7b', tone: 'text-[#16a34a]' },
  { time: '12:40:52', text: 'Piece verified (256 KB) · design-assets-pack.zip', tone: 'text-[var(--ink-soft)]' },
  { time: '12:39:17', text: 'Tracker scrape OK · 6 WSS trackers responded', tone: 'text-[var(--ink-soft)]' },
  { time: '12:38:44', text: 'New seed request · open-source-docs.tar', tone: 'text-[#2563eb]' },
  { time: '12:37:02', text: 'Folder handle re-granted · zero-copy ready', tone: 'text-[var(--ink-soft)]' },
];

const TRACKERS = [
  { url: 'wss://tracker.openwebtorrent.com', status: 'online', peers: 18, latency: '42 ms' },
  { url: 'wss://tracker.webtorrent.dev', status: 'online', peers: 11, latency: '67 ms' },
  { url: 'wss://tracker.files.fm:7073/announce', status: 'online', peers: 6, latency: '88 ms' },
  { url: 'wss://tracker.btorrent.xyz', status: 'timeout', peers: 0, latency: '—' },
];

function statusStyle(status: string) {
  switch (status) {
    case 'seeding':
    case 'Seeding':
    case 'online':
      return 'bg-[#a8e8c6] text-[var(--ink)]';
    case 'downloading':
    case 'Active':
      return 'bg-[#a4d4f7] text-[var(--ink)]';
    case 'paused':
    case 'Idle':
      return 'bg-[#ffe478] text-[var(--ink)]';
    case 'timeout':
      return 'bg-[#ffb3c1] text-[var(--ink)]';
    default:
      return 'bg-white text-[var(--ink)]';
  }
}

export default function ConsolePage() {
  const {
    transfers,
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

  // Local library (MY FILES + MY FOLDER) persisted in IndexedDB
  const [myFiles, setMyFiles] = useState<MyFileRecord[]>([]);
  const [myFolders, setMyFolders] = useState<MyFolderRecord[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [fileForm, setFileForm] = useState<FileFormState>(EMPTY_FILE_FORM);

  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [folderForm, setFolderForm] = useState<FolderFormState>(EMPTY_FOLDER_FORM);

  const sortFiles = (items: MyFileRecord[]) =>
    [...items].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const sortFolders = (items: MyFolderRecord[]) =>
    [...items].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [files, folders] = await Promise.all([getAllMyFiles(), getAllMyFolders()]);
        if (cancelled) return;
        setMyFiles(sortFiles(files));
        setMyFolders(sortFolders(folders));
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
      requested === 'folders' ||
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

  const filteredFiles = myFiles.filter((f) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const folderName = myFolders.find((folder) => folder.id === f.folderId)?.name || '';
    return (
      f.name.toLowerCase().includes(q) ||
      f.type.toLowerCase().includes(q) ||
      folderName.toLowerCase().includes(q)
    );
  });

  const folderNameById = (id?: string | null) =>
    id ? myFolders.find((folder) => folder.id === id)?.name || '—' : '—';

  // --- MY FILES CRUD ---
  const openNewFileModal = () => {
    setEditingFileId(null);
    setFileForm(EMPTY_FILE_FORM);
    setFileModalOpen(true);
  };

  const openEditFileModal = (file: MyFileRecord) => {
    setEditingFileId(file.id);
    setFileForm({
      name: file.name,
      sizeMB: file.size > 0 ? (file.size / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, '') : '',
      type: file.type,
      visibility: file.visibility,
      status: file.status,
      folderId: file.folderId || '',
    });
    setFileModalOpen(true);
  };

  const submitFileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = fileForm.name.trim();
    if (!name) {
      pushToast('File name is required', 'warn');
      return;
    }
    const sizeMB = Number.parseFloat(fileForm.sizeMB);
    const size = Number.isFinite(sizeMB) && sizeMB > 0 ? Math.round(sizeMB * 1024 * 1024) : 0;
    const now = new Date().toISOString();

    if (editingFileId) {
      const existing = myFiles.find((f) => f.id === editingFileId);
      if (!existing) return;
      const updated: MyFileRecord = {
        ...existing,
        name,
        size,
        type: fileForm.type,
        visibility: fileForm.visibility,
        status: fileForm.status,
        folderId: fileForm.folderId || null,
        updatedAt: now,
      };
      await saveMyFile(updated);
      setMyFiles((prev) => sortFiles(prev.map((f) => (f.id === updated.id ? updated : f))));
      pushToast(`Updated "${name}"`, 'success');
    } else {
      const created: MyFileRecord = {
        id: makeLibraryId(),
        name,
        size,
        type: fileForm.type,
        visibility: fileForm.visibility,
        status: fileForm.status,
        folderId: fileForm.folderId || null,
        createdAt: now,
        updatedAt: now,
      };
      await saveMyFile(created);
      setMyFiles((prev) => sortFiles([...prev, created]));
      pushToast(`Added "${name}" to My Files`, 'success');
    }
    setFileModalOpen(false);
    setEditingFileId(null);
  };

  const handleDeleteFile = async (file: MyFileRecord) => {
    if (!window.confirm(`Remove "${file.name}" from My Files?`)) return;
    await deleteMyFile(file.id);
    setMyFiles((prev) => prev.filter((f) => f.id !== file.id));
    pushToast(`Removed "${file.name}"`, 'info');
  };

  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picks = Array.from(e.target.files || []);
    e.target.value = '';
    if (picks.length === 0) return;
    const now = new Date().toISOString();
    const created = picks.map<MyFileRecord>((file) => ({
      id: makeLibraryId(),
      name: file.name,
      size: file.size,
      type: inferFileType(file.name),
      visibility: 'public',
      status: 'Idle',
      folderId: null,
      createdAt: now,
      updatedAt: now,
    }));
    for (const record of created) {
      await saveMyFile(record);
    }
    setMyFiles((prev) => sortFiles([...prev, ...created]));
    pushToast(
      created.length === 1
        ? `Added "${created[0].name}" to My Files`
        : `Added ${created.length} files to My Files`,
      'success'
    );
  };

  // --- MY FOLDER CRUD ---
  const openNewFolderModal = () => {
    setEditingFolderId(null);
    setFolderForm(EMPTY_FOLDER_FORM);
    setFolderModalOpen(true);
  };

  const openEditFolderModal = (folder: MyFolderRecord) => {
    setEditingFolderId(folder.id);
    setFolderForm({
      name: folder.name,
      description: folder.description || '',
      visibility: folder.visibility,
    });
    setFolderModalOpen(true);
  };

  const submitFolderForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = folderForm.name.trim();
    if (!name) {
      pushToast('Folder name is required', 'warn');
      return;
    }
    const now = new Date().toISOString();
    const description = folderForm.description.trim() || undefined;

    if (editingFolderId) {
      const existing = myFolders.find((f) => f.id === editingFolderId);
      if (!existing) return;
      const updated: MyFolderRecord = {
        ...existing,
        name,
        description,
        visibility: folderForm.visibility,
        updatedAt: now,
      };
      await saveMyFolder(updated);
      setMyFolders((prev) => sortFolders(prev.map((f) => (f.id === updated.id ? updated : f))));
      pushToast(`Updated folder "${name}"`, 'success');
    } else {
      const created: MyFolderRecord = {
        id: makeLibraryId(),
        name,
        description,
        visibility: folderForm.visibility,
        createdAt: now,
        updatedAt: now,
      };
      await saveMyFolder(created);
      setMyFolders((prev) => sortFolders([...prev, created]));
      pushToast(`Created folder "${name}"`, 'success');
    }
    setFolderModalOpen(false);
    setEditingFolderId(null);
  };

  const handleDeleteFolder = async (folder: MyFolderRecord) => {
    const assigned = myFiles.filter((f) => f.folderId === folder.id);
    const message =
      assigned.length > 0
        ? `Delete folder "${folder.name}"? ${assigned.length} file(s) will be moved to Unfiled.`
        : `Delete folder "${folder.name}"?`;
    if (!window.confirm(message)) return;
    for (const file of assigned) {
      const updated: MyFileRecord = {
        ...file,
        folderId: null,
        updatedAt: new Date().toISOString(),
      };
      await saveMyFile(updated);
      setMyFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
    }
    await deleteMyFolder(folder.id);
    setMyFolders((prev) => prev.filter((f) => f.id !== folder.id));
    pushToast(`Deleted folder "${folder.name}"`, 'info');
  };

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
                      : item.id === 'folders'
                        ? myFolders.length > 0
                          ? String(myFolders.length)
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
          </div>

          {/* Node snapshot mini card */}
          <div className="ref-card-dark space-y-3 p-3.5">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-white/50">
              <span>Node Health</span>
              <span className="text-[#39ff88]">98%</span>
            </div>
            <div className="h-2 border border-white/20 bg-black/40">
              <div className="h-full w-[98%] bg-[#39ff88]" />
            </div>
            <div className="space-y-1.5 font-mono text-[10px] text-white/70">
              <div className="flex justify-between">
                <span>WebRTC</span>
                <span className="text-[#39ff88]">READY</span>
              </div>
              <div className="flex justify-between">
                <span>FS Access</span>
                <span className="text-[#39ff88]">READY</span>
              </div>
              <div className="flex justify-between">
                <span>Trackers</span>
                <span className="text-[#ffe478]">3 / 4 ONLINE</span>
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
                {STATS.map((stat) => {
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
                    Active Transfers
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
                  {TRANSFERS.slice(0, 3).map((t) => (
                    <div key={t.name} className="space-y-2 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-bold">{t.name}</div>
                          <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                            {t.size} · {t.peers} peers · {t.speed}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`border border-[var(--ink)] px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${statusStyle(
                              t.status
                            )}`}
                          >
                            {t.status}
                          </span>
                          <button
                            type="button"
                            className="flex h-7 w-7 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[var(--paper-alt)]"
                            aria-label={`Pause ${t.name}`}
                          >
                            {t.status === 'paused' ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                          </button>
                          <button
                            type="button"
                            className="flex h-7 w-7 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                            aria-label={`Stop ${t.name}`}
                          >
                            <Square className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="h-2.5 overflow-hidden border-[1.5px] border-[var(--ink)] bg-white">
                        <div className={`h-full ${t.accent}`} style={{ width: `${t.progress}%` }} />
                      </div>
                      <div className="flex justify-between font-mono text-[10px] text-[var(--ink-muted)]">
                        <span>{t.progress}% complete</span>
                        <span className="truncate pl-2">{t.hash}</span>
                      </div>
                    </div>
                  ))}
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
                    {ACTIVITY_LOG.map((line) => (
                      <div key={line.time} className="flex items-start gap-2">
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
                      UI PREVIEW
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-white/65">
                        <span>Browser storage used</span>
                        <span>0 B / 0 B copied</span>
                      </div>
                      <div className="h-2.5 border border-white/25 bg-black/50">
                        <div className="h-full w-[2%] bg-[#39ff88]" />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-white/65">
                        <span>Session uptime</span>
                        <span>02:41:18</span>
                      </div>
                      <div className="h-2.5 border border-white/25 bg-black/50">
                        <div className="h-full w-[64%] bg-[#ffe478]" />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-white/65">
                        <span>Seeding ratio</span>
                        <span>1.84</span>
                      </div>
                      <div className="h-2.5 border border-white/25 bg-black/50">
                        <div className="h-full w-[74%] bg-[#a4d4f7]" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-white/45">DOWN</div>
                      <div className="mt-0.5 text-sm font-bold text-[#39ff88]">4.8 MB/s</div>
                    </div>
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-white/45">UP</div>
                      <div className="mt-0.5 text-sm font-bold text-[#ffe478]">1.2 MB/s</div>
                    </div>
                    <div className="border border-white/15 bg-black/40 p-2">
                      <div className="text-white/45">PEERS</div>
                      <div className="mt-0.5 text-sm font-bold text-white">27</div>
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
                    Local file library for your console. Metadata is saved in IndexedDB — bytes
                    stay on your disk.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={(e) => void handlePickFiles(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="ref-btn-yellow inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Add Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={openNewFileModal}
                    className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Entry</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search your files by name, type, or folder…"
                  className="w-full border-[1.5px] border-[var(--ink)] bg-white py-2 pl-9 pr-3 font-mono text-xs shadow-[2px_2px_0px_#171717] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
              </div>

              <div className="ref-card-static overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left font-mono text-[11px]">
                  <thead>
                    <tr className="border-b-[1.5px] border-[var(--ink)] bg-[#fff6cf] text-[10px] uppercase tracking-wider">
                      <th className="px-4 py-2.5 font-bold">File</th>
                      <th className="px-3 py-2.5 font-bold">Folder</th>
                      <th className="px-3 py-2.5 font-bold">Size</th>
                      <th className="px-3 py-2.5 font-bold">Visibility</th>
                      <th className="px-3 py-2.5 font-bold">Status</th>
                      <th className="px-3 py-2.5 text-right font-bold">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {libraryLoading ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                          Loading library…
                        </td>
                      </tr>
                    ) : filteredFiles.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[var(--ink-muted)]">
                          {myFiles.length === 0
                            ? 'No files yet. Click “Add Files” to index local files or “New Entry” to add one manually.'
                            : `No files match “${query}”.`}
                        </td>
                      </tr>
                    ) : (
                      filteredFiles.map((file) => (
                        <tr key={file.id} className="border-b border-[var(--paper-line)] last:border-b-0">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-[var(--ink)] bg-[#f1efe6]">
                                {file.visibility === 'private' ? (
                                  <Lock className="h-3 w-3" />
                                ) : (
                                  <HardDrive className="h-3 w-3" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="truncate font-bold">{file.name}</div>
                                <div className="text-[9px] text-[var(--ink-muted)]">{file.type}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-[var(--ink-soft)]">
                            {folderNameById(file.folderId)}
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
                                onClick={() => void handleDeleteFile(file)}
                                className="inline-flex items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 text-[10px] font-bold hover:bg-[#ffb3c1]"
                                aria-label={`Delete ${file.name}`}
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'folders' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-3xl font-bold">MY FOLDER</h2>
                  <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Organize your local library into folders and manage your save/seed location.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewFolderModal}
                  className="ref-btn-yellow inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold uppercase"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>New Folder</span>
                </button>
              </div>

              {/* Live local save/seed directory */}
              <div className="ref-card-static space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#ffe478]">
                      <FolderOpen className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="font-mono text-xs font-bold">Local Save &amp; Seed Location</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        Browser folder handle used for saving torrents and reading/writing pieces.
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
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 border-[1.5px] border-[var(--ink)] bg-[#faf9f5] px-3 py-1.5 font-mono text-[11px] font-bold">
                    <HardDrive className="h-3.5 w-3.5" />
                    {saveLocation ? saveLocation.name : `No folder selected (suggested: ${DEFAULT_SAVE_LOCATION_NAME})`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void (saveLocation && !saveLocationGranted
                        ? regrantSaveLocation()
                        : chooseSaveLocation())
                    }
                    className="ref-btn-dark inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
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
                      className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[10px] font-bold uppercase"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>

              {libraryLoading ? (
                <div className="ref-card-static px-6 py-10 text-center font-mono text-xs text-[var(--ink-muted)]">
                  Loading folders…
                </div>
              ) : myFolders.length === 0 ? (
                <div className="ref-card-static px-6 py-10 text-center">
                  <p className="font-display text-xl font-bold">No folders yet</p>
                  <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                    Create a folder to group files in your local library. Folders are metadata and
                    can be renamed, edited, or deleted anytime.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {myFolders.map((folder) => {
                    const count = myFiles.filter((f) => f.folderId === folder.id).length;
                    return (
                      <div key={folder.id} className="ref-card-static space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#a4d4f7]">
                              <FolderOpen className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-display text-xl font-bold">
                                {folder.name}
                              </div>
                              <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                                {count} file{count === 1 ? '' : 's'} ·{' '}
                                {new Date(folder.updatedAt).toLocaleDateString()}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 border border-[var(--ink)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                              folder.visibility === 'private' ? 'bg-[#d6c8ff]' : 'bg-[#a8e8c6]'
                            }`}
                          >
                            {folder.visibility}
                          </span>
                        </div>
                        {folder.description ? (
                          <p className="font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
                            {folder.description}
                          </p>
                        ) : (
                          <p className="font-mono text-[10px] italic text-[var(--ink-muted)]">
                            No description
                          </p>
                        )}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditFolderModal(folder)}
                            className="inline-flex items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 font-mono text-[10px] font-bold hover:bg-[#fff6cf]"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFolder(folder)}
                            className="inline-flex items-center gap-1 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 font-mono text-[10px] font-bold hover:bg-[#ffb3c1]"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {tab === 'network' && (
            <section className="space-y-5">
              <div>
                <h2 className="font-display text-3xl font-bold">NETWORK</h2>
                <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Connection health, WebSocket trackers, and peer overview.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] p-4 shadow-[3px_3px_0px_#171717]">
                  <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase">
                    <span>WebRTC</span>
                    <Wifi className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold">Connected</div>
                  <div className="mt-0.5 font-mono text-[9px] text-[var(--ink-soft)]">27 peers · 8 direct</div>
                </div>
                <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] p-4 shadow-[3px_3px_0px_#171717]">
                  <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase">
                    <span>DHT / Trackers</span>
                    <Network className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold">3 / 4</div>
                  <div className="mt-0.5 font-mono text-[9px] text-[var(--ink-soft)]">WSS trackers online</div>
                </div>
                <div className="ref-tape border-[1.5px] border-[var(--ink)] bg-[#ffe478] p-4 shadow-[3px_3px_0px_#171717]">
                  <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase">
                    <span>NAT Type</span>
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold">Full Cone</div>
                  <div className="mt-0.5 font-mono text-[9px] text-[var(--ink-soft)]">STUN reachable</div>
                </div>
              </div>

              <div className="ref-card-static">
                <div className="flex items-center justify-between border-b-[1.5px] border-[var(--ink)] bg-[#fff6cf] px-4 py-2.5">
                  <h3 className="inline-flex items-center gap-2 font-display text-xl font-bold">
                    <Radio className="h-4 w-4" />
                    WebSocket Trackers
                  </h3>
                  <span className="font-mono text-[9px] font-bold uppercase text-[var(--ink-muted)]">
                    4 configured
                  </span>
                </div>
                <div className="divide-y divide-[var(--paper-line)]">
                  {TRACKERS.map((tracker) => (
                    <div
                      key={tracker.url}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full border border-[var(--ink)] ${
                            tracker.status === 'online' ? 'bg-[#22c55e]' : 'bg-[#ef4444]'
                          }`}
                        />
                        <span className="truncate">{tracker.url}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-[var(--ink-muted)]">
                        <span>{tracker.peers} peers</span>
                        <span>{tracker.latency}</span>
                        <span
                          className={`border border-[var(--ink)] px-1.5 py-0.5 font-bold uppercase ${statusStyle(
                            tracker.status
                          )}`}
                        >
                          {tracker.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ref-card-static p-4">
                <h3 className="mb-3 inline-flex items-center gap-2 font-display text-xl font-bold">
                  <Users className="h-4 w-4" />
                  Connected Peers
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    { id: 'peer-7f3a…c2d1', region: 'Frankfurt, DE', rate: '1.4 MB/s', pieces: 84 },
                    { id: 'peer-b91e…48aa', region: 'Toronto, CA', rate: '980 KB/s', pieces: 63 },
                    { id: 'peer-2c04…9f77', region: 'Tokyo, JP', rate: '640 KB/s', pieces: 47 },
                    { id: 'peer-e56d…10be', region: 'Sydney, AU', rate: '310 KB/s', pieces: 22 },
                  ].map((peer) => (
                    <div
                      key={peer.id}
                      className="flex items-center justify-between gap-3 border-[1.5px] border-[var(--ink)] bg-[#faf9f5] px-3 py-2.5 font-mono text-[10px]"
                    >
                      <div>
                        <div className="font-bold">{peer.id}</div>
                        <div className="text-[var(--ink-muted)]">{peer.region}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold">{peer.rate}</div>
                        <div className="text-[var(--ink-muted)]">{peer.pieces} pieces</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {tab === 'settings' && (
            <section className="space-y-5">
              <div>
                <h2 className="font-display text-3xl font-bold">CONSOLE SETTINGS</h2>
                <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Preferences and limits for your local node. Local storage location is live;
                  other controls are preview-only for now.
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
                        Local folder for saving torrents and reading/writing pieces while seeding,
                        leeching, or contributing. Suggested name: {DEFAULT_SAVE_LOCATION_NAME}.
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
              </div>

              <div className="ref-card-static divide-y divide-[var(--paper-line)]">
                {[
                  {
                    icon: Download,
                    title: 'Max Download Speed',
                    desc: 'Limit incoming transfer bandwidth in this tab.',
                    control: 'Unlimited',
                    bg: 'bg-[#a4d4f7]',
                  },
                  {
                    icon: ArrowUpToLine,
                    title: 'Max Upload Speed',
                    desc: 'Cap seeding upload speed to keep browsing snappy.',
                    control: '1.5 MB/s',
                    bg: 'bg-[#a8e8c6]',
                  },
                  {
                    icon: HardDrive,
                    title: 'Zero-Copy Local Seeding',
                    desc: 'Stream piece hashes from original disk files via FS handles.',
                    control: 'Enabled',
                    bg: 'bg-[#ffe478]',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Blacklist Protection',
                    desc: 'Check infohashes before publishing public listings.',
                    control: 'Enabled',
                    bg: 'bg-[#d6c8ff]',
                  },
                  {
                    icon: Clock,
                    title: 'Auto-Pause Inactive Seeds',
                    desc: 'Pause seeding when no peers request pieces for a while.',
                    control: '30 min',
                    bg: 'bg-[#f6b3cf]',
                  },
                ].map((setting) => {
                  const Icon = setting.icon;
                  return (
                    <div
                      key={setting.title}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] ${setting.bg}`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="font-mono text-xs font-bold">{setting.title}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                            {setting.desc}
                          </div>
                        </div>
                      </div>
                      <span className="border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1 font-mono text-[10px] font-bold shadow-[2px_2px_0px_#171717]">
                        {setting.control}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-start gap-2.5 border-[1.5px] border-[var(--ink)] bg-[#fff6cf] px-4 py-3 font-mono text-[11px] shadow-[3px_3px_0px_#171717]">
                <Cpu className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Console dashboard is currently a UI preview. Live wiring for transfers, storage, and
                  settings will be connected in a later update.
                </span>
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t-[1.5px] border-dashed border-[var(--ink)]/25 pt-4 font-mono text-[10px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#16a34a]" />
              Transfers, My Files, My Folder, and local save folder are live; network stats and overview cards are sample preview data.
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
                  {editingFileId ? 'Edit File' : 'New File Entry'}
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
              File Name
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
              Folder
              <select
                value={fileForm.folderId}
                onChange={(e) => setFileForm((f) => ({ ...f, folderId: e.target.value }))}
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal focus:outline-none"
              >
                <option value="">Unfiled</option>
                {myFolders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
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
                {editingFileId ? 'Save Changes' : 'Add File'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MY FOLDER create/edit modal */}
      {folderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#171717]/55 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="folder-modal-title"
        >
          <form
            onSubmit={(e) => void submitFolderForm(e)}
            className="my-auto w-full max-w-md space-y-4 border-[1.5px] border-[var(--ink)] bg-white p-5 shadow-[6px_6px_0px_#171717]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--ink-muted)]">
                  My Folder
                </div>
                <h2 id="folder-modal-title" className="font-display text-2xl font-bold">
                  {editingFolderId ? 'Edit Folder' : 'New Folder'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white hover:bg-[#ffb3c1]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Folder Name
              <input
                type="text"
                required
                value={folderForm.name}
                onChange={(e) => setFolderForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Linux ISOs"
                className="mt-1 w-full border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal normal-case focus:outline-none"
              />
            </label>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Description
              <textarea
                rows={3}
                value={folderForm.description}
                onChange={(e) => setFolderForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Optional notes about this folder"
                className="mt-1 w-full resize-none border-[1.5px] border-[var(--ink)] bg-white px-2.5 py-1.5 font-mono text-xs font-normal normal-case focus:outline-none"
              />
            </label>

            <label className="block font-mono text-[10px] font-bold uppercase tracking-wider">
              Visibility
              <select
                value={folderForm.visibility}
                onChange={(e) =>
                  setFolderForm((f) => ({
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

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="ref-btn-light px-3 py-1.5 font-mono text-[11px] font-bold uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="ref-btn-dark px-4 py-1.5 font-mono text-[11px] font-bold uppercase"
              >
                {editingFolderId ? 'Save Changes' : 'Create Folder'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Save location permission modal — blurred backdrop, required until a folder is granted */}
      {needsSaveLocation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#171717]/55 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-location-modal-title"
        >
          <div className="ref-tape my-auto w-full max-w-lg border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[6px_6px_0px_#171717] sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[#f6cc36] shadow-[2px_2px_0px_#171717]">
                  <FolderOpen className="h-5 w-5" />
                </span>
                <div>
                  <div className="font-mono text-[9px] font-bold uppercase tracking-widest text-[var(--ink-muted)]">
                    Local storage permission
                  </div>
                  <h2
                    id="save-location-modal-title"
                    className="font-display text-2xl font-bold leading-tight"
                  >
                    Choose your FTorrent folder
                  </h2>
                </div>
              </div>
              <span className="border border-[var(--ink)] bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                Required
              </span>
            </div>

            {saveLocation ? (
              <p className="mt-4 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
                Your browser needs permission again to use{' '}
                <strong className="text-[var(--ink)]">{saveLocation.name}</strong> for saving
                torrents and reading/writing pieces while seeding, leeching, or contributing.
              </p>
            ) : (
              <p className="mt-4 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
                Pick a safe local folder on your device. This will be your local folder for{' '}
                <strong className="text-[var(--ink)]">saving torrent files</strong> and for
                reading/writing pieces if you plan to{' '}
                <strong className="text-[var(--ink)]">seed, leech (download), or contribute seeds</strong>.
              </p>
            )}

            <ul className="mt-3 space-y-1.5 border-[1.5px] border-[var(--ink)] bg-white p-3 font-mono text-[10px] leading-relaxed text-[var(--ink-soft)]">
              <li>
                • Files stay on your device — no bytes are uploaded to an FTorrent server.
              </li>
              <li>
                • FTorrent stores only a lightweight folder handle reference in IndexedDB, never
                copied file bytes.
              </li>
              <li>
                • Default folder suggestion:{' '}
                <code className="font-bold text-[var(--ink)]">{DEFAULT_SAVE_LOCATION_NAME}</code> —
                you can choose any folder on your device.
              </li>
            </ul>

            {!caps.fsAccess && (
              <div className="mt-3 border-[1.5px] border-[var(--ink)] bg-[#ffb3c1] px-3 py-2 font-mono text-[10px] font-bold">
                File System Access API is not available in this browser. Use desktop Chrome or
                Edge to pick a local folder.
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!caps.fsAccess}
                onClick={() =>
                  void (saveLocation && !saveLocationGranted
                    ? regrantSaveLocation()
                    : chooseSaveLocation())
                }
                className="ref-btn-dark inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
              >
                <FolderOpen className="h-4 w-4" />
                <span>
                  {saveLocation && !saveLocationGranted
                    ? 'Re-grant Folder Access'
                    : 'Choose Folder & Grant Permission'}
                </span>
              </button>
              {saveLocation && (
                <button
                  type="button"
                  disabled={!caps.fsAccess}
                  onClick={() => void chooseSaveLocation()}
                  className="ref-btn-light inline-flex items-center gap-2 px-3 py-2 font-mono text-xs font-bold uppercase disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Pick Different Folder
                </button>
              )}
            </div>

            <p className="mt-3 font-mono text-[10px] text-[var(--ink-muted)]">
              The console stays locked behind this prompt until a folder is selected and
              permission is granted.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
