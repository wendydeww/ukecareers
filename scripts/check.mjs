// Static checks: every local file tracker.html references exists, and every JS file parses.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const root = 'public';
let failed = 0;
const fail = (m) => {
  console.error('✗ ' + m);
  failed++;
};

const html = readFileSync(join(root, 'tracker.html'), 'utf8');
for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (/^(https?:|data:|#)/.test(ref)) continue;
  if (!existsSync(join(root, ref.split('?')[0]))) fail(`tracker.html references missing file: ${ref}`);
}

const walk = (d) =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
for (const f of walk(root).filter((f) => f.endsWith('.js'))) {
  try {
    new vm.Script(readFileSync(f, 'utf8'), { filename: f });
  } catch (e) {
    fail(`${f}: ${e.message}`);
  }
}

if (failed) process.exit(1);
console.log('✓ all checks passed');
