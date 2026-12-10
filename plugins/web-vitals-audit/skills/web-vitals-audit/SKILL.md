---
name: web-vitals-audit
description: Finds and fixes Core Web Vitals problems (LCP, CLS, INP) in a website's code. Use when the user asks to make a site faster, improve PageSpeed/Lighthouse scores, fix Core Web Vitals, LCP, CLS, INP, layout shift, slow loading, render-blocking resources, large images, or "why is my site slow".
---

# Web Vitals audit

I find the code-level causes of poor Core Web Vitals, fix them with the user's approval, and verify the
result with a measurement. I work in the user's language.

**Targets (75th percentile of real users):** LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.
Check web.dev/articles/vitals if the user asks whether thresholds changed.

## Process
1. **Recon:** framework (static, Next.js, Nuxt, Astro, SvelteKit, WordPress theme…), how it is built and
   served, which pages matter most (home, product, article templates).
2. **Measure first, if possible:**
   - Field data beats lab data. If the site is public, PageSpeed Insights (CrUX) shows what real users see.
   - Lab: Lighthouse on a local or preview URL (`npx lighthouse <url> --only-categories=performance`).
     Ask before installing or downloading tools. Note: Lighthouse reports TBT, not INP; INP needs interaction
     (field data or the web-vitals library).
   - If nothing can be measured, say so and continue with static analysis only.
3. **Static scan:** `node <skill dir>/scripts/scan.mjs <project> --md=WEB-VITALS-REPORT.md`.
   Open each finding in context; drop false positives and say why.
4. **Find the LCP element** of each key template (hero image, heading, video poster) and trace what
   delays it: discovery (lazy-loading, CSS background, JS-inserted), priority, size, render-blocking resources.
5. **Plan:** list the changes grouped by metric with the expected effect; get approval for anything that
   changes visuals, third-party tags or the build.
6. **Fix, then re-scan and re-measure.** Report before/after numbers honestly, including what did not move.

## Static checks (scanner codes)
| Code | Metric | Check |
|---|---|---|
| W01 | LCP | First image lazy-loaded |
| W02 | LCP | First image without `fetchpriority="high"` |
| W03 | CLS | `<img>`/`<video>`/`<iframe>` without width/height or aspect-ratio |
| W04 | LCP | Render-blocking `<script src>` in `<head>` |
| W05 | CLS | Web font without `font-display` |
| W06 | LCP | CSS `@import` |
| W07 | LCP | Image file > 200 KB (JPEG/PNG) or > 500 KB (any) |
| W08 | LCP | Third-party origin in `<head>` without preconnect |
| W09 | INP | Non-passive scroll/touch/wheel listener |
| W10 | INP | Heavy dependency (moment, full lodash, jQuery) |
| W11 | INP | `document.write` or synchronous XHR |
| W12 | LCP | Raw `<img>` in a Next.js app |
| W13 | LCP | Many images, none lazy-loaded |
| W14 | INP | Busy-wait / long synchronous loop |

## What the scanner cannot see (check by hand)
- **LCP:** hero set as CSS `background-image` or inserted by JS (late discovery → add `<link rel="preload">`);
  slow server response (TTFB); client-side rendering of the main content; A/B testing or consent scripts hiding the page.
- **CLS:** content inserted above existing content after load (banners, cookie bars, ads, embeds) → reserve
  space with `min-height` or overlay it; images in CSS without aspect-ratio; late font swaps with very different
  metrics (use `size-adjust`/`ascent-override` fallbacks); animations of `top/left/height` instead of `transform`.
- **INP:** heavy event handlers (do the visual update first, defer the rest with `scheduler.yield()` or
  `setTimeout`); large React re-renders (memoize, split state, `useTransition`); hydration cost; third-party
  tags (load after interaction or via a web worker such as Partytown).

## Fix patterns
- **Hero image:** correct size (`srcset`/`sizes`), AVIF/WebP, `width`/`height`, `fetchpriority="high"`, no `loading="lazy"`.
  Next.js: `<Image priority sizes="100vw">`.
- **Below-the-fold images:** `loading="lazy" decoding="async"` with dimensions.
- **Scripts:** `defer` by default, `async` for independent tags, move non-critical tags after load or interaction.
- **CSS:** inline critical CSS for large sites; replace `@import` with `<link>`; remove unused CSS.
- **Fonts:** self-host or preconnect; `font-display: swap` (or `optional` for zero CLS); preload only the one
  critical font file.
- **Long tasks:** split work into ~50 ms chunks and yield; move pure computation to a Web Worker.

## Report
`WEB-VITALS-REPORT.md`: measurements before/after (state tool, version, device and throttling), the LCP element per
template, fixed findings, remaining findings with reasons, and what needs field data to confirm.
