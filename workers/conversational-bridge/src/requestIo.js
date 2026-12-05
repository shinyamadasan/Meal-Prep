// One SDK exchange owns this broker. Authorization, validation and safety remain per tool;
// only canonical reads and transport work are shared, never across HTTP requests.
import { getFirestoreAccessToken } from './auth.js';
import { batchGetRequestDocuments, batchCreateRequestRecords, getUserDocument,
  commitRequestWrite, getKnowledgeDocument, InfrastructureError,
  RequestAlreadyRecordedError, RevisionConflictError } from './firestore.js';

// Each contested atomic commit costs at most commit + ledger read + user read. Ten
// attempts leave ample room below Free's50 subrequests for auth, bulk reads and noops.
const MAX_CONTENDED_COMMIT_ATTEMPTS = 10;
export class RequestContentionError extends InfrastructureError {
  constructor() { super('Concurrent requests prevented completion. Retry with the same requestId after reading current inventory.'); this.code = 'request_contention'; }
}

export function requestIo(env, deps) {
  let dispatched = 0, completed = 0, enrolled = 0, staged = 0;
  let enrollmentTimer, commitTimer, token, initial, invalidated;
  const candidates = new Set(), enrollmentWaiters = [], commits = [];
  const knowledge = new Map();
  const documents = new Map(), committed = new Map(), projections = new Map();
  const fetchImpl = deps.fetchImpl || fetch;
  const getToken = (...args) => token ||= (deps.getFirestoreAccessToken || getFirestoreAccessToken)(...args);
  const readUser = (...args) => initial ||= (deps.getUserDocument || getUserDocument)(...args);
  const bulkRead = async (ids, accessToken) => {
    if (deps.getRequestDocument || deps.getRequestRecord) return Promise.all(ids.map(async id =>
      deps.getRequestDocument ? deps.getRequestDocument(env, accessToken, id, fetchImpl)
        : { record: await deps.getRequestRecord(env, accessToken, id, fetchImpl), updateTime: null }));
    return batchGetRequestDocuments(env, accessToken, ids, fetchImpl);
  };
  let currentUser;
  const refreshUser = accessToken => currentUser ||= (deps.getUserDocument || getUserDocument)(env, accessToken, fetchImpl);
  let refreshQueue = [], refreshTimer;
  function refresh(id, accessToken) {
    return new Promise((resolve, reject) => {
      refreshQueue.push({ id, resolve, reject });
      if (refreshTimer) return;
      refreshTimer = setTimeout(async () => {
        refreshTimer = null;
        const queue = refreshQueue; refreshQueue = [];
        const ids = [...new Set(queue.map(entry => entry.id))];
        try {
          const rows = await bulkRead(ids, accessToken);
          ids.forEach((key, i) => documents.set(key, rows[i]));
          queue.forEach(entry => entry.resolve(documents.get(entry.id)));
        } catch (error) { queue.forEach(entry => entry.reject(error)); }
      }, 0);
    });
  }
  async function readRequest(_env, accessToken, id) {
    if (documents.has(id)) return documents.get(id);
    return refresh(id, accessToken);
  }
  function wake() {
    if (!enrollmentTimer) enrollmentTimer = setTimeout(async () => {
      enrollmentTimer = null;
      if (dispatched !== completed + enrolled || !enrollmentWaiters.length) return;
      const waiters = enrollmentWaiters.splice(0);
      try {
        // Only validated, authorized tools enrolled these IDs. Wait for every SDK callback
        // to enroll or finish, so delayed hashing cannot create a separate read per call.
        if (candidates.size) {
          const accessToken = await getToken(env, { fetchImpl, cryptoImpl: deps.cryptoImpl || globalThis.crypto });
          const ids = [...candidates];
          const rows = await bulkRead(ids, accessToken);
          ids.forEach((id, i) => documents.set(id, rows[i]));
        }
        waiters.forEach(entry => entry.resolve());
      } catch (error) { waiters.forEach(entry => entry.reject(error)); }
    }, 0);
    if (!commitTimer) commitTimer = setTimeout(() => {
      commitTimer = null;
      if (dispatched === completed + staged && commits.length) flushCommits();
    }, 0);
  }
  async function flushCommits() {
    const queue = commits.splice(0);
    // Same ID has one create attempt, regardless of tool/hash. Each adapter independently
    // checks replayResult against its own hash when the shared attempt finishes.
    const unique = [];
    for (const entry of queue) {
      const prior = committed.get(entry.plan.requestId);
      if (prior) {
        prior.then(record => entry.reject(new RequestAlreadyRecordedError(record)), entry.reject);
      } else {
        const promise = new Promise((resolve, reject) => { entry.saved = resolve; entry.failed = reject; });
        promise.catch(() => {});
        committed.set(entry.plan.requestId, promise);
        unique.push(entry);
      }
    }
    const succeed = entry => { entry.saved(entry.plan.record); entry.resolve({ revision: entry.plan.nextVersion }); };
    const fail = (entry, error) => { entry.failed(error); entry.reject(error); };
    const noops = unique.filter(entry => entry.plan.recordOnly && !entry.plan.markRequest);
    const mutations = unique.filter(entry => !noops.includes(entry));
    if (noops.length) {
      try {
        if (deps.commitRequestWrite) {
          await Promise.all(noops.map(async entry => {
            try { await deps.commitRequestWrite(env, entry.accessToken, entry.plan, fetchImpl); succeed(entry); }
            catch (error) { fail(entry, error); }
          }));
        } else {
          const statuses = await batchCreateRequestRecords(env, noops[0].accessToken, noops.map(entry => entry.plan), fetchImpl);
          await Promise.all(noops.map(async (entry, i) => {
            const code = statuses[i]?.code;
            if (code === 0 || code === undefined && statuses[i] && Object.keys(statuses[i]).length === 0) return succeed(entry);
            if (code === 6 || code === 9 || code === 10) {
              try {
                const found = await refresh(entry.plan.requestId, entry.accessToken);
                if (found?.record) return fail(entry, new RequestAlreadyRecordedError(found.record));
                return fail(entry, new RevisionConflictError(await refreshUser(entry.accessToken)));
              } catch (error) { return fail(entry, error); }
            }
            fail(entry, new InfrastructureError('Firestore request record write failed.'));
          }));
        }
      } catch (error) { noops.forEach(entry => fail(entry, error)); }
    }
    // Every plan used the same original snapshot. After its CAS is invalidated, later plans
    // cannot become eligible via a guessed version. No mutating write is automatically retried.
    let refreshMutationsPromise, attempts = 0;
    function refreshMutations(accessToken) {
      return refreshMutationsPromise ||= (async () => {
      const ids = [...new Set(mutations.flatMap(item => [item.plan.requestId, ...(item.plan.markRequest ? [item.plan.markRequest.requestId] : [])]))];
      const rows = await bulkRead(ids, accessToken);
      ids.forEach((id, i) => documents.set(id, rows[i]));
      })();
    }
    for (const entry of mutations) {
      try {
        if (invalidated) await refreshMutations(entry.accessToken);
        const found = documents.get(entry.plan.requestId);
        if (found?.record) throw new RequestAlreadyRecordedError(found.record);
        if (invalidated) throw invalidated;
        if (attempts >= MAX_CONTENDED_COMMIT_ATTEMPTS) throw new RequestContentionError();
        attempts++;
        const result = await (deps.commitRequestWrite || commitRequestWrite)(env, entry.accessToken, entry.plan, fetchImpl);
        invalidated = new RevisionConflictError({ revision: result?.revision ?? entry.plan.nextVersion, updateTime: result?.updateTime });
        succeed(entry);
      } catch (error) {
        // Fresh ledger results preserve replay precedence and undo's already_undone refusal.
        // A lost response has unknown commit state; stop subsequent CAS attempts too.
        if (error instanceof RequestAlreadyRecordedError || error instanceof RevisionConflictError) {
          try { await refreshMutations(entry.accessToken); }
          catch (readError) { invalidated = readError; fail(entry, readError); continue; }
        }
        if (!(error instanceof RequestAlreadyRecordedError)) invalidated = error;
        fail(entry, error);
      }
    }
  }
  return { ...deps,
    dispatched() { dispatched++; wake(); },
    completed() { completed++; wake(); },
    toolScope() {
      let isEnrolled = false, isStaged = false;
      return { ...deps,
        projectRead(key, doc, today, select) {
          const prior = projections.get(key);
          if (prior && prior.doc === doc && prior.today === today) return prior.result;
          const result = select(doc, today);
          projections.set(key, { doc, today, result });
          return result;
        },
        getFirestoreAccessToken: getToken, getUserDocument: readUser,
        getKnowledgeDocument(_env, accessToken, capability) {
          if (!knowledge.has(capability)) knowledge.set(capability,
            (deps.getKnowledgeDocument || getKnowledgeDocument)(env, accessToken, capability, fetchImpl));
          return knowledge.get(capability);
        },
        getRequestDocument: readRequest,
        getRequestRecord: async (...args) => (await readRequest(...args))?.record || null,
        enroll(ids) {
          isEnrolled = true; enrolled++;
          ids.forEach(id => candidates.add(id));
          const promise = new Promise((resolve, reject) => enrollmentWaiters.push({ resolve, reject }));
          wake(); return promise;
        },
        toolDone() { if (isEnrolled) enrolled--; if (isStaged) staged--; wake(); },
        commitRequestWrite(_env, accessToken, plan) {
          isStaged = true; staged++;
          const promise = new Promise((resolve, reject) => commits.push({ accessToken, plan, resolve, reject }));
          wake(); return promise;
        }
      };
    }
  };
}
