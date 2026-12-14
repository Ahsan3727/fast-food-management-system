// One-off, idempotent migration for the orders collection.
//
// Background: orders used to declare `idempotencyKey` with `unique: true`,
// which created a *global* unique index named `idempotencyKey_1`. That is wrong
// for multi-customer use: two different customers may legitimately send the
// same client-generated key. The schema now declares a per-customer compound
// partial-unique index instead.
//
// This script:
//   1. Ensures the compound index exists (creating it only if missing).
//   2. Drops the legacy global `idempotencyKey_1` index if it is still present.
//
// It is safe to run more than once. It reads MONGO_URI from apps/api/.env (when
// present) or from the process environment, and never prints the connection
// string.
//
// Usage (from apps/api):  pnpm migrate:idempotency
//      or directly:       node scripts/migrate-idempotency-index.mjs

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mongoose from 'mongoose';

const here = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.resolve(here, '..', '.env');

function loadEnv(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return; // no .env file: rely on the process environment
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

loadEnv(envPath);

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI is not set (checked process env and apps/api/.env).');
  process.exit(1);
}

const COLLECTION = 'orders';
const COMPOUND_NAME = 'customerId_1_idempotencyKey_1';
const LEGACY_NAME = 'idempotencyKey_1';
const COMPOUND_KEY = { customerId: 1, idempotencyKey: 1 };

const connection = await mongoose.createConnection(uri).asPromise();
try {
  const collection = connection.collection(COLLECTION);
  const indexes = await collection.indexes();

  const byName = new Map(indexes.map((idx) => [idx.name, idx]));
  const byKey = indexes.find(
    (idx) =>
      idx.key &&
      idx.key.customerId === 1 &&
      idx.key.idempotencyKey === 1,
  );

  // 1. Ensure the per-customer compound index exists.
  if (byKey) {
    console.log(`Compound index already present: ${byKey.name}`);
    if (byKey.name !== COMPOUND_NAME) {
      console.log(
        `  Note: the existing index is named "${byKey.name}" (expected "${COMPOUND_NAME}"). Leaving it as-is.`,
      );
    }
  } else {
    await collection.createIndex(COMPOUND_KEY, {
      name: COMPOUND_NAME,
      unique: true,
      partialFilterExpression: { idempotencyKey: { $exists: true } },
    });
    console.log(`Created compound index: ${COMPOUND_NAME}`);
  }

  // 2. Drop the legacy global unique index.
  if (byName.has(LEGACY_NAME)) {
    await collection.dropIndex(LEGACY_NAME);
    console.log(`Dropped legacy index: ${LEGACY_NAME}`);
  } else {
    console.log(`Legacy index not present: ${LEGACY_NAME}`);
  }

  console.log('Migration complete.');
} finally {
  await connection.close();
}
