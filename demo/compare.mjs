// Prints the saved Lighthouse results (demo/lighthouse-results.json) as a before/after table.
import fs from 'node:fs';

const r = JSON.parse(fs.readFileSync(new URL('./lighthouse-results.json', import.meta.url), 'utf8'));
const color = process.stdout.isTTY || process.argv.includes('--color');
const c = (k, t) => (color ? `\x1b[${k}m${t}\x1b[0m` : t);
const { 'slow-shop': a, 'fixed-shop': b } = r.sites;
const grade = (v, good, poor) => (v <= good ? '32' : v <= poor ? '33' : '31');
const rows = [
  ['Performance score', `${a.score}`, `${b.score}`, (v) => (v >= 90 ? '32' : v >= 50 ? '33' : '31')],
  ['LCP', `${(a.lcp / 1000).toFixed(1)} s`, `${(b.lcp / 1000).toFixed(1)} s`, (v) => grade(parseFloat(v), 2.5, 4)],
  ['CLS', a.cls.toFixed(3), b.cls.toFixed(3), (v) => grade(parseFloat(v), 0.1, 0.25)],
  ['FCP', `${(a.fcp / 1000).toFixed(1)} s`, `${(b.fcp / 1000).toFixed(1)} s`, (v) => grade(parseFloat(v), 1.8, 3)],
  ['TBT', `${Math.round(a.tbt)} ms`, `${Math.round(b.tbt)} ms`, (v) => grade(parseFloat(v), 200, 600)],
  ['Page weight', `${(a.bytes / 1e6).toFixed(1)} MB`, `${Math.round(b.bytes / 1e3)} KB`, () => '0'],
];
console.log(c('1', `Lighthouse ${r.tool.split('@')[1]} · ${r.mode} · median of ${r.runs} runs`), '\n');
console.log(c('2', `  ${'Metric'.padEnd(20)}${'slow-shop'.padStart(12)}${'fixed-shop'.padStart(14)}`));
for (const [name, x, y, g] of rows) {
  const val = name === 'Performance score' ? Number : (s) => s;
  console.log(`  ${name.padEnd(20)}${c(g(val(x)), x.padStart(12))}${c('1;' + g(val(y)), y.padStart(14))}`);
}
