#!/usr/bin/env node
// tools/perf/live-thirdparty.mjs — TASK-121. Signed-out, read-only load of the PUBLIC site to measure what the
// in-page Firebase fake cannot: real SDK/App Check/reCAPTCHA/Sentry downloads and when DOMContentLoaded fires.
// No sign-in, no writes. Mobile profile via CDP (page-level throttling; service-worker fetches are not throttled).
//   node tools/perf/live-thirdparty.mjs [--url https://shinyamadasan.github.io/Meal-Prep/] [--runs 3]
import { chromium } from '@playwright/test';
const arg = (n, f) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : f; };
const URL_ = arg('url', 'https://shinyamadasan.github.io/Meal-Prep/'), RUNS = Number(arg('runs', 3));
const browser = await chromium.launch({ headless: true });
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
const rows = { cold: [], warm: [] };
for (let i = 0; i < RUNS; i++) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const kind of ['cold', 'warm']) {
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: 9e6 / 8, uploadThroughput: 9e6 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const byHost = {};
    const sizes = new Map();
    cdp.on('Network.responseReceived', (e) => sizes.set(e.requestId, new URL(e.response.url).host));
    cdp.on('Network.loadingFinished', (e) => { const h = sizes.get(e.requestId) || '?'; (byHost[h] ||= { n: 0, kB: 0 }); byHost[h].n++; byHost[h].kB += e.encodedDataLength / 1024; });
    await page.goto(URL_, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.firebase && window.firebase.auth, null, { timeout: 60000 });
    await page.waitForTimeout(4000);
    const t = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint');
      return { fcp: Math.round(fcp ? fcp.startTime : -1), dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }; });
    rows[kind].push({ ...t, byHost: Object.fromEntries(Object.entries(byHost).map(([h, v]) => [h, `${v.n} req ${Math.round(v.kB)} kB`])) });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
for (const kind of ['cold', 'warm']) {
  const r = rows[kind];
  console.log(`${kind}: fcp ${median(r.map((x) => x.fcp))} ms, DOMContentLoaded ${median(r.map((x) => x.dcl))} ms, load ${median(r.map((x) => x.load))} ms`);
  console.log('  ' + JSON.stringify(r[0].byHost));
}
