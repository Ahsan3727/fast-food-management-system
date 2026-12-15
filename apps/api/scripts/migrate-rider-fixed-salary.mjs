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
    return;
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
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

const connection = await mongoose.createConnection(uri).asPromise();
try {
  const collection = connection.collection('riders');
  const result = await collection.updateMany(
    { $or: [{ fixedSalaryPaisa: { $exists: false } }, { fixedSalaryPaisa: null }] },
    { $set: { fixedSalaryPaisa: 0 } },
  );
  console.log(`Matched ${result.matchedCount} rider(s) missing fixedSalaryPaisa.`);
  console.log(`Modified ${result.modifiedCount} rider(s).`);
  console.log('Migration complete.');
} finally {
  await connection.close();
}
