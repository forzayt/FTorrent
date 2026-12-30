'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Globe,
  HardDrive,
  Lock,
  Radio,
  ShieldCheck,
  Smile,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { useApp } from '@/components/AppContext';

const TECH_STACK = [
  { name: 'Next.js 15', bg: 'bg-[#ffe478]' },
  { name: 'TypeScript', bg: 'bg-[#a4d4f7]' },
  { name: 'Tailwind CSS', bg: 'bg-[#a8e8c6]' },
  { name: 'WebTorrent', bg: 'bg-[#f6b3cf]' },
  { name: 'WebRTC', bg: 'bg-[#ffd29d]' },
  { name: 'File System Access', bg: 'bg-[#d6c8ff]' },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Grant Folder',
    desc: 'Pick original files or folders on disk via the File System Access API. Nothing is duplicated into browser storage.',
    bg: 'bg-[#a4d4f7]',
    tilt: '-rotate-[0.8deg]',
  },
  {
    step: '02',
    title: 'Hash Locally',
    desc: 'WebTorrent computes SHA-1 pieces directly in your browser tab and builds a WebRTC magnet URI and .torrent metadata.',
    bg: 'bg-[#ffe478]',
    tilt: 'rotate-[0.6deg]',
  },
  {
    step: '03',
    title: 'Check & Mode',
    desc: 'Public listings are checked against blacklist.json and announced live to connected FTorrent peers. Private mode produces an unlisted #ft= share link.',
    bg: 'bg-[#a8e8c6]',
    tilt: '-rotate-[0.5deg]',
  },
  {
    step: '04',
    title: 'Seed Together',
    desc: 'Exchange pieces peer-to-peer over WebSocket trackers. Fetch missing chunks on low-seed swarms only after granting a save/seed folder — memory-only contribution is disabled.',
    bg: 'bg-[#f6b3cf]',
    tilt: 'rotate-[0.7deg]',
  },
];

const PROJECT_SPECS = [
  { label: 'Transport', value: 'WebRTC DataChannels', bg: 'bg-[#a4d4f7]' },
  { label: 'Tracker Protocol', value: 'WSS WebTorrent', bg: 'bg-[#ffe478]' },
  { label: 'Persistence', value: 'Handle Refs (IDB)', bg: 'bg-[#a8e8c6]' },
  { label: 'Backend / DB', value: 'None (Static Export)', bg: 'bg-[#f6b3cf]' },
];

export default function LandingPage() {
  const { caps } = useApp();

  return (
    <div className="space-y-14 pb-4">
      {/* 1. HERO — "ROBIN" collage panel from desing_ref_ui_ux.jpg */}
      <section className="relative flex flex-col items-center px-2 pb-2 pt-6 text-center sm:pt-10">
        <span className="font-hand mb-2 text-2xl font-bold text-[var(--ink-soft)]">
          peer-to-peer · browser swarm
        </span>

        <div className="relative inline-block">
          <span className="pointer-events-none absolute -left-8 -top-5 hidden -rotate-6 border border-[var(--ink)] bg-[#a8e8c6] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            ZERO BACKEND
          </span>

          <span className="pointer-events-none absolute -right-10 -top-4 hidden rotate-3 border border-[var(--ink)] bg-[#ffe478] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            ZERO COPIES
          </span>

          <div className="ref-selection-box px-7 py-2 sm:px-12 sm:py-3">
            <span className="ref-handle -left-1.5 -top-1.5" />
            <span className="ref-handle -right-1.5 -top-1.5" />
            <span className="ref-handle -bottom-1.5 -left-1.5" />
            <span className="ref-handle -bottom-1.5 -right-1.5" />
            <h1 className="font-display text-5xl font-bold tracking-[0.06em] text-[var(--ink)] sm:text-7xl">
              FTORRENT
            </h1>
          </div>

          <span className="pointer-events-none absolute -bottom-4 -left-9 hidden rotate-3 border border-[var(--ink)] bg-[#ffd29d] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            WebTorrent
          </span>

          <span className="pointer-events-none absolute -bottom-4 -right-9 hidden -rotate-3 border border-[var(--ink)] bg-[#a4d4f7] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:inline-block">
            Chrome / Edge
          </span>
        </div>

        <div className="mt-7 inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-soft)]">
          <span className="h-2 w-2 rounded-full border border-[var(--ink)] bg-[#22c55e] animate-pulse-dot" />
          <span>Open-source · Static-hosted · Community-seeded</span>
        </div>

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

      {/* 2. PROJECT INTRO — "what's up / ABOUT" panel from Row 2 Left */}
      <section className="grid grid-cols-1 items-center gap-8 border-t-[1.5px] border-dashed border-[var(--ink)]/25 pt-10 md:grid-cols-12">
        {/* Left polaroid-style taped network card */}
        <div className="flex justify-center md:col-span-4">
          <div className="ref-tape w-full max-w-[260px] -rotate-2 border-[1.5px] border-[var(--ink)] bg-white p-3 shadow-[4px_4px_0px_#171717]">
            <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 border-[1.5px] border-[var(--ink)] bg-[#1c1d20] p-4 text-white">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-[#f6cc36] text-[#171717]">
                  <HardDrive className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs text-[#39ff88]">⇄</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-[#ff5c9e] text-white">
                  <Wifi className="h-4 w-4" />
                </span>
              </div>
              <div className="border border-white/15 bg-black/50 px-2.5 py-1 font-mono text-[10px] tracking-wider text-[#39ff88]">
                BROWSER ⇄ BROWSER
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] font-bold text-[var(--ink-muted)]">
              <span>FIG. 01</span>
              <span>NO CENTRAL SERVER</span>
            </div>
          </div>
        </div>

        {/* Right editorial intro + signature colorful capability pills */}
        <div className="space-y-4 text-center md:col-span-8 md:text-left">
          <div className="inline-block border-[1.5px] border-[var(--ink)] bg-white px-3 py-0.5 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717]">
            what is ftorrent?
          </div>
          <p className="text-lg font-medium leading-relaxed text-[var(--ink)] sm:text-xl">
            FTorrent is an experimental, zero-backend P2P file-sharing web app built to run{' '}
            <span className="bg-[#ffe478] px-1 font-bold">entirely inside your browser</span>.
            No upload servers, no user accounts, no cloud buckets, and no tracking database — just
            direct WebRTC swarms coordinated over public WebSocket trackers.
          </p>
          <p className="font-mono text-xs leading-relaxed text-[var(--ink-soft)]">
            Designed around desktop Chrome and Edge so you can grant local folder access, hash
            files in place, share Public or Private links, and help revive low-seed torrents right
            from an open tab.
          </p>

          <div className="flex flex-wrap justify-center gap-2 pt-1 md:justify-start">
            <span className="border-[1.5px] border-[var(--ink)] bg-[#f6cc36] px-3 py-1 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717]">
              WebRTC Peer Swarms
            </span>
            <span className="border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] px-3 py-1 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717]">
              Zero-Copy Disk Handles
            </span>
            <span className="border-[1.5px] border-[var(--ink)] bg-[#f6b3cf] px-3 py-1 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717]">
              Unlisted Private Links
            </span>
            <span className="border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] px-3 py-1 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#171717]">
              GitHub Blacklist Gate
            </span>
          </div>
        </div>
      </section>

      {/* 3. CORE ARCHITECTURE — Alternating Dark & Yellow "Tandem / Forge" split from Row 3 Right */}
      <section>
        <div className="flex items-end">
          <span className="ref-folder-tab border-[1.5px] border-b-0 border-[var(--ink)] bg-[#2563eb] px-4 py-1.5 pr-6 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
            + ARCHITECTURE 01
          </span>
          <span className="ref-folder-tab -ml-2 border-[1.5px] border-b-0 border-[var(--ink)] bg-[var(--ink)] px-4 py-1.5 pr-6 font-mono text-[10px] font-bold uppercase tracking-wider text-[#ffe478]">
            + PRIVACY 02
          </span>
        </div>

        <div className="overflow-hidden border-[1.5px] border-[var(--ink)] shadow-[4px_4px_0px_#171717]">
          {/* Dark block: Zero-Copy Local Seeding */}
          <div className="grid grid-cols-1 gap-6 bg-[#1c1d20] p-6 text-white sm:p-8 md:grid-cols-5 md:items-center">
            <div className="space-y-2.5 md:col-span-3">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#39ff88]">
                ● FILE SYSTEM ACCESS API
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Zero-Copy Local Seeding
              </h2>
              <p className="max-w-lg text-sm leading-relaxed text-white/75">
                Traditional web apps duplicate your files into IndexedDB or OPFS before sharing.
                FTorrent stores only lightweight{' '}
                <code className="font-mono text-xs text-[#ffe478]">FileSystemHandle</code>{' '}
                references and streams piece hashes directly from your original disk files — so
                resuming seeds after a reload never wastes storage space.
              </p>
            </div>
            <div className="md:col-span-2">
              <div className="rotate-1 border-[1.5px] border-white/25 bg-[#111214] p-4 font-mono text-[11px] transition hover:rotate-0">
                <div className="mb-2 flex items-center justify-between text-[10px] text-white/50">
                  <span>STORAGE FOOTPRINT</span>
                  <span className="text-[#39ff88]">INDEXEDDB</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between border border-white/10 bg-black/50 px-2.5 py-1.5">
                    <span className="text-white/70">File bytes copied</span>
                    <span className="font-bold text-[#39ff88]">0 B</span>
                  </div>
                  <div className="flex items-center justify-between border border-white/10 bg-black/50 px-2.5 py-1.5">
                    <span className="text-white/70">Stored in browser</span>
                    <span className="font-bold text-[#ffe478]">Handle ref</span>
                  </div>
                  <div className="flex items-center justify-between border border-white/10 bg-black/50 px-2.5 py-1.5">
                    <span className="text-white/70">Resume model</span>
                    <span className="font-bold text-white">Re-grant read</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Yellow block: Public vs Private Sharing */}
          <div className="grid grid-cols-1 gap-6 border-t-[1.5px] border-[var(--ink)] bg-[#f6cc36] p-6 text-[var(--ink)] sm:p-8 md:grid-cols-5 md:items-center">
            <div className="space-y-2.5 md:col-span-3">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                ● TWO SHARING MODES
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Public Feed or Unlisted Link
              </h2>
              <p className="max-w-lg text-sm leading-relaxed text-[var(--ink-soft)]">
                Choose <strong>Public</strong> to check your infohash against the community{' '}
                <code className="font-mono text-xs font-bold">blacklist.json</code> and announce
                live to the peer-to-peer network feed. Choose <strong>Private</strong> to generate a self-contained{' '}
                <code className="font-mono text-xs font-bold">#ft=</code> link where metadata stays
                inside the URL fragment — never sent in HTTP request paths.
              </p>
            </div>
            <div className="md:col-span-2">
              <div className="-rotate-1 grid grid-cols-2 gap-2.5 font-mono text-[11px] transition hover:rotate-0">
                <div className="border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] p-3 shadow-[3px_3px_0px_#171717]">
                  <div className="mb-1 flex items-center gap-1 font-bold uppercase">
                    <Globe className="h-3.5 w-3.5" />
                    Public
                  </div>
                  <p className="text-[10px] leading-snug text-[var(--ink-soft)]">
                    Announced live to connected FTorrent peers after blacklist check.
                  </p>
                </div>
                <div className="border-[1.5px] border-[var(--ink)] bg-[#d6c8ff] p-3 shadow-[3px_3px_0px_#171717]">
                  <div className="mb-1 flex items-center gap-1 font-bold uppercase">
                    <Lock className="h-3.5 w-3.5" />
                    Private
                  </div>
                  <p className="text-[10px] leading-snug text-[var(--ink-soft)]">
                    Never listed. Accessible only through the encoded URL hash or magnet.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. HOW IT WORKS — 4 Pastel Taped Cards ("The results" style — Row 4 Right) */}
      <section className="space-y-5">
        <div className="text-center">
          <span className="font-hand text-2xl font-bold text-[var(--ink-muted)]">
            from local folder to swarm
          </span>
          <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
            HOW IT WORKS
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className={`ref-tape ${item.bg} ${item.tilt} border-[1.5px] border-[var(--ink)] p-4 shadow-[3px_3px_0px_#171717] transition hover:rotate-0`}
            >
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--ink-soft)]">
                STEP {item.step}
              </div>
              <h3 className="mt-1 font-display text-2xl font-bold text-[var(--ink)]">
                {item.title}
              </h3>
              <p className="mt-2 font-mono text-[11px] leading-relaxed text-[var(--ink-soft)]">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 5. PROJECT METADATA & TECH STACK — "WAYLINE" 2x2 stickers + "trusted by" strip */}
      <section className="space-y-6 border-t-[1.5px] border-dashed border-[var(--ink)]/25 pt-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-2 lg:col-span-5">
            <span className="font-hand text-xl font-bold text-[var(--ink-muted)]">
              under the hood
            </span>
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              PROJECT METADATA
            </h2>
            <p className="font-mono text-xs leading-relaxed text-[var(--ink-soft)]">
              Built as a static Next.js export (`output: export`) so anyone can fork, inspect the
              source, host their own copy on GitHub Pages or Cloudflare Pages, and point it at a
              custom moderation list.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:col-span-7">
            {PROJECT_SPECS.map((spec) => (
              <div
                key={spec.label}
                className={`ref-tape ${spec.bg} border-[1.5px] border-[var(--ink)] p-3.5 font-mono shadow-[2px_2px_0px_#171717]`}
              >
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
                  {spec.label}
                </div>
                <div className="mt-1 text-sm font-bold text-[var(--ink)] sm:text-base">
                  {spec.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Highlighted stack strip echoing "trusted by" row */}
        <div className="pt-2 text-center">
          <div className="font-hand mb-3 text-xl font-bold text-[var(--ink-muted)]">
            built with
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {TECH_STACK.map((tech) => (
              <span
                key={tech.name}
                className={`${tech.bg} border-[1.5px] border-[var(--ink)] px-3 py-1 font-mono text-[11px] font-bold text-[var(--ink)] shadow-[2px_2px_0px_#171717]`}
              >
                {tech.name}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 6. HONEST DESIGN PRINCIPLES — What it does vs browser constraints */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="ref-card-static space-y-3 bg-white p-5">
          <div className="flex items-center gap-2">
            <span className="border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] p-1">
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <h3 className="font-display text-2xl font-bold">Core Principles</h3>
          </div>
          <ul className="space-y-2 font-mono text-xs leading-relaxed text-[var(--ink-soft)]">
            <li className="flex items-start gap-2">
              <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16a34a]" />
              <span>Real WebSocket tracker scraping — never fabricated seed or leech numbers.</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563eb]" />
              <span>Community-moderated via a transparent, PR-editable GitHub blacklist.</span>
            </li>
            <li className="flex items-start gap-2">
              <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7c3aed]" />
              <span>Modular client-side architecture with zero backend runtime or API keys.</span>
            </li>
          </ul>
        </div>

        <div className="ref-card-static space-y-3 bg-[#fff9e1] p-5">
          <div className="flex items-center gap-2">
            <span className="border-[1.5px] border-[var(--ink)] bg-[#ffe478] p-1">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <h3 className="font-display text-2xl font-bold">Browser Realities</h3>
          </div>
          <ul className="space-y-2 font-mono text-xs leading-relaxed text-[var(--ink-soft)]">
            <li>• Browsers speak WebRTC only — UDP/TCP-only BitTorrent clients cannot connect directly.</li>
            <li>• Seeding stops when the browser tab closes until reopened and permission is re-granted.</li>
            <li>• Downloads and contributions require a chosen and granted local save/seed folder; memory-only transfers are disabled and prompt for folder access.</li>
            <li>• Completed downloads auto-save under &lt;infohash&gt;/ in your folder and keep seeding while the tab stays open; large files still pass through browser memory and can hit memory caps.</li>
          </ul>
        </div>
      </section>

      {/* 7. CLOSING BAND — Exact "LET'S TALK" bottom-left panel */}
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
          <Link href="/swarm" className="ref-btn-yellow px-4 py-2 font-mono text-xs font-bold uppercase">
            Explore Swarm
          </Link>
          <Link
            href="/console?tab=files"
            className="ref-btn-dark px-4 py-2 font-mono text-xs font-bold uppercase"
          >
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
