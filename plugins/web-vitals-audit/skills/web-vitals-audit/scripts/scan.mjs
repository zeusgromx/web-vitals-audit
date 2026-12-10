#!/usr/bin/env node
// Core Web Vitals static scanner: finds code patterns that hurt LCP, CLS and INP. Zero dependencies.
//   node scan.mjs <project dir> [--short] [--json] [--md=WEB-VITALS-REPORT.md] [--color]
// Static analysis only: it finds likely causes, it does not measure. Confirm with Lighthouse or field data.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CODE_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.vue', '.svelte', '.astro', '.php', '.css', '.scss', '.liquid', '.njk', '.hbs', '.erb']);
const IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp']);
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.nuxt', 'out', 'coverage', 'vendor', '.venv', '.svelte-kit', '.vercel', '.output']);
const LEVEL = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' };

export const RULES = {
  W01: { level: 'high', metric: 'LCP', title: 'Likely LCP image is lazy-loaded',
    fix: 'Never lazy-load the first, above-the-fold image. Remove loading="lazy" and add fetchpriority="high" (Next.js: priority).' },
  W02: { level: 'medium', metric: 'LCP', title: 'Likely LCP image has no fetchpriority="high"',
    fix: 'Add fetchpriority="high" to the hero image so the browser fetches it before other images (Next.js: <Image priority>).' },
  W03: { level: 'high', metric: 'CLS', title: 'Image, video or iframe without width and height',
    fix: 'Set width and height attributes (or CSS aspect-ratio) so the browser reserves space before the media loads.' },
  W04: { level: 'high', metric: 'LCP', title: 'Render-blocking script in <head>',
    fix: 'Add defer (or async for independent scripts), use type="module", or move the script to the end of <body>.' },
  W05: { level: 'medium', metric: 'CLS', title: 'Web font without font-display',
    fix: 'Add font-display: swap (or optional) to @font-face, or &display=swap to the Google Fonts URL; consider size-adjust fallbacks.' },
  W06: { level: 'medium', metric: 'LCP', title: 'CSS @import chains stylesheet requests',
    fix: 'Replace @import with <link rel="stylesheet"> tags or bundle the CSS; @import is discovered late and blocks rendering.' },
  W07: { level: 'high', metric: 'LCP', title: 'Oversized image file',
    fix: 'Resize to the displayed size, serve AVIF/WebP, and use srcset/sizes for responsive images. Aim for under ~200 KB for hero images.' },
  W08: { level: 'low', metric: 'LCP', title: 'Third-party origin in <head> without preconnect',
    fix: 'Add <link rel="preconnect" href="https://origin" crossorigin> for critical third-party origins (fonts, CDNs), or self-host them.' },
  W09: { level: 'medium', metric: 'INP', title: 'Scroll/touch/wheel listener is not passive',
    fix: 'Pass { passive: true } so the browser does not wait for the handler before scrolling; throttle work with requestAnimationFrame.' },
  W10: { level: 'medium', metric: 'INP', title: 'Heavy dependency inflates JavaScript',
    fix: 'Replace moment with date-fns/dayjs or Intl, import single lodash functions (lodash-es or lodash/x), and drop jQuery where possible.' },
  W11: { level: 'high', metric: 'INP', title: 'document.write or synchronous XHR blocks the main thread',
    fix: 'Remove document.write; use fetch() or async XMLHttpRequest. Both block parsing and interaction.' },
  W12: { level: 'medium', metric: 'LCP', title: 'Next.js page uses raw <img> instead of next/image',
    fix: 'Use next/image for automatic sizing, modern formats, lazy-loading and priority hints.' },
  W13: { level: 'low', metric: 'LCP', title: 'Many images and none lazy-loaded',
    fix: 'Add loading="lazy" to below-the-fold images (not the hero) to save bandwidth for the LCP resource.' },
  W14: { level: 'medium', metric: 'INP', title: 'Main-thread blocking loop in page script',
    fix: 'Break long synchronous work into chunks (scheduler.yield(), setTimeout, requestIdleCallback) or move it to a Web Worker.' },
};

function files(root) {
  const code = [], images = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP.has(e.name) && !e.name.startsWith('.')) walk(p); continue; }
      const ext = path.extname(e.name).toLowerCase();
      if (CODE_EXT.has(ext) || e.name === 'package.json') code.push(p);
      else if (IMG_EXT.has(ext)) images.push(p);
    }
  };
  walk(root);
  return { code: code.sort(), images: images.sort() };
}

const IMG_TAG = /<(img|Image)\b[^>]*>/g;
const MEDIA_TAG = /<(img|video|iframe)\b[^>]*>/gi;
const attr = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*(\\{[^}]*\\}|"[^"]*"|'[^']*'|[^\\s>]+)`, 'i').exec(tag)?.[1]?.replace(/^["'{]|["'}]$/g, '');
const has = (tag, name) => new RegExp(`\\b${name}\\b`, 'i').test(tag);
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const looksLikePage = (f, text) => /\.(html?|astro|vue|svelte)$/i.test(f) || /(^|[\\/])(page|index|layout|home|hero|landing)\.[jt]sx?$/i.test(f) || /<h1\b/i.test(text);

export function scan(root) {
  const findings = [];
  const add = (code, file, line, evidence) =>
    findings.push({ code, ...RULES[code], file: file && path.relative(root, file).replace(/\\/g, '/'), line, evidence: evidence?.trim().replace(/\s+/g, ' ').slice(0, 140) });

  const { code, images } = files(root);
  const contents = new Map(code.map((f) => [f, fs.readFileSync(f, 'utf8')]));
  const all = [...contents.values()].join('\n');
  let usesNext = false;

  for (const [f, text] of contents) {
    if (path.basename(f) === 'package.json') {
      try {
        const deps = { ...JSON.parse(text).dependencies };
        usesNext ||= 'next' in deps;
        const lines = text.split(/\r?\n/);
        for (const name of ['moment', 'jquery', 'lodash']) {
          if (!(name in deps)) continue;
          const i = lines.findIndex((s) => s.includes(`"${name}"`));
          add('W10', f, i + 1, lines[i]);
        }
      } catch {}
    }
  }

  for (const [f, text] of contents) {
    const ext = path.extname(f).toLowerCase();
    if (path.basename(f) === 'package.json') continue;

    // Media tags: dimensions, LCP candidate, lazy-loading.
    const imgs = [...text.matchAll(IMG_TAG)];
    if (looksLikePage(f, text) && imgs.length) {
      const [first] = imgs;
      const tag = first[0];
      const isNextImage = first[1] === 'Image';
      if (attr(tag, 'loading') === 'lazy') add('W01', f, lineOf(text, first.index), tag);
      else if (!/high/i.test(attr(tag, 'fetchpriority') ?? attr(tag, 'fetchPriority') ?? '') && !(isNextImage && has(tag, 'priority')))
        add('W02', f, lineOf(text, first.index), tag);
      if (imgs.length >= 4 && !imgs.some((m) => /lazy/i.test(attr(m[0], 'loading') ?? '')) && !imgs.some((m) => m[1] === 'Image'))
        add('W13', f, lineOf(text, imgs[1].index), imgs[1][0]);
    }
    for (const m of text.matchAll(MEDIA_TAG)) {
      const tag = m[0];
      const sized = (attr(tag, 'width') && attr(tag, 'height')) || /aspect-ratio|aspectRatio/i.test(tag) || /\bfill\b/.test(tag);
      if (!sized && !/type=["']hidden/i.test(tag)) add('W03', f, lineOf(text, m.index), tag);
    }
    if (usesNext && /\.(jsx|tsx)$/.test(ext)) {
      for (const m of text.matchAll(/<img\b[^>]*>/g)) add('W12', f, lineOf(text, m.index), m[0]);
    }

    // Render-blocking scripts in <head>.
    const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(text);
    if (head) {
      const headStart = head.index + head[0].indexOf(head[1]);
      for (const m of head[1].matchAll(/<script\b[^>]*\bsrc\s*=[^>]*>/gi)) {
        if (!/\b(async|defer)\b|type\s*=\s*["']module["']/i.test(m[0])) add('W04', f, lineOf(text, headStart + m.index), m[0]);
      }
      // Third-party origins in <head> without preconnect.
      const origins = new Set([...head[1].matchAll(/<(?:link|script)\b[^>]*\b(?:href|src)\s*=\s*["'](https:\/\/[^/"']+)/gi)].map((m) => m[1]));
      for (const o of origins) {
        const pre = new RegExp(`rel=["'](preconnect|dns-prefetch)["'][^>]*href=["']${o.replace(/[.]/g, '\\.')}|href=["']${o.replace(/[.]/g, '\\.')}["'][^>]*rel=["'](preconnect|dns-prefetch)`, 'i');
        const fontsPair = o === 'https://fonts.googleapis.com' && !/preconnect[^>]*fonts\.gstatic\.com|fonts\.gstatic\.com[^>]*preconnect/i.test(head[1]);
        if (!pre.test(head[1]) || fontsPair) {
          const i = head[1].indexOf(o);
          add('W08', f, lineOf(text, headStart + i), o);
        }
      }
    }

    const lines = text.split(/\r?\n/);
    lines.forEach((s, i) => {
      const n = i + 1;
      if (/^\s*(\/\/|\*|\/\*|<!--)/.test(s)) return;
      if (/fonts\.googleapis\.com\/css/.test(s) && !/display=/.test(s)) add('W05', f, n, s);
      if (/^\s*@import\s+(url\()?["']?[^"');]+\.css|^\s*@import\s+url\(\s*["']?https?:/.test(s) && /\.(css|scss|html?|vue|svelte|astro)$/.test(ext)) add('W06', f, n, s);
      if (/addEventListener\(\s*["'](scroll|touchstart|touchmove|wheel|mousewheel)["']/.test(s)) {
        // The options object may be on a later line: look ahead until the next listener (at most 15 lines).
        const ahead = [s, ...lines.slice(i + 1, i + 15)].join('\n').split(/addEventListener\(/).slice(0, 2).join('');
        if (!/passive\s*:\s*true/.test(ahead)) add('W09', f, n, s);
      }
      if (/\bdocument\.write(ln)?\s*\(/.test(s) || /\.open\(\s*["'](GET|POST|PUT|DELETE)["']\s*,[^)]*,\s*false\s*\)/i.test(s)) add('W11', f, n, s);
      if (/import\s+\w+\s+from\s+["']lodash["']|require\(\s*["']lodash["']\s*\)|import\s+\*\s+as\s+\w+\s+from\s+["']lodash["']/.test(s)) add('W10', f, n, s);
      // Busy-wait loops: flag a time budget of 50 ms or more (a long task), or an unknown budget.
      const busy = /while\s*\(\s*(?:performance|Date)\.now\(\)\s*-\s*\w+\s*<\s*([\w.]+)/.exec(s);
      if ((busy && !(Number(busy[1]) < 50)) || /for\s*\(\s*let\s+\w+\s*=\s*0\s*;\s*\w+\s*<\s*\d{7,}/.test(s)) add('W14', f, n, s);
    });

    // @font-face without font-display (CSS may span lines).
    for (const m of text.matchAll(/@font-face\s*\{[^}]*\}/g)) {
      if (!/font-display\s*:/.test(m[0])) add('W05', f, lineOf(text, m.index), m[0]);
    }
  }

  for (const img of images) {
    const size = fs.statSync(img).size;
    const ext = path.extname(img).toLowerCase();
    if (size > 500_000 || (size > 200_000 && !['.webp', '.avif'].includes(ext))) {
      add('W07', img, undefined, `${(size / 1024).toFixed(0)} KB ${ext.slice(1).toUpperCase()}`);
    }
  }

  // Deduplicate identical lodash findings (package.json + import is fine; same line twice is not).
  const seen = new Set();
  const unique = findings.filter((x) => { const k = `${x.code}|${x.file}|${x.line}`; return seen.has(k) ? false : seen.add(k); });
  const order = { high: 0, medium: 1, low: 2 };
  unique.sort((a, b) => order[a.level] - order[b.level] || a.code.localeCompare(b.code) || (a.file ?? '').localeCompare(b.file ?? '') || (a.line ?? 0) - (b.line ?? 0));
  return { root, files: code.length + images.length, findings: unique };
}

function group(findings) {
  const g = new Map();
  for (const f of findings) {
    if (!g.has(f.code)) g.set(f.code, { ...f, places: [] });
    g.get(f.code).places.push(f);
  }
  return [...g.values()];
}

export function summary(findings) {
  const n = (l) => findings.filter((f) => f.level === l).length;
  const by = (m) => new Set(findings.filter((f) => f.metric === m).map((f) => f.code)).size;
  return `${findings.length} findings in ${group(findings).length} checks: ${n('high')} high, ${n('medium')} medium, ${n('low')} low ` +
    `(LCP ${by('LCP')}, CLS ${by('CLS')}, INP ${by('INP')} checks).`;
}

const where = (p) => (p.file ? `${p.file}${p.line ? `:${p.line}` : ''}` : 'project');

export function textReport({ root, files, findings }, color = false, short = false) {
  const c = (k, t) => (color ? `\x1b[${k}m${t}\x1b[0m` : t);
  const col = { high: '1;31', medium: '1;33', low: '1;36' };
  const out = [c('1', `Core Web Vitals scan — ${path.basename(path.resolve(root))} (${files} files)`), ''];
  for (const g of group(findings)) {
    if (short) {
      const loc = `${where(g.places[0])}${g.places.length > 1 ? ` +${g.places.length - 1}` : ''}`;
      out.push(`${c(col[g.level], LEVEL[g.level].padEnd(6))} ${c('1', g.code)} ${c('35', g.metric.padEnd(3))} ${g.title.padEnd(58)} ${c('36', loc)}`);
      continue;
    }
    out.push(`${c(col[g.level], `[${LEVEL[g.level]}]`)} ${c('1', `${g.code} ${g.metric}: ${g.title}`)}`);
    for (const p of g.places.slice(0, 4)) out.push(`  ${c('36', where(p))}  ${c('2', p.evidence ?? '')}`);
    if (g.places.length > 4) out.push(c('2', `  … and ${g.places.length - 4} more`));
    out.push(`  ${c('2', 'Fix:')} ${g.fix}`, '');
  }
  if (short && findings.length) out.push('');
  out.push(findings.length ? c('1', summary(findings)) : c('1;32', 'No static Core Web Vitals issues found.'));
  if (!short) out.push(c('2', 'Static analysis finds likely causes; confirm with Lighthouse (lab) and CrUX / RUM (field) data.'));
  return out.join('\n');
}

export function mdReport(result) {
  const out = ['# Core Web Vitals report', '', `Project: \`${path.basename(path.resolve(result.root))}\` · ${result.files} files scanned · ${new Date().toISOString().slice(0, 10)}`, '',
    '> Static analysis: these are likely causes, not measurements. Confirm with Lighthouse and field data (CrUX, RUM).', '',
    result.findings.length ? `**${summary(result.findings)}**` : '**No static Core Web Vitals issues found.**', ''];
  for (const g of group(result.findings)) {
    out.push(`## ${g.code} · ${LEVEL[g.level]} · ${g.metric} · ${g.title}`, '');
    for (const p of g.places) out.push(`- \`${where(p)}\`${p.evidence ? ` — \`${p.evidence.replace(/`/g, "'")}\`` : ''}`);
    out.push('', `**Fix:** ${g.fix}`, '');
  }
  return out.join('\n');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const args = process.argv.slice(2);
  const root = args.find((a) => !a.startsWith('--'));
  if (!root || !fs.existsSync(root)) {
    console.error('Usage: node scan.mjs <project dir> [--short] [--json] [--md=WEB-VITALS-REPORT.md] [--color]');
    process.exit(1);
  }
  const result = scan(root);
  const md = args.find((a) => a.startsWith('--md='))?.slice(5);
  if (md) fs.writeFileSync(md, mdReport(result));
  if (args.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else console.log(textReport(result, process.stdout.isTTY || args.includes('--color'), args.includes('--short')));
  process.exitCode = result.findings.some((f) => f.level === 'high') ? 2 : 0;
}
