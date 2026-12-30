import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const destDir = path.join(root, 'public', 'vendor');
const destFile = path.join(destDir, 'webtorrent.min.js');

const candidates = [
  path.join(root, 'node_modules', 'webtorrent', 'dist', 'webtorrent.min.js'),
  path.join(root, 'node_modules', 'webtorrent', 'webtorrent.min.js'),
];

const found = candidates.find((p) => fs.existsSync(p));
if (!found) {
  console.warn('[ftorrent] webtorrent.min.js not found in node_modules/webtorrent.');
  process.exit(0);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(found, destFile);
const sizeKb = (fs.statSync(destFile).size / 1024).toFixed(1);
console.log(`[ftorrent] Copied ${path.relative(root, found)} -> ${path.relative(root, destFile)} (${sizeKb} KB)`);
