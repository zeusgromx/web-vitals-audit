# ⚡ web-vitals-audit

**Ask your AI coding agent "why is my site slow?" and get the Core Web Vitals fixed in your code.**

`web-vitals-audit` is a Claude Code skill (works with other agents too) plus a zero-dependency scanner.
It finds the code patterns behind poor **LCP**, **CLS** and **INP** — lazy-loaded hero images, unsized
media, render-blocking scripts, fonts without `font-display`, CSS `@import`, oversized images, non-passive
listeners, long tasks — fixes them with your approval and re-measures.

![web-vitals-audit demo: 24 findings on a slow shop, zero on the fixed version, Lighthouse 71 to 99](assets/demo.gif)

<sub>Real scanner and Lighthouse output on [`examples/slow-shop`](examples/slow-shop) (deliberately slow) and
[`examples/fixed-shop`](examples/fixed-shop) (the same page with the fixes applied).
Reproduce: `uv run --with pillow python demo/terminal-gif.py demo/scenario.json assets/demo.gif`</sub>

## Measured results

Same page, before and after the fixes the skill applies — Lighthouse 13.8.0, mobile with simulated throttling,
median of 3 runs on a local server ([`demo/measure.mjs`](demo/measure.mjs), raw data in
[`demo/lighthouse-results.json`](demo/lighthouse-results.json)):

| Metric | slow-shop | fixed-shop |
|---|---:|---:|
| Performance score | 71 | **99** |
| LCP | 29.8 s | **2.0 s** |
| CLS | 0.063 | **0.005** |
| FCP | 2.5 s | **1.6 s** |
| Page weight | 7.4 MB | **235 KB** |

Honest notes: TBT is 0 ms for both, because the slow shop's 400 ms blocking script runs before first paint, so
it delays FCP rather than counting as blocking time; INP needs real interactions and is not measured here.
Lab numbers on a demo page are an illustration, not a promise for your site.

## Install

> 🧰 Part of **[audit-skills](https://github.com/zeusgromx/audit-skills)**: security, performance, accessibility and privacy audits in one marketplace: `/plugin marketplace add zeusgromx/audit-skills`

### Claude Code

```
/plugin marketplace add zeusgromx/web-vitals-audit
/plugin install web-vitals-audit@web-vitals-audit
```

Then, in your project: **"Audit this site's Core Web Vitals and fix what you can."**

### Other agents (Codex, Cursor, Gemini CLI, …)

Copy [`SKILL.md`](plugins/web-vitals-audit/skills/web-vitals-audit/SKILL.md) and its `scripts/` folder into your
agent's skills or rules directory.

### Scanner only (no agent, CI)

Node.js 20+, no dependencies:

```bash
git clone https://github.com/zeusgromx/web-vitals-audit
node web-vitals-audit/plugins/web-vitals-audit/skills/web-vitals-audit/scripts/scan.mjs ./my-site --short
```

| Flag | |
|---|---|
| `--short` | One line per check |
| `--md=WEB-VITALS-REPORT.md` | Write a Markdown report |
| `--json` | Machine-readable output |
| `--color` | Force ANSI colors |

Exit code is `2` when there is a high-severity finding, so it can gate a CI step.

## What it checks

| Code | Metric | Check |
|---|---|---|
| W01 | LCP | First (likely LCP) image is `loading="lazy"` |
| W02 | LCP | First image without `fetchpriority="high"` (Next.js `priority` counts) |
| W03 | CLS | `<img>`, `<video>`, `<iframe>` without `width`/`height` or aspect-ratio |
| W04 | LCP | Render-blocking `<script src>` in `<head>` |
| W05 | CLS | `@font-face` or Google Fonts URL without `font-display` |
| W06 | LCP | CSS `@import` |
| W07 | LCP | Image files over 200 KB (JPEG/PNG) or 500 KB (any format) |
| W08 | LCP | Third-party origin in `<head>` without `preconnect` |
| W09 | INP | Scroll/touch/wheel listener without `{ passive: true }` |
| W10 | INP | Heavy dependencies: moment, full lodash, jQuery |
| W11 | INP | `document.write` or synchronous XHR |
| W12 | LCP | Raw `<img>` in a Next.js app instead of `next/image` |
| W13 | LCP | Many images and none lazy-loaded |
| W14 | INP | Busy-wait / long synchronous loops |

The skill also walks the agent through what static analysis can't see: finding the actual LCP element per
template, late-discovered heroes (CSS backgrounds, JS-inserted), content injected above the fold (banners,
cookie bars, ads), font metric shifts, heavy event handlers, hydration cost and third-party tags.

Targets: **LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1** at the 75th percentile of real users.

## How it works

1. **Recon** — framework, build, key templates.
2. **Measure** — field data (PageSpeed Insights / CrUX) if the site is public, Lighthouse in the lab. The agent asks
   before installing tools.
3. **Scan** — `scan.mjs` lists likely causes with file:line; the agent checks each one in context.
4. **Plan** — changes grouped by metric, with approval for anything visual or third-party.
5. **Fix, re-scan, re-measure** — before/after numbers reported honestly, including what did not move.

## Limits

- Static analysis finds **likely causes**, not measurements. A clean scan does not mean good Core Web Vitals:
  TTFB, client-side rendering, heavy handlers and third-party tags need measurement.
- Heuristics (regex-based): expect some false positives and misses. Please report them as
  [issues](https://github.com/zeusgromx/web-vitals-audit/issues) with a minimal snippet.

## Contributing

New checks (with a failing example and a fixed example), framework-specific patterns (Nuxt, Astro, SvelteKit,
WordPress) and false-positive reports are all welcome. Run `npm test` before opening a PR.

## Related

- [security-25](https://github.com/zeusgromx/security-25) — 25-point security audit skill.
- [kvkk-audit](https://github.com/zeusgromx/kvkk-audit) — privacy compliance audit skill (Turkish KVKK).

## License

[MIT](LICENSE). If it helped, a ⭐ helps other developers find it.
