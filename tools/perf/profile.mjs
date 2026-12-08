#!/usr/bin/env node
// tools/perf/profile.mjs — TASK-121 repeatable startup / interaction / idle-write profile. Test tooling only:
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
import { modules as fakeModules } from './fake-firebase.mjs';
import { householdFixture } from './household-fixture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const REF = arg('ref', 'working'), RUNS = Number(arg('runs', 5)), IDLE_MS = Number(arg('idle-ms', 65000));
const AUTH_MS = Number(arg('auth-ms', 500)), OUT = arg('out', null), DATA = arg('data', 'synthetic');
const PROFILES = arg('profiles', 'mobile,desktop').split(',');
const HOTSPOTS = process.argv.includes('--hotspots'); // CPU-profile the warm launch and interactions; top self time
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

async function interactions(page) {
  return page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const timed = async (fn) => { await frame(); const t0 = performance.now(); fn(); await frame(); return performance.now() - t0; };
    const out = { tab: {}, search: [], stock: [], pantrySearch: [] };
    const tabs = ['cook', 'fridge', 'grocery', 'recipes', 'flavors', 'planner', 'prep', 'dashboard'];
    for (let round = 0; round < 3; round++) for (const t of tabs) {
      const btn = document.querySelector('.tab-btn[data-tab="' + t + '"]');
      (out.tab[t] ||= []).push(await timed(() => btn.click()));
    }
    document.querySelector('.tab-btn[data-tab="recipes"]').click(); await frame();
    const input = document.getElementById('recipe-search');
    for (const term of ['c', 'ch', 'chi', 'chic', 'chick', '', 's', 'so', 'sou', 'soup', '']) {
      out.search.push(await timed(() => { input.value = term; input.dispatchEvent(new Event('input', { bubbles: true })); }));
    }
    document.querySelector('.tab-btn[data-tab="fridge"]').click(); await frame();
    const ps = document.getElementById('pantry-search');
    for (const term of ['o', 'on', 'oni', '', 'g', 'ga', '']) {
      out.pantrySearch.push(await timed(() => { ps.value = term; ps.dispatchEvent(new Event('input', { bubbles: true })); }));
    }
    for (let i = 0; i < 6; i++) {
      const b = document.querySelector('#pantry-list .pt-level');
      if (!b) break;
      out.stock.push(await timed(() => b.click()));
    }
    document.querySelector('.tab-btn[data-tab="dashboard"]').click(); await frame();
    return out;
  });
}

async function idle(page) {
  const before = await page.evaluate(() => ({ w: window.__fakeFs.writes.length, r: window.__fakeFs.reads.length, lt: window.__perf.longTasks.length, t: performance.now() }));
  await page.waitForTimeout(IDLE_MS);
  return page.evaluate((b) => {
    const w = window.__fakeFs.writes.slice(b.w), lt = window.__perf.longTasks.slice(b.lt);
    return { windowMs: Math.round(performance.now() - b.t), writes: w.length, writeKB: Math.round(w.reduce((t, x) => t + x.bytes, 0) / 1024),
      reads: window.__fakeFs.reads.length - b.r, longTasks: lt.length, longTaskMs: lt.reduce((t, [, d]) => t + d, 0) };
  }, before);
}

const median = (v) => { const s = v.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const max = (v) => v.reduce((a, b) => Math.max(a, b ?? 0), 0);

async function run() {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ headless: true });
  const raw = {};
  try {
    for (const name of PROFILES) {
      const prof = PROFILE[name];
      link.rtt = prof.rtt; link.bytesPerMs = prof.bytesPerMs;
      const r = raw[name] = { cold: [], warm: [], interactions: [], idle: null, errors: [] };
      let cloud = household;
      for (let i = 0; i < RUNS; i++) {
        let ctx = await newContext(browser, prof);
        let o = await openPage(ctx, prof, origin, cloud);
        cloud = await cloudOf(o.page); r.errors.push(...(o.page.__errors || []));
        const state = await ctx.storageState();
        await ctx.close();
        ctx = await newContext(browser, prof, state);
        o = await openPage(ctx, prof, origin, cloud);
        r.cold.push(o.m); cloud = await cloudOf(o.page); r.errors.push(...(o.page.__errors || []));
        await o.page.close();
        await new Promise((res) => setTimeout(res, 500));
        o = await openPage(ctx, prof, origin, cloud);
        r.warm.push(o.m);
        if (i === 0 && IDLE_MS > 0) { r.idle = await idle(o.page); r.idle.console = (o.page.__console || []).slice(-12); }
        if (HOTSPOTS) { await o.cdp.send('Profiler.start'); }
        r.interactions.push(await interactions(o.page));
        if (HOTSPOTS) r.interactionHotspots = top((await o.cdp.send('Profiler.stop')).profile);
        cloud = await cloudOf(o.page); r.errors.push(...(o.page.__errors || []));
        await ctx.close();
        process.stderr.write(`${name} run ${i + 1}/${RUNS}\n`);
      }
    }
  } finally { await browser.close(); server.close(); }
  return raw;
}

function summarize(raw) {
  const lines = [`ref ${REF} · data ${DATA === 'synthetic' ? 'synthetic' : 'private household (path withheld)'} · runs ${RUNS} · auth ${AUTH_MS} ms`];
  for (const [name, r] of Object.entries(raw)) {
    lines.push(`\n## ${name}`);
    lines.push('| launch | fcp | usable | cloud | settled | long tasks (ms, max) | requests | transfer kB | reads | writes |');
    lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
    for (const kind of ['cold', 'warm']) {
      const s = r[kind], k = (f) => median(s.map((x) => x[f]));
      lines.push(`| ${kind} | ${k('fcpMs')} | ${k('usableMs')} [${Math.min(...s.map((x) => x.usableMs))}–${max(s.map((x) => x.usableMs))}] | ${k('cloudMs')} | ${k('settledMs')} | ${k('longTaskMs')} (${k('maxLongTaskMs')}) | ${k('requests')} | ${k('transferKB')} | ${k('reads')} | ${k('writes')} |`);
    }
    const flat = (pick) => r.interactions.flatMap(pick);
    const tabs = Object.keys(r.interactions[0].tab);
    lines.push('\n| interaction | median ms | max ms | n |', '|---|---:|---:|---:|');
    for (const t of tabs) { const v = flat((x) => x.tab[t]); lines.push(`| tab ${t} | ${median(v).toFixed(0)} | ${max(v).toFixed(0)} | ${v.length} |`); }
    for (const [label, key] of [['recipe search keystroke', 'search'], ['pantry search keystroke', 'pantrySearch'], ['staple stock tap', 'stock']]) {
      const v = flat((x) => x[key]); if (v.length) lines.push(`| ${label} | ${median(v).toFixed(0)} | ${max(v).toFixed(0)} | ${v.length} |`);
    }
    if (r.idle) lines.push(`\nidle ${Math.round(r.idle.windowMs / 1000)} s: ${r.idle.writes} household writes (${r.idle.writeKB} kB), ${r.idle.reads} reads, ${r.idle.longTasks} long tasks (${r.idle.longTaskMs} ms)`);
    if (r.warm[0] && r.warm[0].hotspots) lines.push('', 'warm launch self time:', ...r.warm[0].hotspots.map((h) => '  ' + h));
    if (r.interactionHotspots) lines.push('', 'interaction self time:', ...r.interactionHotspots.map((h) => '  ' + h));
    if (r.errors.length) lines.push(`\npage errors: ${[...new Set(r.errors)].slice(0, 5).join(' | ')}`);
  }
  return lines.join('\n');
}

const raw = await run();
const text = summarize(raw);
process.stdout.write(text + '\n');
if (OUT) writeFileSync(OUT, JSON.stringify({ ref: REF, runs: RUNS, data: DATA === 'synthetic' ? 'synthetic' : 'private', raw, summary: text }, null, 2));
