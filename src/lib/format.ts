export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${value.toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec, 1)}/s`;
}

export function formatEta(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'unknown';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export function truncateHash(hash: string, head = 8, tail = 6): string {
  const clean = hash.trim().toLowerCase();
  if (clean.length <= head + tail + 3) return clean;
  return `${clean.slice(0, head)}…${clean.slice(-tail)}`;
}

export function formatRatio(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio < 0) return '0.00';
  return ratio.toFixed(2);
}

export function isValidInfohash(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return /^[0-9a-f]{40}$/.test(normalized) || /^[0-9a-f]{64}$/.test(normalized);
}

export function inferCategoryFromFiles(fileNames: string[]): 'video' | 'audio' | 'archive' | 'software' | 'documents' | 'dataset' | 'other' {
  if (fileNames.length === 0) return 'other';
  const exts = fileNames.map((f) => {
    const idx = f.lastIndexOf('.');
    return idx >= 0 ? f.slice(idx + 1).toLowerCase() : '';
  });
  const count = (set: string[]) => exts.filter((e) => set.includes(e)).length;
  if (count(['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v']) > 0) return 'video';
  if (count(['mp3', 'flac', 'wav', 'ogg', 'm4a', 'aac', 'opus']) > 0) return 'audio';
  if (count(['zip', 'tar', 'gz', '7z', 'rar', 'xz', 'bz2']) > 0) return 'archive';
  if (count(['iso', 'dmg', 'exe', 'msi', 'deb', 'rpm', 'appimage', 'apk', 'wasm']) > 0) return 'software';
  if (count(['csv', 'parquet', 'jsonl', 'ndjson', 'sqlite', 'db', 'tsv', 'npy']) > 0) return 'dataset';
  if (count(['pdf', 'epub', 'md', 'txt', 'doc', 'docx', 'rtf']) > 0) return 'documents';
  return 'other';
}
