'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Smile,
  Sparkles,
} from 'lucide-react';
import { useApp } from '@/components/AppContext';

export default function LandingPage() {
  const { caps } = useApp();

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

      {/* CLOSING BAND — Exact "LET'S TALK" bottom-left panel from desing_ref_ui_ux.jpg */}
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
