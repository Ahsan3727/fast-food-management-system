#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MAX_LINES = 400;
const WARN_LINES = 250;
// Allowlist must stay empty once WP-17 file splits complete (CQ-17).
const ALLOWLIST = new Set();

const SCAN_DIRS = [
  'apps/api/src',
  'apps/customer/src',
  'apps/admin/src',
  'apps/rider/src',
  'packages/shared-types/src',
  'packages/utils/src',
  'packages/ui/src',
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'coverage'].includes(entry.name)) continue;
      walk(full, out);
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name) && !/\.(spec|test|e2e-spec)\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const strictMode = process.argv.includes('--strict');
const overLimit = [];
const warnings = [];

for (const relDir of SCAN_DIRS) {
  for (const file of walk(path.join(ROOT, relDir))) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
    if (lines > MAX_LINES && !ALLOWLIST.has(rel)) {
      overLimit.push({ rel, lines });
    } else if (lines > WARN_LINES) {
      warnings.push({ rel, lines });
    }
  }
}

for (const { rel, lines } of warnings) {
  console.log(`WARN ${rel}: ${lines} lines (> ${WARN_LINES})`);
}
for (const { rel, lines } of overLimit) {
  console.error(`FAIL ${rel}: ${lines} lines (limit ${MAX_LINES})`);
}

if (overLimit.length > 0 && strictMode) {
  process.exit(1);
}
console.log(`Checked source file sizes: ${overLimit.length} over ${MAX_LINES} lines, ${warnings.length} warnings.`);
