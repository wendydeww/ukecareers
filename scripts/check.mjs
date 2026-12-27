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

// Shared-parent component invariants (see AGENTS.md & .gemini/rules/shared-components.md):
// New features/components must reuse or extend existing parent components instead of duplicating them.
const appJs = readFileSync(join(root, 'js/app.js'), 'utf8');
const countMatches = (src, re) => (src.match(re) || []).length;

if (countMatches(appJs, /<(?:span|div)\s+class="seg"/g) > 1) {
  fail('public/js/app.js: hand-rolled `.seg` markup found outside segBar() — reuse segBar()');
}
if (countMatches(appJs, /navigator\.clipboard\.writeText\(/g) > 1) {
  fail('public/js/app.js: duplicated clipboard copy logic found — reuse copyText()');
}
if (countMatches(appJs, /class="vi-r"/g) > 1) {
  fail('public/js/app.js: hand-rolled `.vi-r` row markup found outside kvRow() — reuse kvRow()');
}
if (/<button\b[^>]*>(?:(?!<\/button>).)*<a\b/gs.test(appJs)) {
  fail('public/js/app.js: nested <a> inside <button> detected — use a single interactive parent');
}
if (/style="[^"]*margin-top:\s*0\b/i.test(appJs)) {
  fail('public/js/app.js: inline `margin-top:0` found — rely on `dialog h3` / `.card > h3:first-child` CSS parents');
}
if (/style="[^"]*margin-left:\s*auto\b/i.test(appJs)) {
  fail('public/js/app.js: inline `margin-left:auto` found — `.frow > button:last-child` handles right-aligned actions');
}

for (const cssFile of ['css/base.css', 'css/theme.css']) {
  const css = readFileSync(join(root, cssFile), 'utf8');
  if (/color-mix\(\s*in\s+srgb\b/i.test(css)) {
    fail(`public/${cssFile}: use color-mix(in oklab, ...) to match design tokens`);
  }
  if (/var\(--color-border\b/.test(css)) {
    fail(`public/${cssFile}: undefined token --color-border — use var(--color-rule)`);
  }
  if (/(?:color|background|fill):\s*(?:#fff\b|#f5c518\b|#b8890a\b|#e5e5e5\b)/i.test(css)) {
    fail(`public/${cssFile}: hardcoded hex color found — use a token from tokens.css / theme.css`);
  }
}

if (failed) process.exit(1);
console.log('✓ all checks passed');
