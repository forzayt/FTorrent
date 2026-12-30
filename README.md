# FTorrent

**Share freely. Seed together.** A dark-themed, zero-backend P2P and torrent-based file-sharing platform built with **Next.js**, **TypeScript**, **Tailwind CSS**, **WebTorrent**, and **WebRTC**.

## Key Features

- **Zero-Copy Local Seeding (Desktop Chrome/Edge):** Uses the File System Access API (`showDirectoryPicker` / `showOpenFilePicker`) to hash and seed directly from your original local files. Only `FileSystemHandle` references (never file bytes) are saved in IndexedDB so you can re-grant read permission and resume seeding after reloads.
- **Public & Private Sharing Modes:**
  - **Public:** Checked against the community GitHub `blacklist.json`, then announced over WebRTC gossip to connected FTorrent peers and listed live in the Community Feed (newest first) — no central catalog server or PRs.
  - **Private:** Unlisted — never added to the public feed. Generates a self-contained share link encoding metadata inside the `#ft=...` URL hash fragment (never sent in HTTP request paths).
- **P2P Community Feed Gossip:** Open tabs join a shared WebRTC room via the WSS trackers (signaling only) and exchange TorrentEntry announcements peer-to-peer. New uploads propagate automatically across connected peers and cache in IndexedDB.
- **Live WebSocket Tracker Scraping:** Queries WebRTC-compatible `wss://` trackers directly from the browser for real seed/leech counts (`—` when unreachable — no fabricated metrics).
- **Contribute & Auto-Seed:** Downloads and contributions fetch pieces over WebRTC, auto-save completed files under `<infohash>/` in your granted save/seed folder, and keep seeding while the tab remains open. A granted local save/seed folder is required first; memory-only transfers are disabled and prompt for folder permission instead.
- **Community `blacklist.json` Moderation:** Fetches `blacklist.json` from GitHub with configurable custom URL, offline fallback, and an interactive inspector/tester on `/about#blacklist`.
- **Static Export (`output: 'export'`):** No custom backend or database required. Deployable to GitHub Pages, Cloudflare Pages, Netlify, or Vercel.

## Project Structure

```text
├── blacklist.json              # Community infohash blocklist (mirrored to public/)
├── scripts/
│   └── copy-webtorrent.mjs     # Copies browser ESM bundle to public/vendor/
└── src/
    ├── app/
    │   ├── page.tsx            # Community feed (search, filter tabs, sort, low-seed)
    │   ├── share/page.tsx      # Folder/file picker, Public/Private flow, blacklist gate
    │   ├── torrent/page.tsx    # Torrent details (?ih=, ?m=, or private #ft= hash)
    │   ├── transfers/page.tsx  # Live progress, bitfields, handle resume, private history
    │   └── about/page.tsx      # Browser API diagnostics, limitations, blacklist inspector
    ├── components/             # Navbar, Footer, TorrentCard, PieceBar, StatusBadge, Toasts
    ├── lib/                    # WebTorrent engine, network gossip, tracker scrape, blacklist, FS Access, IDB
    └── types/                  # Domain & WebTorrent TypeScript definitions
```

## Getting Started

```bash
npm install
npm run dev
```

Build a static production export (`out/`):

```bash
npm run build
```

> `npm install` runs `scripts/copy-webtorrent.mjs` via `postinstall` to copy `webtorrent/dist/webtorrent.min.js` into `public/vendor/webtorrent.min.js` so Next.js never hits Node polyfill errors.

## Known Browser & P2P Limitations

- **WebRTC-only swarms:** Browsers cannot open raw TCP/UDP sockets; peers must be WebRTC-capable (`wss://` trackers).
- **Tab-lifetime seeding:** Closing or suspending the tab stops active seeding until reopened and re-authorized.
- **Local save folder:** Every download requires a granted local save/seed folder; completed files auto-save under `<infohash>/` and the torrent keeps seeding automatically while the tab stays open. P2P pieces still pass through browser memory while transferring, so very large torrents can hit memory caps. The same folder is used for contributions, seeding, and local file management.
- **No central backend:** Public torrents you create are announced over WebRTC gossip to connected FTorrent peers and appear live in the Community Feed; listings only spread while FTorrent tabs are online, and there is no catalog server or database.
