#!/usr/bin/env node
/**
 * Validates all .env.example schemas across apps and verifies no Lahore
 * legacy coordinates remain anywhere in tracked configuration examples.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseEnv(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const map = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    map.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim());
  }
  return map;
}

const checks = [
  {
    file: 'apps/api/.env.example',
    required: [
      'PORT',
      'NODE_ENV',
      'MONGO_URI',
      'JWT_SECRET',
      'JWT_REFRESH_SECRET',
      'SETTLEMENT_QR_SECRET',
      'OTP_PEPPER_SECRET',
      'CORS_ORIGINS',
      'RESTAURANT_LAT',
      'RESTAURANT_LNG',
    ],
    validate: (m) => {
      if (m.get('NODE_ENV') !== 'development') return 'apps/api/.env.example NODE_ENV must be development';
      if (m.get('RESTAURANT_LAT') !== '31.7200' || m.get('RESTAURANT_LNG') !== '72.9789') {
        return 'apps/api/.env.example must use Chiniot coordinates (31.7200, 72.9789)';
      }
      return null;
    },
  },
  ...['apps/customer/.env.example', 'apps/admin/.env.example', 'apps/rider/.env.example'].map((file) => ({
    file,
    required: ['VITE_API_URL', 'VITE_SOCKET_URL', 'VITE_RESTAURANT_LAT', 'VITE_RESTAURANT_LNG', 'VITE_MAP_TILE_URL'],
    validate: (m) => {
      if (m.get('VITE_RESTAURANT_LAT') !== '31.7200' || m.get('VITE_RESTAURANT_LNG') !== '72.9789') {
        return `${file} must use Chiniot coordinates (31.7200, 72.9789)`;
      }
      return null;
    },
  })),
];

const failures = [];
for (const c of checks) {
  const full = path.join(ROOT, c.file);
  if (!fs.existsSync(full)) {
    failures.push(`Missing env schema example: ${c.file}`);
    continue;
  }
  const map = parseEnv(full);
  for (const k of c.required) {
    if (!map.has(k)) failures.push(`${c.file} missing required key ${k}`);
  }
  const err = c.validate(map);
  if (err) failures.push(err);
}

const setupContent = fs.readFileSync(path.join(ROOT, 'scripts/setup-env.mjs'), 'utf8');
if (setupContent.includes('31.5204') || setupContent.includes('74.3587')) {
  failures.push('scripts/setup-env.mjs still contains legacy Lahore coordinates');
}

if (failures.length > 0) {
  console.error('env:check FAILED:\n' + failures.map((f) => ` - ${f}`).join('\n'));
  process.exit(1);
}
console.log('PASS env:check — all 4 app env schemas valid and pinned to Chiniot defaults.');
