'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Globe, Lock, ShieldAlert } from 'lucide-react';
import type { SwarmStats, TorrentVisibility } from '@/types/torrent';

export function VisibilityBadge({ visibility }: { visibility: TorrentVisibility }) {
  if (visibility === 'private') {
    return (
      <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#d6c8ff] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
        <Lock className="h-2.5 w-2.5" />
        Private
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#a8e8c6] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
      <Globe className="h-2.5 w-2.5" />
      Public
    </span>
  );
}

export function SeedHealthBadge({
  swarm,
  threshold,
  isBlacklisted,
}: {
  swarm?: SwarmStats;
  threshold: number;
  isBlacklisted?: boolean;
}) {
  if (isBlacklisted) {
    return (
      <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#ff5c77] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
        <ShieldAlert className="h-2.5 w-2.5" />
        Blocked
      </span>
    );
  }

  if (!swarm || swarm.status === 'idle') return null;

  if (swarm.status === 'scraping') {
    return (
      <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#e9e7dd] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-soft)]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#16a34a] animate-pulse-dot" />
        Scraping
      </span>
    );
  }

  if (swarm.status === 'unreachable' || swarm.seeders === null) {
    return (
      <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#e8e6de] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
        Tracker N/A
      </span>
    );
  }

  if (swarm.seeders <= threshold) {
    return (
      <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#ffe478] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
        <AlertTriangle className="h-2.5 w-2.5" />
        {swarm.seeders === 0 ? 'No Seeds' : 'Low Seed'}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[#a8e8c6] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
      <CheckCircle2 className="h-2.5 w-2.5" />
      Healthy
    </span>
  );
}
