import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scan, mdReport } from '../plugins/web-vitals-audit/skills/web-vitals-audit/scripts/scan.mjs';

const SCAN = 'plugins/web-vitals-audit/skills/web-vitals-audit/scripts/scan.mjs';
const codes = (r) => [...new Set(r.findings.map((f) => f.code))].sort();
const tmp = (files) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wva-'));
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, name)), { recursive: true });
    fs.writeFileSync(path.join(d, name), body);
  }
  return d;
};

test('slow shop: 11 checks fire', () => {
  assert.deepEqual(codes(scan('examples/slow-shop')), ['W01', 'W03', 'W04', 'W05', 'W06', 'W07', 'W08', 'W09', 'W10', 'W11', 'W14']);
});

test('slow shop: findings point at the right lines', () => {
  const f = scan('examples/slow-shop').findings;
  const at = (c) => f.filter((x) => x.code === c).map((x) => `${x.file}${x.line ? ':' + x.line : ''}`);
  assert.deepEqual(at('W01'), ['index.html:14']);
  assert.deepEqual(at('W04'), ['index.html:9']);
  assert.deepEqual(at('W06'), ['css/style.css:1']);
  assert.deepEqual(at('W09'), ['js/app.js:2']);
  assert.deepEqual(at('W11'), ['index.html:26']);
  assert.deepEqual(at('W14'), ['js/analytics.js:3']);
  assert.equal(at('W03').length, 7);
  assert.ok(at('W07').includes('img/hero.jpg'));
});

test('fixed shop: no findings', () => {
  assert.deepEqual(scan('examples/fixed-shop').findings, []);
});

test('W02: hero without fetchpriority; Next.js priority counts', () => {
  assert.deepEqual(codes(scan(tmp({ 'index.html': '<h1>x</h1><img src="a.webp" width="10" height="10">' }))), ['W02']);
  assert.deepEqual(codes(scan(tmp({ 'app/page.tsx': 'export default () => <Image src="/a.webp" width={10} height={10} priority />' }))), []);
});

test('W12: raw <img> in a Next.js app', () => {
  const d = tmp({ 'package.json': '{"dependencies":{"next":"16.0.0"}}', 'components/Card.tsx': '<img src="/a.webp" width={10} height={10} />' });
  assert.deepEqual(codes(scan(d)), ['W12']);
});

test('W13: many images, none lazy', () => {
  const imgs = Array.from({ length: 5 }, (_, i) => `<img src="${i}.webp" width="1" height="1" ${i ? '' : 'fetchpriority="high"'}>`).join('');
  assert.deepEqual(codes(scan(tmp({ 'index.html': `<h1>x</h1>${imgs}` }))), ['W13']);
});

test('W05 Google Fonts URL and W08 preconnect pairs', () => {
  const head = (extra) => `<html><head>${extra}<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter"></head><body></body></html>`;
  assert.deepEqual(codes(scan(tmp({ 'index.html': head('') }))), ['W05', 'W08']);
  const ok = head('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>')
    .replace('Inter"', 'Inter&display=swap"');
  assert.deepEqual(codes(scan(tmp({ 'index.html': ok }))), []);
});

test('W09 passive on a later line, W14 small chunks are fine', () => {
  const d = tmp({ 'a.js': "addEventListener('scroll', () => {\n  x();\n}, { passive: true });\nwhile (performance.now() - s < 10) {}\n" });
  assert.deepEqual(scan(d).findings, []);
  const bad = tmp({ 'a.js': "addEventListener('wheel', h);\nwhile (Date.now() - s < budget) {}\n" });
  assert.deepEqual(codes(scan(bad)), ['W09', 'W14']);
});

test('async/defer/module scripts are not render-blocking; comments are ignored', () => {
  const d = tmp({ 'index.html': '<head><script src="a.js" defer></script><script type="module" src="b.js"></script><script async src="c.js"></script></head>\n<!-- document.write("x") -->' });
  assert.deepEqual(scan(d).findings, []);
});

test('W07: big WebP under 500 KB is fine, big JPEG is not', () => {
  const d = tmp({ 'a.webp': Buffer.alloc(300_000), 'b.jpg': Buffer.alloc(300_000) });
  assert.deepEqual(scan(d).findings.map((f) => f.file), ['b.jpg']);
});

test('CLI: exit code, --short, --md, --json', () => {
  const md = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wva-')), 'r.md');
  const r = spawnSync(process.execPath, [SCAN, 'examples/slow-shop', '--short', `--md=${md}`], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stdout, /24 findings in 11 checks: 17 high, 6 medium, 1 low/);
  assert.equal(r.stdout.split('\n').filter((l) => /^(HIGH|MEDIUM|LOW) /.test(l)).length, 11);
  assert.match(fs.readFileSync(md, 'utf8'), /## W01 · HIGH · LCP/);
  assert.equal(spawnSync(process.execPath, [SCAN, 'examples/fixed-shop']).status, 0);
  const j = JSON.parse(spawnSync(process.execPath, [SCAN, 'examples/fixed-shop', '--json'], { encoding: 'utf8' }).stdout);
  assert.deepEqual(j.findings, []);
  assert.match(mdReport(scan('examples/fixed-shop')), /No static Core Web Vitals issues/);
});
