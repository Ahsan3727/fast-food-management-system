#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const BUDGETS = [
  { app: 'customer', dir: 'apps/customer/dist', maxInitialGzipBytes: 180 * 1024, forbidMapPreload: true },
  { app: 'rider', dir: 'apps/rider/dist', maxInitialGzipBytes: 180 * 1024, forbidMapPreload: true },
  { app: 'admin', dir: 'apps/admin/dist', maxInitialGzipBytes: 200 * 1024, forbidMapPreload: false },
];

let failed = false;

for (const b of BUDGETS) {
  const indexHtmlPath = path.join(ROOT, b.dir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    console.warn(`SKIP ${b.app}: ${indexHtmlPath} not built yet`);
    continue;
  }
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const scriptMatches = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  const uniqueAssets = [...new Set(scriptMatches)];

  let initialGzip = 0;
  for (const relAsset of uniqueAssets) {
    if (b.forbidMapPreload && relAsset.includes('maps')) {
      console.error(`FAIL ${b.app}: initial HTML preloads map chunk (${relAsset}) — PF-02`);
      failed = true;
    }
    const assetPath = path.join(ROOT, b.dir, relAsset);
    if (fs.existsSync(assetPath)) {
      initialGzip += zlib.gzipSync(fs.readFileSync(assetPath)).length;
    }
  }

  const kb = (initialGzip / 1024).toFixed(1);
  const limitKb = (b.maxInitialGzipBytes / 1024).toFixed(1);
  if (initialGzip > b.maxInitialGzipBytes) {
    console.error(`FAIL ${b.app}: initial JS is ${kb} KB gzip (budget <= ${limitKb} KB)`);
    failed = true;
  } else {
    console.log(`PASS ${b.app}: initial JS is ${kb} KB gzip (budget <= ${limitKb} KB)`);
  }
}

if (failed && process.argv.includes('--strict')) {
  process.exit(1);
}
