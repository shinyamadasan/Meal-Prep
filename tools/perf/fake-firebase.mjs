// tools/perf/fake-firebase.mjs — in-page Firebase stand-ins for the startup/interaction profile (TASK-121).
// Test tooling only. Served in place of the gstatic SDK modules so a build can be measured signed in
// without credentials or production access. Identical for every build: what differs between builds
// is only what the app does with these calls.
//
// Latency model (per call, applied with setTimeout so the main thread stays free while "on the wire"):
//   rtt + wireBytes / bytesPerMs, wireBytes = plain JSON length × WIRE_FACTOR.
// WIRE_FACTOR 5 comes from the owner's household: Firestore's typed wire encoding of the user document
// is 1,050,103 bytes for about 205 KB of plain JSON (2026-12-05 backup, sizes only).
// Not modelled: real SDK parse/compile cost, App Check/reCAPTCHA token fetch, auth token refresh,
// IndexedDB auth restore beyond the fixed authMs. Those are measured separately on the live site.

export const WIRE_FACTOR = 5;

const common = `
const S = window.__fakeFs;
const clone = (v) => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const wait = (bytes) => new Promise((r) => setTimeout(r, S.rtt + (bytes * ${WIRE_FACTOR}) / S.bytesPerMs));
const size = (v) => (v === undefined ? 2 : JSON.stringify(v).length);
`;

export const modules = {
  'firebase-app.js': `export function initializeApp(config) { return { options: config }; }`,
  'firebase-app-check.js': `export function initializeAppCheck() { return {}; } export class ReCaptchaV3Provider { constructor() {} }`,
  'firebase-auth.js': `${common}
const auth = { currentUser: null };
export function getAuth() { return auth; }
export function onAuthStateChanged(a, cb) {
  setTimeout(() => { auth.currentUser = S.user; S.marks.auth = performance.now(); cb(S.user); }, S.authMs);
  return () => {};
}
export async function signOut() { auth.currentUser = null; }
export async function signInWithEmailAndPassword() { throw new Error('perf harness: no sign-in'); }
export const createUserWithEmailAndPassword = signInWithEmailAndPassword;
export async function sendEmailVerification() {}
export async function sendPasswordResetEmail() {}
`,
  'firebase-firestore.js': `${common}
export function getFirestore() { return {}; }
export function doc(db, ...p) { return { path: p.join('/'), id: p[p.length - 1] }; }
export function collection(db, ...p) { return { path: p.join('/') }; }
export function query(ref) { return ref; }
export function where() { return {}; }
export function orderBy() { return {}; }
const docData = (ref) => (ref.path === S.userPath ? S.data : (S.other[ref.path] || null));
const snap = (ref) => { const d = docData(ref); return { id: ref.id, exists: () => !!d, data: () => clone(d || undefined),
  metadata: { hasPendingWrites: false, fromCache: false } }; };
const listeners = [];
function notify(path) { for (const l of listeners) if (l.ref.path === path) wait(size(docData(l.ref))).then(() => l.cb(snap(l.ref))); }
function write(ref, data, kind) {
  const bytes = size(data);
  S.writes.push({ at: Math.round(performance.now()), path: ref.path, kind, bytes });
  if (ref.path === S.userPath) S.data = clone(data); else S.other[ref.path] = clone(data);
  return bytes;
}
export async function getDoc(ref) {
  S.reads.push({ at: Math.round(performance.now()), path: ref.path, kind: 'get' });
  await wait(size(docData(ref)));
  if (ref.path === S.userPath && S.marks.firstUserRead == null) S.marks.firstUserRead = performance.now();
  return snap(ref);
}
export async function getDocs(ref) { S.reads.push({ at: Math.round(performance.now()), path: ref.path, kind: 'list' }); await wait(2);
  return { empty: true, size: 0, docs: [], forEach() {} }; }
export async function setDoc(ref, data, opts) {
  const merged = opts && opts.merge ? Object.assign({}, docData(ref) || {}, data) : data;
  await wait(write(ref, merged, 'set')); notify(ref.path);
}
export async function updateDoc(ref, data) { await setDoc(ref, data, { merge: true }); }
export async function addDoc(ref, data) { const r = doc(null, ref.path, 'auto' + S.writes.length); await setDoc(r, data); return r; }
export async function deleteDoc(ref) { S.writes.push({ at: Math.round(performance.now()), path: ref.path, kind: 'delete', bytes: 0 });
  delete S.other[ref.path]; await wait(2); }
export async function runTransaction(db, fn) {
  let pending = null;
  const tx = {
    get: async (ref) => { S.reads.push({ at: Math.round(performance.now()), path: ref.path, kind: 'tx-get' });
      await wait(size(docData(ref))); return snap(ref); },
    set: (ref, data) => { pending = { ref, data }; return tx; }
  };
  const result = await fn(tx);
  if (pending) { await wait(write(pending.ref, pending.data, 'tx-set')); notify(pending.ref.path); }
  return result;
}
export function onSnapshot(ref, options, cb) {
  if (typeof options === "function") cb = options; // older runtime refs use two arguments
  const l = { ref, cb }; listeners.push(l);
  wait(size(docData(ref))).then(() => { if (listeners.includes(l)) cb(snap(ref)); });
  return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
}
`
};
