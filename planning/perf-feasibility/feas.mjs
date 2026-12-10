#!/usr/bin/env node
// planning/perf-feasibility/feas.mjs — TASK-122-FEAS condition matrix. Test tooling only; synthetic data, loopback only.
// Derived from tools/perf/profile.mjs (same served-runtime model, fake Firebase, fixture) with extra conditions:
//   --auth signedin|signedout   fake onAuthStateChanged yields a user or null
//   --storage primed|empty      primed = device copy from a prior session of the same auth mode; empty = first visit
//   --net fast|mobile|slow4g    fast 50Mbps/30ms · mobile 9Mbps/70ms (TASK-121 profile) · slow4g 1.6Mbps/150ms
//   --cpu N                     CDP CPU throttle (1 desktop, 4 emulated mid-range phone)
//   --kinds cold,warm,offline   cold = SW+HTTP cache empty; warm = SW installed (ordinary reopen); offline = warm, network down
//   --auth-ms 500 --runs 3 --out file.json   (--viewport mobile|desktop)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modules as fakeModules } from '../../tools/perf/fake-firebase.mjs';
import { householdFixture } from '../../tools/perf/household-fixture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (n, f) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : f; };
const AUTH = arg('auth', 'signedin'), STORAGE = arg('storage', 'primed'), NET = arg('net', 'fast'), CPU = Number(arg('cpu', 1));
const KINDS = arg('kinds', 'cold,warm').split(','), RUNS = Number(arg('runs', 3)), AUTH_MS = Number(arg('auth-ms', 500));
const VIEW = arg('viewport', CPU > 1 ? 'mobile' : 'desktop'), OUT = arg('out', null), HOT = process.argv.includes('--hotspots');
const NETS = { fast: [30, 50e6 / 8 / 1000], mobile: [70, 9e6 / 8 / 1000], slow4g: [150, 1.6e6 / 8 / 1000] };
const [RTT, BPMS] = NETS[NET];
const VIEWS = { mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false } };
const TODAY = new Date().toISOString().slice(0, 10), UID = 'perf-household';
const SDK = 'https://www.gstatic.com/firebasejs/10.7.1/';
const household = householdFixture(TODAY);
const expect = STORAGE === 'empty' && AUTH === 'signedout' ? { r: 30, p: 0 } : { r: Math.floor(household.recipes.length * 0.9), p: Math.floor(household.pantry.length * 0.5) };

const link = { nextFree: 0 }; const meter = { requests: 0, bytes: 0 };
const shaped = (bytes) => { const now = Date.now(); const s = Math.max(now + RTT, link.nextFree); link.nextFree = s + bytes / BPMS; return new Promise((r) => setTimeout(r, link.nextFree - now)); };
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
function serve() {
  const server = http.createServer(async (req, res) => {
    const pn = decodeURIComponent(new URL(req.url, 'http://x').pathname); let body, type, cc = 'max-age=600';
    if (pn.startsWith('/__fb/')) {
      const src = fakeModules[path.basename(pn)]; if (!src) { res.writeHead(404).end(); return; }
      const pad = { 'firebase-app.js': 9e3, 'firebase-app-check.js': 9e3, 'firebase-auth.js': 45e3, 'firebase-firestore.js': 95e3 }[path.basename(pn)];
      body = Buffer.from(src + '\n/*' + createHash('sha256').update(pn).digest('hex').repeat(Math.ceil(pad / 64)).slice(0, pad) + '*/'); type = 'text/javascript'; cc = 'max-age=31536000';
    } else {
      const file = pn === '/' ? 'index.html' : pn.slice(1); if (file.includes('..')) { res.writeHead(404).end(); return; }
      try { body = readFileSync(path.join(root, file)); } catch { res.writeHead(404).end(); return; }
      if (/\.(js|html|css|svg|json)$/.test(file)) body = Buffer.from(body.toString('utf8').replaceAll('\r\n', '\n'));
      type = TYPES[path.extname(file)] || 'application/octet-stream';
    }
    const etag = '"' + createHash('sha1').update(body).digest('hex').slice(0, 16) + '"'; meter.requests++;
    if (req.headers['if-none-match'] === etag) { await shaped(200); meter.bytes += 200; res.writeHead(304, { etag, 'cache-control': cc }).end(); return; }
    const gz = /text|javascript|json|svg/.test(type) && !pn.startsWith('/__fb/'); const out = gz ? gzipSync(body) : body;
    await shaped(out.length + 300); meter.bytes += out.length + 300;
    res.writeHead(200, { 'content-type': type, 'cache-control': cc, etag, 'access-control-allow-origin': '*', ...(gz ? { 'content-encoding': 'gzip' } : {}) }); res.end(out);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
function instrument(cfg) {
  window.__fakeFs = { data: cfg.cloud, other: {}, user: cfg.signedIn ? { uid: cfg.uid, email: 'perf@example.invalid', emailVerified: true, displayName: 'Perf', getIdToken: () => Promise.resolve('fake') } : null,
    userPath: 'users/' + cfg.uid, authMs: cfg.authMs, rtt: cfg.rtt, bytesPerMs: cfg.bytesPerMs, reads: [], writes: [], marks: {} };
  for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone']) { try { if (!localStorage.getItem(k)) localStorage.setItem(k, '1'); } catch {} }
  if (!cfg.empty) { try { if (!localStorage.getItem('mealPrepInitialized')) localStorage.setItem('mealPrepInitialized', '1'); } catch {} }
  const p = window.__perf = { usableAt: null, cloudAt: null, longTasks: [], fcp: null, needCloud: cfg.needCloud };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) p.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') p.fcp = Math.round(e.startTime); }).observe({ type: 'paint', buffered: true }); } catch {}
  const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.classList.contains('hidden');
  const tick = () => {
    try {
      const home = document.getElementById('dashboard');
      const ready = typeof AppState !== 'undefined' && AppState.recipes && AppState.recipes.length >= cfg.expectR && AppState.pantry && AppState.pantry.length >= cfg.expectP &&
        home && home.classList.contains('active') && home.children.length > 0 && !shown(document.getElementById('login-modal'));
      if (ready && p.usableAt === null) p.usableAt = performance.now();
      if (ready && AppState.cloudReady && p.cloudAt === null) p.cloudAt = performance.now();
    } catch {}
    if (p.usableAt === null || (p.needCloud && p.cloudAt === null)) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
let offline = false, priming = false;
async function newContext(browser, state) {
  const v = VIEWS[VIEW];
  const ctx = await browser.newContext({ ...v, serviceWorkers: 'allow', timezoneId: 'Asia/Manila', ...(state ? { storageState: state } : {}) });
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith(SDK)) { if (offline) return route.abort(); const o = new URL(route.request().frame().url()).origin; return route.fulfill({ response: await route.fetch({ url: o + '/__fb/' + url.slice(SDK.length) }) }); }
    return ['127.0.0.1', 'localhost'].includes(new URL(url).hostname) ? route.continue() : route.abort();
  });
  return ctx;
}
async function open(ctx, origin, cloud, needCloud) {
  const page = await ctx.newPage(); page.on('pageerror', (e) => (page.__errors ||= []).push(String(e).slice(0, 200)));
  await page.addInitScript(instrument, { cloud, uid: UID, signedIn: priming || AUTH === 'signedin', authMs: AUTH_MS, rtt: RTT, bytesPerMs: BPMS, expectR: expect.r, expectP: expect.p, needCloud, empty: STORAGE === 'empty' });
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  meter.requests = 0; meter.bytes = 0;
  if (HOT) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
  await page.goto(origin + 'index.html', { waitUntil: 'commit' }).catch(() => {});
  await page.waitForFunction((nc) => window.__perf && window.__perf.usableAt !== null && (!nc || window.__perf.cloudAt !== null), needCloud, { timeout: offline ? 20000 : 120000, polling: 100 });
  await page.waitForFunction(() => { const p = window.__perf, now = performance.now(); const le = p.longTasks.reduce((m, [s, d]) => Math.max(m, s + d), p.usableAt); if (now - le >= 3000 || now > 60000) { p.settledAt = le; return true; } return false; }, null, { timeout: 120000, polling: 250 });
  const m = await page.evaluate(() => { const p = window.__perf, S = window.__fakeFs; const lt = p.longTasks.filter(([s]) => s <= p.settledAt);
    return { fcpMs: p.fcp, usableMs: Math.round(p.usableAt), cloudMs: p.cloudAt == null ? null : Math.round(p.cloudAt), authMs: Math.round(S.marks.auth || 0), settledMs: Math.round(p.settledAt),
      longTaskMs: lt.reduce((t, [, d]) => t + d, 0), maxLongTaskMs: lt.reduce((t, [, d]) => Math.max(t, d), 0), reads: S.reads.length, writes: S.writes.length }; });
  m.timeline = await page.evaluate(() => { const S = window.__fakeFs; return { authAt: Math.round(S.marks.auth || 0), reads: S.reads.map((r) => [r.kind, r.at]), firstUserRead: Math.round(S.marks.firstUserRead || 0), usableAt: Math.round(window.__perf.usableAt), cloudAt: Math.round(window.__perf.cloudAt || 0), resources: performance.getEntriesByType('resource').map((e) => [e.name.split('/').pop().split('?')[0], Math.round(e.startTime), Math.round(e.responseEnd)]) }; });
  if (HOT) m.hotspots = top((await cdp.send('Profiler.stop')).profile);
  Object.assign(m, { requests: meter.requests, transferKB: Math.round(meter.bytes / 1024) });
  return { page, m };
}
function top(profile, n = 12) { const self = new Map(), byId = new Map(profile.nodes.map((x) => [x.id, x])); const dt = profile.timeDeltas;
  profile.samples.forEach((id, i) => { const f = byId.get(id).callFrame; const key = (f.functionName || '(anon)') + ' ' + path.basename(f.url || '').split('?')[0] + ':' + (f.lineNumber + 1); self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000); });
  return [...self].filter(([k]) => !k.startsWith('(idle)') && !k.startsWith('(program)')).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => v.toFixed(0) + 'ms ' + k); }
const med = (v) => { const s = v.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const server = await serve(); const origin = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ headless: true });
const raw = { cold: [], warm: [], offline: [] }; let cloud = household;
const link0 = () => { link.nextFree = 0; };
try {
  for (let i = 0; i < RUNS; i++) {
    const needCloud = AUTH === 'signedin';
    let state = null;
    if (STORAGE === 'primed') { // prime on a fast link so device storage exists; not measured
      const saved = [link.nextFree]; priming = true; let ctx = await newContext(browser); const o = await open(ctx, origin, cloud, true); await o.page.evaluate(() => saveData()); await o.page.waitForTimeout(1500); state = await ctx.storageState(); cloud = await o.page.evaluate(() => window.__fakeFs.data); priming = false; await ctx.close(); link0();
    }
    let ctx = await newContext(browser, state); link0();
    if (KINDS.includes('cold')) { const o = await open(ctx, origin, cloud, needCloud); raw.cold.push(o.m); if (AUTH === 'signedin') cloud = await o.page.evaluate(() => window.__fakeFs.data); await o.page.close(); }
    else { const o = await open(ctx, origin, cloud, needCloud); await o.page.close(); } // install the SW untimed
    await new Promise((r) => setTimeout(r, 500)); link0();
    if (KINDS.includes('warm')) { const o = await open(ctx, origin, cloud, needCloud); raw.warm.push(o.m); if (process.env.DBG) console.error('ctrl', await o.page.evaluate(() => [!!navigator.serviceWorker.controller, location.href])); await o.page.close(); }
    if (KINDS.includes('offline')) {
      offline = true; await ctx.setOffline(true); link0();
      try { const pg = await ctx.newPage(); pg.on('requestfailed', (r) => process.env.DBG && console.error('FAIL', r.url().slice(0, 80), r.failure()?.errorText)); await pg.goto(origin + 'index.html', { waitUntil: 'commit' }).catch((e) => process.env.DBG && console.error('goto', String(e).slice(0, 90))); await pg.close(); const o = await open(ctx, origin, cloud, false); raw.offline.push(o.m); await o.page.close(); }
      catch (e) { raw.offline.push({ error: String(e).slice(0, 120) }); if (process.env.DBG) { for (const pg of ctx.pages()) console.error('STATE', JSON.stringify(await pg.evaluate(() => ({ r: AppState.recipes?.length, p: AppState.pantry?.length, un: window.mealPrepFirebaseUnavailable, fb: !!window.firebase, ls: Object.keys(localStorage).join(','), act: document.querySelector('.tab-content.active')?.id, login: document.getElementById('login-modal')?.className })).catch((x) => String(x)))); } }
      offline = false; await ctx.setOffline(false);
    }
    await ctx.close(); process.stderr.write(`run ${i + 1}/${RUNS}\n`);
  }
} finally { await browser.close(); server.close(); }
const summary = { auth: AUTH, storage: STORAGE, net: NET, rttMs: RTT, kbps: Math.round(BPMS * 8), cpu: CPU, viewport: VIEW, authMs: AUTH_MS, runs: RUNS, median: {}, range: {} };
for (const k of KINDS) { const r = raw[k].filter((x) => !x.error);
  summary.median[k] = Object.fromEntries(['fcpMs', 'usableMs', 'cloudMs', 'settledMs', 'longTaskMs', 'maxLongTaskMs', 'requests', 'transferKB', 'reads', 'writes'].map((f) => [f, med(r.map((x) => x[f]))]));
  summary.range[k] = { usableMs: [Math.min(...r.map((x) => x.usableMs)), Math.max(...r.map((x) => x.usableMs))] }; if (raw[k].some((x) => x.error)) summary.median[k].errors = raw[k].filter((x) => x.error).length; }
summary.hotspots = Object.fromEntries(KINDS.map((k) => [k, (raw[k][0] || {}).hotspots]).filter(([, v]) => v));
const text = JSON.stringify(summary, null, 1); process.stdout.write(text + '\n');
if (OUT) writeFileSync(OUT, JSON.stringify({ summary, raw }, null, 1));
