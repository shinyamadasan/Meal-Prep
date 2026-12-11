#!/usr/bin/env node
// docs/perf-tab-switch/tab-hotspots.mjs — per-tab CPU hotspot harness derived from tools/perf/profile.mjs (test tooling only, loopback only).
// never shipped, never contacts production (every non-loopback request is aborted; Firebase is faked in-page).
//
//   node tools/perf/profile.mjs [--ref working|<commit>] [--runs 5] [--profiles mobile,desktop]
//        [--data synthetic|<plain-household.json>] [--idle-ms 65000] [--auth-ms 500] [--out file.json]
//
// Serves the runtime bytes of --ref (working tree, or `git show <ref>:<file>`) like GitHub Pages does (gzip,
// ETag/304, Cache-Control max-age=600) through ONE shaped link (RTT + shared bandwidth, so service-worker fetches
// are throttled too — page-level CDP throttling does not reach the worker). The real service worker runs.
//   mobile  — 390x844, 4x CPU throttle, 9 Mbps / 70 ms RTT (ChronaSense TASK-063 profile)
//   desktop — 1280x800, no CPU throttle, 50 Mbps / 30 ms RTT
// The signed-in household (77 recipes etc.) lives in a fake Firestore that persists across launches.
//
// Per run: a priming launch (first install), then
//   cold — new browser context restored with the primed localStorage only: no service worker, empty HTTP cache
//   warm — a new tab in the same context: service worker installed, caches primed (an ordinary reopen)
// Measured from the page, identically for every build (no reliance on app marks):
//   fcpMs        first-contentful-paint
//   usableMs     first frame with Home active and rendered from the household (recipes+pantry present, no login modal)
//   cloudMs      first frame where the cloud copy has been accepted (AppState.cloudReady) and Home is rendered
//   settledMs    end of the last long task before 3 s of quiet; longTaskMs = total long-task time until then
//   requests/kB  requests and bytes that crossed the shaped link during the launch
//   reads/writes fake Firestore operations during the launch
// Interactions (each warm launch, after settle): tab switch, recipe search keystroke, staple stock tap —
//   time from the synchronous event to the frame after it (rAF → task).
// Idle (first warm launch of each profile): household writes and long tasks over --idle-ms before any input.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modules as fakeModules } from '../../tools/perf/fake-firebase.mjs';
import { householdFixture } from '../../tools/perf/household-fixture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const REF = arg('ref', 'working'), RUNS = Number(arg('runs', 5)), IDLE_MS = Number(arg('idle-ms', 65000));
const AUTH_MS = Number(arg('auth-ms', 500)), OUT = arg('out', null), DATA = arg('data', 'synthetic');
const PROFILES = arg('profiles', 'mobile,desktop').split(',');
const HOTSPOTS = false; // CPU-profile the warm launch and interactions; top self time
const TODAY = new Date().toISOString().slice(0, 10);
const UID = 'perf-household';
const SDK = 'https://www.gstatic.com/firebasejs/10.7.1/';
const PROFILE = {
  mobile: { viewport: { width: 390, height: 844 }, cpu: 4, rtt: 70, bytesPerMs: 9e6 / 8 / 1000, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 }, cpu: 1, rtt: 30, bytesPerMs: 50e6 / 8 / 1000, isMobile: false, hasTouch: false }
};

const household = DATA === 'synthetic' ? householdFixture(TODAY) : JSON.parse(readFileSync(DATA, 'utf8'));
const expectRecipes = Math.floor(household.recipes.length * 0.9), expectPantry = Math.floor(household.pantry.length * 0.5);

// ---------- served runtime ----------
const cacheFiles = new Map();
function runtime(file) {
  if (REF === 'working') { const p = path.join(root, file); return existsSync(p) ? readFileSync(p) : null; }
  if (!cacheFiles.has(file)) {
    try { cacheFiles.set(file, execFileSync('git', ['show', `${REF}:${file}`], { cwd: root, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })); }
    catch { cacheFiles.set(file, null); }
  }
  return cacheFiles.get(file);
}
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

const link = { rtt: 70, bytesPerMs: 1125, nextFree: 0 };
const meter = { requests: 0, bytes: 0, paths: [] };
function shaped(bytes) { // one shared link: latency, then serialized transmission
  const now = Date.now();
  const start = Math.max(now + link.rtt, link.nextFree);
  link.nextFree = start + bytes / link.bytesPerMs;
  return new Promise((r) => setTimeout(r, link.nextFree - now));
}

function serve() {
  const server = http.createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let body, type, cacheControl = 'max-age=600';
    if (pathname.startsWith('/__fb/')) {
      const src = fakeModules[path.basename(pathname)];
      if (!src) { res.writeHead(404).end(); return; }
      // Pad to the real SDK's compressed transfer size so cold downloads cost roughly what gstatic's do.
      const pad = { 'firebase-app.js': 9e3, 'firebase-app-check.js': 9e3, 'firebase-auth.js': 45e3, 'firebase-firestore.js': 95e3 }[path.basename(pathname)];
      body = Buffer.from(src + '\n/*' + createHash('sha256').update(pathname).digest('hex').repeat(Math.ceil(pad / 64)).slice(0, pad) + '*/');
      type = 'text/javascript'; cacheControl = 'max-age=31536000';
    } else {
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      if (file.includes('..')) { res.writeHead(404).end(); return; }
      body = runtime(file);
      if (!body) { res.writeHead(404).end(); return; }
      if (/\.(js|html|css|svg|json)$/.test(file)) body = Buffer.from(body.toString('utf8').replaceAll('\r\n', '\n'));
      type = TYPES[path.extname(file)] || 'application/octet-stream';
    }
    const etag = '"' + createHash('sha1').update(body).digest('hex').slice(0, 16) + '"';
    meter.requests++; meter.paths.push(pathname);
    if (req.headers['if-none-match'] === etag) { await shaped(200); meter.bytes += 200; res.writeHead(304, { etag, 'cache-control': cacheControl }).end(); return; }
    const gz = /text|javascript|json|svg/.test(type) && !pathname.startsWith('/__fb/');
    const out = gz ? gzipSync(body) : body;
    await shaped(out.length + 300); meter.bytes += out.length + 300;
    res.writeHead(200, { 'content-type': type, 'cache-control': cacheControl, etag, 'access-control-allow-origin': '*',
      ...(gz ? { 'content-encoding': 'gzip' } : {}) });
    res.end(out);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ---------- in-page instrumentation (runs before any page script) ----------
function instrument(cfg) {
  window.__fakeFs = { data: cfg.cloud, other: {}, user: { uid: cfg.uid, email: 'perf@example.invalid', emailVerified: true,
    displayName: 'Perf', getIdToken: () => Promise.resolve('fake') }, userPath: 'users/' + cfg.uid, authMs: cfg.authMs,
    rtt: cfg.rtt, bytesPerMs: cfg.bytesPerMs, reads: [], writes: [], marks: {} };
  for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
    try { if (!localStorage.getItem(k)) localStorage.setItem(k, '1'); } catch {}
  }
  const p = window.__perf = { usableAt: null, cloudAt: null, longTasks: [], fcp: null };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) p.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]); })
    .observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') p.fcp = Math.round(e.startTime); })
    .observe({ type: 'paint', buffered: true }); } catch {}
  const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.classList.contains('hidden');
  const tick = () => {
    try {
      const home = document.getElementById('dashboard');
      const ready = typeof AppState !== 'undefined' && AppState.recipes && AppState.recipes.length >= cfg.expectRecipes &&
        AppState.pantry && AppState.pantry.length >= cfg.expectPantry && home && home.classList.contains('active') &&
        home.children.length > 0 && !shown(document.getElementById('login-modal'));
      if (ready && p.usableAt === null) p.usableAt = performance.now();
      if (ready && AppState.cloudReady && p.cloudAt === null) p.cloudAt = performance.now();
    } catch {}
    if (p.cloudAt === null || p.usableAt === null) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function newContext(browser, prof, storageState) {
  const ctx = await browser.newContext({ viewport: prof.viewport, isMobile: prof.isMobile, hasTouch: prof.hasTouch,
    serviceWorkers: 'allow', timezoneId: 'Asia/Manila', ...(storageState ? { storageState } : {}) });
  await ctx.route('**/*', async route => {
    const url = route.request().url();
    if (url.startsWith(SDK)) {
      const origin = new URL(route.request().frame().url()).origin;
      const response = await route.fetch({ url: origin + '/__fb/' + url.slice(SDK.length) });
      return route.fulfill({ response });
    }
    return ['127.0.0.1', 'localhost'].includes(new URL(url).hostname) ? route.continue() : route.abort();
  });
  return ctx;
}

async function openPage(ctx, prof, origin, cloud) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { (page.__errors ||= []).push(String(e?.stack || e)); });
  page.on('console', (msg) => { if (msg.type() === 'error' || /Firestore|saved to Firestore|Concurrent/.test(msg.text())) (page.__console ||= []).push(msg.type() + ': ' + msg.text().slice(0, 160)); });
  await page.addInitScript(instrument, { cloud, uid: UID, authMs: AUTH_MS, rtt: prof.rtt, bytesPerMs: prof.bytesPerMs, expectRecipes, expectPantry });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
  meter.requests = 0; meter.bytes = 0; meter.paths = [];
  if (HOTSPOTS) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
  await page.goto(origin + 'index.html', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__perf && window.__perf.usableAt !== null && window.__perf.cloudAt !== null, null, { timeout: 120000, polling: 100 });
  await page.waitForFunction(() => {
    const p = window.__perf, now = performance.now();
    const lastEnd = p.longTasks.reduce((m, [s, d]) => Math.max(m, s + d), Math.max(p.usableAt, p.cloudAt));
    if (now - lastEnd >= 3000 || now > 60000) { p.settledAt = lastEnd; return true; }
    return false;
  }, null, { timeout: 120000, polling: 250 });
  const m = await page.evaluate(() => {
    const p = window.__perf, S = window.__fakeFs;
    const lt = p.longTasks.filter(([s]) => s <= p.settledAt);
    return { fcpMs: p.fcp, usableMs: Math.round(p.usableAt), cloudMs: Math.round(p.cloudAt), authMs: Math.round(S.marks.auth || 0),
      settledMs: Math.round(p.settledAt), longTasks: lt.length, longTaskMs: lt.reduce((t, [, d]) => t + d, 0),
      maxLongTaskMs: lt.reduce((t, [, d]) => Math.max(t, d), 0), reads: S.reads.length, writes: S.writes.length,
      writeKB: Math.round(S.writes.reduce((t, w) => t + w.bytes, 0) / 1024) };
  });
  Object.assign(m, { requests: meter.requests, transferKB: Math.round(meter.bytes / 1024) });
  if (HOTSPOTS) m.hotspots = top((await cdp.send('Profiler.stop')).profile);
  return { page, m, cdp };
}

function top(profile, n = 25) {
  const self = new Map(), byId = new Map(profile.nodes.map((x) => [x.id, x]));
  const dt = profile.timeDeltas, samples = profile.samples;
  for (let i = 0; i < samples.length; i++) {
    const node = byId.get(samples[i]); const f = node.callFrame;
    const key = (f.functionName || '(anon)') + ' ' + path.basename(f.url || '') + ':' + (f.lineNumber + 1);
    self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
  }
  return [...self].filter(([k]) => !k.startsWith('(idle)') && !k.startsWith('(program)')).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(0)}ms ${k}`);
}

async function cloudOf(page) { return page.evaluate(() => window.__fakeFs.data); }

// ---- AP-MP-20261211-020: per-tab hotspot harness (reuses the TASK-121 server, fake Firebase and fixture above) ----
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
const max = (v) => v.reduce((a, b) => Math.max(a, b), 0);
const TABS = ['recipes', 'fridge', 'grocery', 'cook'];
const REPS = Number(arg('reps', 5));
function agg(profile, into) {
  const byId = new Map(profile.nodes.map((x) => [x.id, x])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const dt = profile.timeDeltas;
  const keyOf = (f) => (f.functionName || '(anon)') + ' ' + path.basename(f.url || '') + (f.url ? ':' + (f.lineNumber + 1) : '');
  profile.samples.forEach((id, i) => {
    const ms = (dt[i] || 0) / 1000, k = keyOf(byId.get(id).callFrame);
    if (!k.startsWith('(idle)') && !k.startsWith('(program)')) into.self.set(k, (into.self.get(k) || 0) + ms);
    const seen = new Set();
    for (let cur = id; cur != null; cur = parent.get(cur)) {
      const kk = keyOf(byId.get(cur).callFrame);
      if (kk.startsWith('(') || seen.has(kk)) continue; seen.add(kk);
      into.incl.set(kk, (into.incl.get(kk) || 0) + ms);
    }
  });
}
const topN = (m, n, reps) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, +(v / reps).toFixed(1)]);

async function runTabs() {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ headless: true });
  const result = {};
  try {
    for (const name of PROFILES) {
      const prof = PROFILE[name];
      link.rtt = prof.rtt; link.bytesPerMs = prof.bytesPerMs;
      const res = result[name] = Object.fromEntries(TABS.map((t) => [t, { ms: [], self: new Map(), incl: new Map(), n: 0, dom: null }]));
      let cloud = household;
      for (let i = 0; i < RUNS; i++) {
        let ctx = await newContext(browser, prof);
        let o = await openPage(ctx, prof, origin, cloud);
        cloud = await cloudOf(o.page); const state = await ctx.storageState(); await ctx.close();
        ctx = await newContext(browser, prof, state);
        o = await openPage(ctx, prof, origin, cloud); cloud = await cloudOf(o.page); await o.page.close();
        await new Promise((r) => setTimeout(r, 500));
        o = await openPage(ctx, prof, origin, cloud);
        const { page, cdp } = o;
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
        for (const t of TABS) for (let rep = 0; rep < REPS; rep++) {
          await page.evaluate(() => document.querySelector('.tab-btn[data-tab="dashboard"]').click());
          await page.waitForTimeout(150);
          await cdp.send('Profiler.start');
          const ms = await page.evaluate(async (tab) => {
            const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
            await frame(); const t0 = performance.now();
            document.querySelector('.tab-btn[data-tab="' + tab + '"]').click();
            const tScript = performance.now() - t0; document.body.getBoundingClientRect(); // forces style + layout
            const tLayout = performance.now() - t0 - tScript; await frame();
            window.__split = (window.__split ||= []); window.__split.push({ tab, script: tScript, layout: tLayout });
            return performance.now() - t0;
          }, t);
          agg((await cdp.send('Profiler.stop')).profile, res[t]);
          res[t].ms.push(ms); res[t].n++;
        }
        for (const t of TABS) res[t].dom = await page.evaluate((tab) => { const el = document.getElementById(tab); return { nodes: el.querySelectorAll('*').length, recipeCards: document.querySelectorAll('#recipes .recipe-card, #recipe-list > *').length, pantryRows: document.querySelectorAll('#pantry-list .pt-level').length }; }, t);
        (res.__split ||= []).push(...await page.evaluate(() => window.__split));
        await ctx.close();
        process.stderr.write(`${name} run ${i + 1}/${RUNS}\n`);
      }
    }
  } finally { await browser.close(); server.close(); }
  return result;
}
const resTabs = await runTabs();
const out = {};
const lines = [];
for (const [name, tabs] of Object.entries(resTabs)) {
  out[name] = {};
  const split = tabs.__split; delete tabs.__split;
  for (const [t, r] of Object.entries(tabs)) {
    const sp = split.filter((x) => x.tab === t);
    r.split = { scriptMs: +median(sp.map((x) => x.script)).toFixed(0), forcedLayoutMs: +median(sp.map((x) => x.layout)).toFixed(0) };
    const n = r.n;
    out[name][t] = { medianMs: +median(r.ms).toFixed(0), minMs: +Math.min(...r.ms).toFixed(0), maxMs: +max(r.ms).toFixed(0), n, dom: r.dom, split: r.split,
      self: topN(r.self, 12, n), inclusive: topN(r.incl, 14, n) };
    lines.push(`## ${name} / ${t}: median ${out[name][t].medianMs} ms split ${JSON.stringify(r.split)} (min ${out[name][t].minMs}, max ${out[name][t].maxMs}, n=${n}) dom ${JSON.stringify(r.dom)}`);
    lines.push('self ms/switch: ' + out[name][t].self.map(([k, v]) => `${v} ${k}`).join(' | '));
    lines.push('inclusive ms/switch: ' + out[name][t].inclusive.map(([k, v]) => `${v} ${k}`).join(' | '));
  }
}
process.stdout.write(lines.join('\n') + '\n');
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 2));
