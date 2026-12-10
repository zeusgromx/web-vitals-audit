// Runs Lighthouse (mobile, simulated throttling) on both demo sites and saves the median of 3 runs.
//   node demo/measure.mjs        → demo/lighthouse-results.json
// Needs Chrome installed. Uses `npx lighthouse@13.8.0`.
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from './serve.mjs';

// Async on purpose: the demo server runs in this process and must keep answering while Lighthouse runs.
const run = promisify(exec);
const LH = 'lighthouse@13.8.0';
const RUNS = 3;
const sites = [['slow-shop', 4301], ['fixed-shop', 4302]];
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const results = { tool: LH, date: new Date().toISOString().slice(0, 10), mode: 'mobile, simulated throttling (Lighthouse defaults)', runs: RUNS, sites: {} };

for (const [name, port] of sites) {
  const server = await serve(`examples/${name}`, port);
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const out = path.join(os.tmpdir(), `lh-${name}-${i}.json`);
    await run(`npx --yes ${LH} http://127.0.0.1:${port}/ --only-categories=performance --output=json --output-path="${out}" --chrome-flags="--headless=new --disable-gpu --no-first-run" --quiet`, { maxBuffer: 1 << 26 });
    const r = JSON.parse(fs.readFileSync(out, 'utf8'));
    const a = r.audits;
    runs.push({
      score: Math.round(r.categories.performance.score * 100),
      lcp: a['largest-contentful-paint'].numericValue,
      cls: a['cumulative-layout-shift'].numericValue,
      tbt: a['total-blocking-time'].numericValue,
      fcp: a['first-contentful-paint'].numericValue,
      bytes: a['total-byte-weight'].numericValue,
      chrome: r.environment?.hostUserAgent?.match(/Chrome\/[\d.]+/)?.[0],
    });
    console.log(name, i + 1, JSON.stringify(runs.at(-1)));
  }
  server.close();
  const m = (k) => median(runs.map((r) => r[k]));
  results.sites[name] = { score: m('score'), lcp: m('lcp'), cls: m('cls'), tbt: m('tbt'), fcp: m('fcp'), bytes: m('bytes'), chrome: runs[0].chrome, all: runs };
}
fs.writeFileSync('demo/lighthouse-results.json', JSON.stringify(results, null, 2) + '\n');
console.log('saved demo/lighthouse-results.json');
