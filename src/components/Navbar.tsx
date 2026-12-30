'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Cpu,
  Home,
  LayoutDashboard,
  Menu,
  Radio,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from './AppContext';
import { SHOW_BLACKLIST_INSPECTOR } from '@/lib/constants';
import { formatSpeed } from '@/lib/format';

/**
 * Exact window-chrome top bar from desing_ref_ui_ux.jpg:
 * Bright yellow header strip, crisp bottom border, pink brand dot, compact mono links,
 * signature 3 status LED circles (green/yellow/pink), and crisp white pill CTA button.
 */
export function Navbar() {
  const pathname = usePathname();
  const { transfers, blacklist } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeCount = transfers.length;
  const seedingCount = transfers.filter((t) => t.state === 'seeding').length;
  const totalDown = transfers.reduce((sum, t) => sum + t.downloadSpeed, 0);
  const totalUp = transfers.reduce((sum, t) => sum + t.uploadSpeed, 0);

  const normalize = (p: string) => (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p);
  const current = normalize(pathname || '/');

  const navItems: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }> = [
    { href: '/', label: 'HOME', icon: Home },
    { href: '/swarm', label: 'SWARM', icon: Radio },
    { href: '/about', label: 'SYSTEM', icon: Cpu },
  ];

  const isActive = (href: string) => {
    if (href === '/swarm') return current === '/swarm' || current === '/torrent';
    return current === href;
  };

  return (
    <header className="sticky top-0 z-40 border-b-[1.5px] border-[var(--ink)] bg-[var(--chrome-yellow)]">
      <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Pink brand badge + compact mono links */}
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="group flex items-center gap-2 focus:outline-none"
            aria-label="FTorrent home"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-[var(--ink)] bg-[#ff5c9e] text-white transition group-hover:scale-105">
              <Share2 className="h-3 w-3" strokeWidth={2.5} />
            </span>
            <span className="font-display text-base font-bold tracking-wider text-[var(--ink)]">
              FTORRENT
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.06em] transition ${
                    active
                      ? 'border-[1.5px] border-[var(--ink)] bg-[var(--ink)] text-[#ffe478]'
                      : 'border-[1.5px] border-transparent text-[var(--ink)] hover:border-[var(--ink)] hover:bg-white/60'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="ml-0.5 rounded-sm bg-[#39ff88] px-1 text-[9px] font-bold text-[var(--ink)]">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right: Signature 3 window/telemetry dots + crisp white bordered CTA */}
        <div className="flex items-center gap-2.5">
          {seedingCount > 0 && (
            <Link
              href="/console?tab=transfers"
              className="hidden items-center gap-1.5 border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--ink)] sm:flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#16a34a] animate-pulse-dot" />
              <span>{seedingCount} SEED</span>
            </Link>
          )}

          {SHOW_BLACKLIST_INSPECTOR && blacklist && (
            <Link
              href="/about#blacklist"
              className="hidden items-center gap-1 font-mono text-[10px] font-bold text-[var(--ink)] underline-offset-2 hover:underline lg:flex"
              title={`Blacklist mode: ${blacklist.mode}`}
            >
              <ShieldCheck className="h-3 w-3" />
              <span>BL:{blacklist.document.entries.length}</span>
            </Link>
          )}

          {/* Live realtime transfer speeds — only visible while bytes are moving */}
          {(totalDown > 0 || totalUp > 0) && (
            <div
              className="hidden items-center gap-2 border-[1.5px] border-[var(--ink)] bg-white px-2 py-1 font-mono text-[10px] font-bold text-[var(--ink)] shadow-[2px_2px_0px_#171717] sm:flex"
              title={`Live speeds · ${activeCount} active transfer${activeCount === 1 ? '' : 's'}`}
              aria-label="Live transfer speeds"
            >
              {totalDown > 0 && (
                <span className="inline-flex items-center gap-1 text-[#16a34a]">
                  <span aria-hidden="true">↓</span>
                  <span>{formatSpeed(totalDown)}</span>
                </span>
              )}
              {totalDown > 0 && totalUp > 0 && (
                <span className="h-3 w-px bg-[var(--ink)]/25" aria-hidden="true" />
              )}
              {totalUp > 0 && (
                <span className="inline-flex items-center gap-1 text-[#2563eb]">
                  <span aria-hidden="true">↑</span>
                  <span>{formatSpeed(totalUp)}</span>
                </span>
              )}
            </div>
          )}

          <Link
            href="/console"
            className="hidden items-center gap-1.5 border-[1.5px] border-[var(--ink)] bg-white px-3 py-1 font-mono text-[11px] font-bold tracking-[0.05em] text-[var(--ink)] shadow-[2px_2px_0px_#171717] transition hover:-translate-x-[0.5px] hover:-translate-y-[0.5px] hover:bg-[#a8e8c6] sm:flex"
          >
            <LayoutDashboard className="h-3 w-3" strokeWidth={2.4} />
            <span>CONSOLE</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="flex h-8 w-8 items-center justify-center border-[1.5px] border-[var(--ink)] bg-white text-[var(--ink)] md:hidden"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t-[1.5px] border-[var(--ink)] bg-[#fff6cf] px-4 py-3 md:hidden">
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 border-[1.5px] border-[var(--ink)] px-3 py-2 font-mono text-xs font-bold ${
                    active ? 'bg-[var(--ink)] text-[#ffe478]' : 'bg-white text-[var(--ink)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="ml-auto bg-[#39ff88] px-1 text-[10px] font-bold text-[var(--ink)]">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
