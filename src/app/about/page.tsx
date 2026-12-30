'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {
  DEFAULT_BLACKLIST_URL,
  DEFAULT_WSS_TRACKERS,
  SHOW_BLACKLIST_INSPECTOR,
} from '@/lib/constants';
import { formatRelativeTime } from '@/lib/format';
import { useApp } from '@/components/AppContext';

/**
 * Modeled after the "ABOUT" + "CONTACT" layout in desing_ref_ui_ux.jpg:
 * Big display header, left stacked colored pill tabs, taped pastel API notes,
 * and yellow notepad blacklist.json inspector & tester.
 */
export default function AboutSystemPage() {
  const {
    caps,
    blacklist,
    blacklistLoading,
    blacklistUrl,
    refreshBlacklist,
    updateBlacklistUrl,
    checkBlacklist,
  } = useApp();

  const [urlInput, setUrlInput] = useState('');
  const [testHash, setTestHash] = useState('');
  const [tested, setTested] = useState(false);

  const testHit = testHash.trim() ? checkBlacklist(testHash) : null;

  const handleSaveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateBlacklistUrl(urlInput.trim() || DEFAULT_BLACKLIST_URL);
  };

  return (
    <div className="space-y-8">
      <div>
        <span className="font-hand text-xl font-bold text-[var(--ink-muted)]">
          diagnostics &amp; transparency
        </span>
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
          SYSTEM &amp; LIMITS
        </h1>
      </div>

      {/* Layout mirroring "ABOUT" left colored index pills + right content column */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <aside className="flex flex-row flex-wrap gap-2 lg:col-span-3 lg:flex-col">
          <a
            href="#apis"
            className="border-[1.5px] border-[var(--ink)] bg-[#ffe478] px-3 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#171717]"
          >
            + Browser APIs
          </a>
          <a
            href="#limits"
            className="border-[1.5px] border-[var(--ink)] bg-[#f6b3cf] px-3 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#171717]"
          >
            + P2P Limits
          </a>
          {SHOW_BLACKLIST_INSPECTOR && (
            <a
              href="#blacklist"
              className="border-[1.5px] border-[var(--ink)] bg-[#a8e8c6] px-3 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#171717]"
            >
              + blacklist.json
            </a>
          )}
          <a
            href="#trackers"
            className="border-[1.5px] border-[var(--ink)] bg-[#a4d4f7] px-3 py-1.5 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#171717]"
          >
            + WSS Trackers
          </a>
        </aside>

        <div className="space-y-8 lg:col-span-9">
          {/* Browser API Capabilities */}
          <section id="apis" className="scroll-mt-20 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="ref-tape ref-card-static p-4">
              <div className="flex items-center justify-between">
                <Wifi className="h-4 w-4 text-[#16a34a]" />
                <span className="border border-[var(--ink)] bg-[#a8e8c6] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                  {caps.webrtc ? 'Ready' : 'Missing'}
                </span>
              </div>
              <div className="mt-2 font-display text-lg font-bold">WebRTC</div>
              <p className="mt-1 font-mono text-[10px] text-[var(--ink-muted)]">
                Required for browser-to-browser piece transfers inside WebTorrent.
              </p>
            </div>

            <div className="ref-tape ref-card-static p-4">
              <div className="flex items-center justify-between">
                <HardDrive className="h-4 w-4 text-[#2563eb]" />
                <span
                  className={`border border-[var(--ink)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                    caps.fsAccess ? 'bg-[#a8e8c6]' : 'bg-[#ffe478]'
                  }`}
                >
                  {caps.fsAccess ? 'Ready' : 'Fallback'}
                </span>
              </div>
              <div className="mt-2 font-display text-lg font-bold">FS Access API</div>
              <p className="mt-1 font-mono text-[10px] text-[var(--ink-muted)]">
                Desktop Chrome/Edge link original disk files without copying bytes.
              </p>
            </div>

            <div className="ref-tape ref-card-static p-4">
              <div className="flex items-center justify-between">
                <Cpu className="h-4 w-4 text-[#7c3aed]" />
                <span className="border border-[var(--ink)] bg-[#a4d4f7] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                  Static
                </span>
              </div>
              <div className="mt-2 font-display text-lg font-bold">Zero Backend</div>
              <p className="mt-1 font-mono text-[10px] text-[var(--ink-muted)]">
                Pure static export (`output: export`) for GitHub or Cloudflare Pages.
              </p>
            </div>
          </section>

          {/* Limitations */}
          <section id="limits" className="scroll-mt-20 ref-card-static space-y-3 bg-white p-5">
            <div className="flex items-center gap-2">
              <span className="border border-[var(--ink)] bg-[#ffe478] p-1">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <h2 className="font-display text-2xl font-bold">Known Browser P2P Limitations</h2>
            </div>
            <ul className="space-y-2 font-mono text-xs leading-relaxed text-[var(--ink-soft)]">
              <li>
                • <strong>WebRTC-only swarms:</strong> Browsers cannot open raw TCP/UDP sockets.
                You can only exchange pieces with WebRTC peers (FTorrent, WebTorrent Desktop,
                instant.io), not standard UDP/TCP-only clients.
              </li>
              <li>
                • <strong>Tab lifetime seeding:</strong> Seeding runs inside the browser tab.
                Closing or suspending it stops seeding until reopened and re-authorized.
              </li>
              <li>
                • <strong>Folder-gated contributions:</strong> Contributing seeds requires a
                chosen and granted local save/seed folder. Memory-only contribution is disabled;
                attempting it prompts you to pick and grant a folder first.
              </li>
              <li>
                • <strong>Memory &amp; downloads:</strong> Completed downloads use your
                browser&apos;s standard download flow and save wherever your browser is configured
                to save files. Pieces still stream through browser memory, so very large multi-GB
                torrents can hit browser memory caps. The granted save/seed folder is used for
                contributions and local file management under <code>&lt;infohash&gt;/</code>.
              </li>
              <li>
                • <strong>No central database:</strong> Public uploads are announced over WebRTC
                gossip to connected FTorrent peers and synced live in the Community Feed — no
                catalog server or PR needed. Listings exist only while FTorrent tabs are online.
              </li>
            </ul>
          </section>

          {/* Blacklist Inspector — Yellow notepad card (hidden until re-enabled) */}
          {SHOW_BLACKLIST_INSPECTOR && (
          <section
            id="blacklist"
            className="scroll-mt-20 ref-tape space-y-4 border-[1.5px] border-[var(--ink)] bg-[#fff2b2] p-5 shadow-[4px_4px_0px_#171717]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5" />
                  <h2 className="font-display text-2xl font-bold">blacklist.json Inspector</h2>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-soft)]">
                  Mode: <strong className="uppercase">{blacklist?.mode || 'loading'}</strong>
                  {blacklist?.fetchedAt && ` · Checked ${formatRelativeTime(blacklist.fetchedAt)}`}
                </p>
              </div>
              <button
                type="button"
                disabled={blacklistLoading}
                onClick={() => void refreshBlacklist()}
                className="ref-btn-light inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] font-bold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${blacklistLoading ? 'animate-spin' : ''}`} />
                <span>Re-sync</span>
              </button>
            </div>

            {blacklist?.error && (
              <div className="border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-[11px]">
                {blacklist.error}
              </div>
            )}

            <form onSubmit={handleSaveUrl} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={blacklistUrl || DEFAULT_BLACKLIST_URL}
                className="flex-1 border-[1.5px] border-[var(--ink)] bg-white px-3 py-2 font-mono text-xs focus:outline-none"
              />
              <button
                type="submit"
                className="ref-btn-dark px-4 py-2 font-mono text-xs font-bold uppercase"
              >
                Set Source URL
              </button>
            </form>

            <div className="border-[1.5px] border-[var(--ink)] bg-white p-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                <span>Test Infohash Against Blacklist</span>
                <button
                  type="button"
                  onClick={() => {
                    setTestHash('000000000000000000000000000000000000dead');
                    setTested(true);
                  }}
                  className="text-[#2563eb] underline underline-offset-2"
                >
                  Load test fixture hash
                </button>
              </div>
              <input
                type="text"
                value={testHash}
                onChange={(e) => {
                  setTestHash(e.target.value);
                  setTested(true);
                }}
                placeholder="Paste 40-char infohash to test…"
                className="w-full border-[1.5px] border-[var(--ink)] bg-[#faf9f5] px-3 py-1.5 font-mono text-xs focus:outline-none"
              />
              {tested && testHash.trim() && (
                <div className="mt-2 font-mono text-[11px] font-bold">
                  {testHit ? (
                    <span className="inline-flex items-center gap-1.5 text-[#c81e3b]">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      BLOCKED ({testHit.category}): {testHit.reason}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[#15803d]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      CLEAN — not present in active blacklist.json
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="divide-y divide-[var(--paper-line)] border-[1.5px] border-[var(--ink)] bg-white">
              {(blacklist?.document.entries || []).length === 0 ? (
                <div className="px-3 py-4 font-mono text-xs text-[var(--ink-muted)]">
                  No blocked entries loaded.
                </div>
              ) : (
                blacklist?.document.entries.map((entry) => (
                  <div key={entry.infohash} className="space-y-1 px-3.5 py-2.5 font-mono text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="break-all font-bold">{entry.infohash}</span>
                      <span className="border border-[var(--ink)] bg-[#ff5c77] px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                        {entry.category}
                      </span>
                    </div>
                    <div className="text-[var(--ink-muted)]">{entry.reason}</div>
                  </div>
                ))
              )}
            </div>
          </section>
          )}

          {/* Default WSS Trackers */}
          <section id="trackers" className="scroll-mt-20 space-y-2.5">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[#16a34a]" />
              <h2 className="font-display text-2xl font-bold">Default WebSocket Trackers</h2>
            </div>
            <div className="divide-y divide-[var(--paper-line)] border-[1.5px] border-[var(--ink)] bg-white font-mono text-xs shadow-[3px_3px_0px_#171717]">
              {DEFAULT_WSS_TRACKERS.map((tr) => (
                <div key={tr} className="flex items-center justify-between px-4 py-2.5">
                  <span className="font-semibold">{tr}</span>
                  <span className="border border-[var(--ink)] bg-[#a8e8c6] px-1.5 py-0.5 text-[10px] font-bold uppercase">
                    WSS / WebRTC
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
