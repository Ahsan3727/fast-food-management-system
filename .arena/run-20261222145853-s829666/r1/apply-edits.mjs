import { readFileSync, writeFileSync } from 'node:fs';

const solutionPath = 'D:/fast-food-management-system/.arena/run-20261222145853-s829666/r1/r1-m34.a082.solution.md';
const dataPath = 'D:/fast-food-management-system/.arena/run-20261222145853-s829666/r1/edits-data.txt';

const data = readFileSync(dataPath, 'utf8');
const blockRe = /<<<OLD:(\d+)>>>\n([\s\S]*?)\n<<<NEW:\1>>>\n([\s\S]*?)\n<<<END:\1>>>/g;

let content = readFileSync(solutionPath, 'utf8');
const errors = [];
let applied = 0;
let m;
while ((m = blockRe.exec(data)) !== null) {
  const id = m[1];
  const oldText = m[2];
  const newText = m[3];
  const count = content.split(oldText).length - 1;
  if (count !== 1) {
    errors.push(`#${id}: expected 1 occurrence, found ${count}`);
    continue;
  }
  content = content.replace(oldText, () => newText);
  applied++;
}

if (errors.length > 0) {
  console.error('FAILED (nothing written):');
  for (const e of errors) console.error('  ' + e);
  process.exit(1);
}

writeFileSync(solutionPath, content, 'utf8');
console.log(`OK: ${applied} replacements applied`);
