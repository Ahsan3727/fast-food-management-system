import fs from 'node:fs';

const target = process.argv[2];
const patchFile = process.argv[3];
let doc = fs.readFileSync(target, 'utf8');
const raw = fs.readFileSync(patchFile, 'utf8');

const blocks = raw.split(/^@@PATCH /m).slice(1);
let ok = 0;
const failed = [];
for (const block of blocks) {
  const nl = block.indexOf('\n');
  const name = block.slice(0, nl).trim();
  const rest = block.slice(nl + 1);
  const m = rest.match(/^===OLD\n([\s\S]*?)\n===NEW\n([\s\S]*?)\n===END$/m);
  if (!m) { failed.push(name + ' (malformed)'); continue; }
  const oldStr = m[1];
  const newStr = m[2];
  const count = doc.split(oldStr).length - 1;
  if (count !== 1) { failed.push(`${name} (matches: ${count})`); continue; }
  doc = doc.replace(oldStr, () => newStr);
  ok++;
}
fs.writeFileSync(target, doc);
console.log(`applied ${ok}, failed ${failed.length}`);
for (const f of failed) console.log('FAILED ' + f);
