import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const testingDocPath = path.join(rootDir, 'docs', 'TESTING.md');

if (!fs.existsSync(testingDocPath)) {
  console.error('FAIL check-testing-matrix: docs/TESTING.md does not exist');
  process.exit(1);
}

const content = fs.readFileSync(testingDocPath, 'utf8');
const lines = content.split(/\r?\n/);

const mappings = [];
for (const line of lines) {
  if (!line.trim().startsWith('|')) continue;
  const cells = line
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim());
  if (cells.length < 2) continue;

  const specCellIdx = cells.findIndex((c) => /^`[^`]+\.spec\.[jt]sx?`$/.test(c));
  if (specCellIdx === -1) continue;
  const specRel = cells[specCellIdx].slice(1, -1);
  const testCell = cells[specCellIdx + 1] ?? '';
  const testMatch = testCell.match(/^`+(.+?)`+$/);
  if (!testMatch) continue;
  mappings.push({ specRel, testName: testMatch[1].trim() });
}

if (mappings.length < 25) {
  console.error(`FAIL check-testing-matrix: expected >= 25 mapped rows in docs/TESTING.md, found ${mappings.length}`);
  process.exit(1);
}

let failures = 0;
const fileCache = new Map();

for (const { specRel, testName } of mappings) {
  const fullPath = path.join(rootDir, specRel);
  if (!fs.existsSync(fullPath)) {
    console.error(`MISSING SPEC FILE: ${specRel} (required by test "${testName}")`);
    failures += 1;
    continue;
  }
  if (!fileCache.has(fullPath)) {
    fileCache.set(fullPath, fs.readFileSync(fullPath, 'utf8'));
  }
  const source = fileCache.get(fullPath);
  const singleQuoted = `'${testName}'`;
  const doubleQuoted = `"${testName}"`;
  const backtickQuoted = `\`${testName}\``;
  if (!source.includes(singleQuoted) && !source.includes(doubleQuoted) && !source.includes(backtickQuoted)) {
    console.error(`MISSING TEST CASE: "${testName}" not found in ${specRel}`);
    failures += 1;
  }
}

if (failures > 0) {
  console.error(`FAIL check-testing-matrix: ${failures} missing spec(s)/test(s).`);
  process.exit(1);
}

console.log(`PASS check-testing-matrix: verified ${mappings.length} §3.2 matrix test mappings across docs/TESTING.md.`);
