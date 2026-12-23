import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const statusOnly = process.argv.includes('--status');

async function runMigrations() {
  const files = fs
    .readdirSync(__dirname)
    .filter((f) => /^\d{8}-.*\.(mjs|js)$/.test(f))
    .sort();

  const uri = process.env.MONGO_URI;
  if (!uri) {
    if (statusOnly) {
      for (const file of files) {
        console.log(`[migrations] PENDING (offline check): ${file}`);
      }
      return;
    }
    console.log('[migrations] MONGO_URI not set — skipping migrations.');
    return;
  }

  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const ledger = db.collection('migrations');

  for (const file of files) {
    const applied = await ledger.findOne({ name: file });
    if (statusOnly) {
      console.log(
        `[migrations] ${applied ? `APPLIED (${applied.appliedAt?.toISOString?.() ?? 'yes'})` : 'PENDING'}: ${file}`,
      );
      continue;
    }
    if (applied) continue;

    const mod = await import(pathToFileURL(path.join(__dirname, file)).href);
    if (typeof mod.up === 'function') {
      console.log(`[migrations] Applying ${file}...`);
      await mod.up(db);
      await ledger.insertOne({ name: file, appliedAt: new Date() });
      console.log(`[migrations] Applied ${file}`);
    }
  }

  await mongoose.disconnect();
}

runMigrations().catch(async (err) => {
  console.error('[migrations] Failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
