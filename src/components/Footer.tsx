'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink, Shield, Terminal } from 'lucide-react';
import { DEFAULT_REPO_URL } from '@/lib/constants';
import { useApp } from './AppContext';

export function Footer() {
  const { caps, blacklist } = useApp();

  return (
    <footer className="mt-16 border-t-[1.5px] border-[var(--ink)] bg-[#f3f0e5]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono text-[11px] font-bold text-[var(--ink)]">
            <Terminal className="h-3.5 w-3.5 text-[#16a34a]" />
            <span>FTorrent — Zero-backend browser P2P file sharing (WebTorrent + WebRTC)</span>
          </div>
          <p className="font-mono text-[10px] text-[var(--ink-muted)]">
            Tabs only seed while open · WebRTC peers cannot connect to UDP/TCP-only clients ·{' '}
            {caps.ready
              ? caps.fsAccess
                ? 'FS Access API active'
                : 'File input fallback active'
              : 'Checking browser APIs'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] font-semibold text-[var(--ink)]">
          <Link
            href="/about#blacklist"
            className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#a8e8c6] px-2 py-0.5 hover:bg-[#8de0b3]"
          >
            <Shield className="h-3 w-3" />
            <span>blacklist.json ({blacklist?.mode || 'sync'})</span>
          </Link>
          <Link href="/about" className="underline underline-offset-4 hover:text-[#2563eb]">
            Limitations
          </Link>
          <a
            href={DEFAULT_REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-[#2563eb]"
          >
            <span>GitHub</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </footer>
  );
}
