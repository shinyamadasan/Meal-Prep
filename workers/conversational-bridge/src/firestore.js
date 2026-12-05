// Firestore REST v1 transport: typed-value codec + a narrow client scoped to the single
// `users/{uid}` document this bridge is allowed to touch. No arbitrary path/collection ever
// reaches this module — callers pass only `env.TARGET_UID` (baked in by auth.js) and a fixed
// field mask (`pantry`, `cookedMeals`, `mealConsumptions`, `deletions`, `version`). Chat writes
// (TASK-093) also create that user's `mcpRequests/{requestId}` record in the same commit.
//
// Firestore REST represents every value as a typed wrapper (stringValue, integerValue as a
// STRING, doubleValue, booleanValue, nullValue, arrayValue, mapValue). encodeValue/decodeValue
// round-trip plain JS <-> that wire shape so the operations layer never has to think about it.

const FIRESTORE_HOST = 'https://firestore.googleapis.com';
const BRIDGE_FIELD_PATHS = ['pantry', 'cookedMeals', 'mealConsumptions', 'deletions', 'version'];

export class InfrastructureError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'InfrastructureError';
    this.code = 'infrastructure_error';
    this.cause = cause;
  }
}

export class RevisionConflictError extends Error {
  constructor(current) {
    super('Document was modified since it was read.');
    this.name = 'RevisionConflictError';
    this.code = 'revision_conflict';
    this.current = current; // { revision, pantry, cookedMeals, deletions }
  }
}

export function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: value.length ? { values: value.map(encodeValue) } : {} };
  }
  if (typeof value === 'object') {
    return { mapValue: { fields: encodeFields(value) } };
  }
  throw new InfrastructureError('Cannot encode value of type ' + typeof value + ' for Firestore.');
}

export function encodeFields(obj) {
  const fields = {};
  Object.keys(obj || {}).forEach((key) => {
    if (obj[key] === undefined) return; // Firestore rejects undefined; drop rather than send it
    fields[key] = encodeValue(obj[key]);
  });
  return fields;
}

export function decodeValue(wrapped) {
  if (wrapped == null) return null;
  if ('nullValue' in wrapped) return null;
  if ('stringValue' in wrapped) return wrapped.stringValue;
  if ('booleanValue' in wrapped) return wrapped.booleanValue;
  if ('integerValue' in wrapped) return parseInt(wrapped.integerValue, 10);
  if ('doubleValue' in wrapped) return wrapped.doubleValue;
  if ('timestampValue' in wrapped) return wrapped.timestampValue;
  if ('arrayValue' in wrapped) return (wrapped.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in wrapped) return decodeFields(wrapped.mapValue.fields || {});
  return null;
}

export function decodeFields(fields) {
  const out = {};
  Object.keys(fields || {}).forEach((key) => { out[key] = decodeValue(fields[key]); });
  return out;
}

function documentPath(env) {
  return 'projects/' + env.FIRESTORE_PROJECT_ID + '/databases/(default)/documents/users/' + env.TARGET_UID;
}

function documentUrl(env, extraParams) {
  const url = new URL(FIRESTORE_HOST + '/v1/' + documentPath(env));
  BRIDGE_FIELD_PATHS.forEach((p) => url.searchParams.append('mask.fieldPaths', p));
  Object.keys(extraParams || {}).forEach((k) => url.searchParams.set(k, extraParams[k]));
  return url;
}

async function readErrorBody(response) {
  try {
    const data = await response.json();
    return (data && data.error && data.error.status) || null;
  } catch (e) {
    return null;
  }
}

// Absent -> []. Present but not an array is passed through as-is (NOT coerced to []) so a consume
// can refuse to overwrite it rather than silently destroy unexpected data.
function decodeMealConsumptions(value) {
  return value == null ? [] : value;
}

// Reads the bridge-scoped slice of the user's document. A missing document (never yet saved
// by the app) decodes as an empty, version-0 shell rather than an error — there is nothing to
// read or conflict with yet.
export async function getUserDocument(env, accessToken, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(documentUrl(env).toString(), {
      headers: { Authorization: 'Bearer ' + accessToken }
    });
  } catch (cause) {
    throw new InfrastructureError('Firestore read failed.', cause);
  }

  if (response.status === 404) {
    return { exists: false, revision: 0, updateTime: null, pantry: [], cookedMeals: [], mealConsumptions: [], deletions: {} };
  }
  if (!response.ok) {
    const status = await readErrorBody(response);
    throw new InfrastructureError('Firestore read failed (' + (status || response.status) + ').');
  }

  let doc;
  try {
    doc = await response.json();
  } catch (cause) {
    throw new InfrastructureError('Firestore returned an unreadable document.', cause);
  }
  const fields = decodeFields(doc.fields || {});
  return {
    exists: true,
    revision: typeof fields.version === 'number' ? fields.version : 0,
    updateTime: doc.updateTime || null,
    pantry: Array.isArray(fields.pantry) ? fields.pantry : [],
    cookedMeals: Array.isArray(fields.cookedMeals) ? fields.cookedMeals : [],
    mealConsumptions: decodeMealConsumptions(fields.mealConsumptions),
    deletions: fields.deletions && typeof fields.deletions === 'object' ? fields.deletions : {}
  };
}

// Applies a narrow PATCH: only `updateMask.fieldPaths` are touched, and the write is guarded by
// `currentDocument.updateTime` so the whole check-then-set is atomic at the Firestore protocol
// level (D-082) rather than a separate read-then-hope race in our own code. On a precondition
// failure we re-read the live document and surface it as a RevisionConflictError so the caller
// gets fresh state to retry against, per the operation contract.
export async function patchUserDocument(env, accessToken, { fieldPaths, fields, expectedUpdateTime, nextVersion }, fetchImpl = fetch) {
  const patchFields = Object.assign({}, fields, { version: nextVersion });
  const url = documentUrl(env);
  fieldPaths.concat(['version']).forEach((p) => url.searchParams.append('updateMask.fieldPaths', p));
  if (expectedUpdateTime) url.searchParams.set('currentDocument.updateTime', expectedUpdateTime);
  else url.searchParams.set('currentDocument.exists', 'false');

  let response;
  try {
    response = await fetchImpl(url.toString(), {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: encodeFields(patchFields) })
    });
  } catch (cause) {
    throw new InfrastructureError('Firestore write failed.', cause);
  }

  if (!response.ok) {
    // FAILED_PRECONDITION is Firestore's exact error status for a currentDocument guard
    // (updateTime mismatch or unexpected exists/not-exists) — the one case that means someone
    // else wrote first, not that our request was malformed. Re-read and surface fresh state so
    // the caller can decide whether to retry (D-082 concurrency model). Anything else (bad
    // request shape, auth failure re-surfacing here, transient 5xx) is a real infrastructure
    // failure and must not be reinterpreted as a conflict.
    const status = await readErrorBody(response);
    if (status === 'FAILED_PRECONDITION' || status === 'ABORTED') {
      const current = await getUserDocument(env, accessToken, fetchImpl);
      throw new RevisionConflictError(current);
    }
    throw new InfrastructureError('Firestore write failed (' + (status || response.status) + ').');
  }

  let doc;
  try {
    doc = await response.json();
  } catch (cause) {
    throw new InfrastructureError('Firestore returned an unreadable document after write.', cause);
  }
  const decoded = decodeFields(doc.fields || {});
  return {
    exists: true,
    revision: typeof decoded.version === 'number' ? decoded.version : nextVersion,
    updateTime: doc.updateTime || null,
    pantry: Array.isArray(decoded.pantry) ? decoded.pantry : [],
    cookedMeals: Array.isArray(decoded.cookedMeals) ? decoded.cookedMeals : [],
    mealConsumptions: decodeMealConsumptions(decoded.mealConsumptions),
    deletions: decoded.deletions && typeof decoded.deletions === 'object' ? decoded.deletions : {}
  };
}

// ---- Chat write requests (TASK-093, PROP-041 P1-3) -------------------------------------------
// The ONE other document this bridge may touch: `users/{uid}/mcpRequests/{requestId}`, where
// requestId has already passed operations/requests.js validateRequestId() (8-128 chars of
// [A-Za-z0-9_-]), so it cannot carry a path separator. The uid is still only env.TARGET_UID.

export class RequestAlreadyRecordedError extends Error {
  constructor(record) {
    super('This request was already recorded.');
    this.name = 'RequestAlreadyRecordedError';
    this.code = 'request_already_recorded';
    this.record = record;
  }
}

const REQUEST_TIMESTAMP_FIELDS = ['createdAt', 'expireAt'];

function requestDocumentPath(env, requestId) {
  return documentPath(env) + '/mcpRequests/' + requestId;
}

// createdAt / expireAt are Firestore timestamps (a TTL policy only honours a timestamp field);
// everything else uses the ordinary codec. Read back, a timestamp decodes to its RFC 3339 string.
export function encodeRequestRecord(record) {
  const plain = Object.assign({}, record);
  REQUEST_TIMESTAMP_FIELDS.forEach((key) => { delete plain[key]; });
  const fields = encodeFields(plain);
  REQUEST_TIMESTAMP_FIELDS.forEach((key) => {
    if (record[key] != null) fields[key] = { timestampValue: record[key] };
  });
  return fields;
}

// The stored request record, or null when this requestId has never committed.
export async function getRequestRecord(env, accessToken, requestId, fetchImpl = fetch) {
  const found = await getRequestDocument(env, accessToken, requestId, fetchImpl);
  return found ? found.record : null;
}

// The stored request record plus its Firestore updateTime (TASK-095: undo marks the original
// record with `undoneBy` under an updateTime precondition), or null when it never committed.
export async function getRequestDocument(env, accessToken, requestId, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(FIRESTORE_HOST + '/v1/' + requestDocumentPath(env, requestId), {
      headers: { Authorization: 'Bearer ' + accessToken }
    });
  } catch (cause) {
    throw new InfrastructureError('Firestore request read failed.', cause);
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    const status = await readErrorBody(response);
    throw new InfrastructureError('Firestore request read failed (' + (status || response.status) + ').');
  }
  let doc;
  try {
    doc = await response.json();
  } catch (cause) {
    throw new InfrastructureError('Firestore returned an unreadable request record.', cause);
  }
  return { record: decodeFields(doc.fields || {}), updateTime: doc.updateTime || null };
}

// ONE atomic `documents:commit` of two writes — both apply or neither does:
//   1. the same guarded user-document update patchUserDocument() makes (same field mask plus
//      `version`, same `currentDocument.updateTime` precondition, or `exists:false` for a
//      not-yet-created document);
//   2. a create-only request record (`currentDocument.exists:false`).
// A failed precondition is either a newer user document (-> RevisionConflictError with fresh
// state, as before) or the same requestId committed first by a concurrent call (->
// RequestAlreadyRecordedError carrying that record, so the caller answers it as a replay).
// `markRequest` (undo_request only, TASK-095) adds a third write to the same commit: a field update
// of ANOTHER request record (`undoneBy`) guarded by that record's updateTime, so two undos of one
// request can never both apply.
export async function commitRequestWrite(env, accessToken, { fieldPaths, fields, expectedUpdateTime, nextVersion, requestId, record, recordOnly, markRequest }, fetchImpl = fetch) {
  const writes = [];
  // recordOnly: a no-op change commits only its request record (the user document is untouched,
  // its version unchanged), so the requestId is spent and a retry replays the same answer.
  if (!recordOnly) {
    writes.push({
      update: { name: documentPath(env), fields: encodeFields(Object.assign({}, fields, { version: nextVersion })) },
      updateMask: { fieldPaths: fieldPaths.concat(['version']) },
      currentDocument: expectedUpdateTime ? { updateTime: expectedUpdateTime } : { exists: false }
    });
  }
  writes.push({
    update: { name: requestDocumentPath(env, requestId), fields: encodeRequestRecord(record) },
    currentDocument: { exists: false }
  });
  if (markRequest) {
    if (!markRequest.updateTime) throw new InfrastructureError('A request record update needs its updateTime.');
    writes.push({
      update: { name: requestDocumentPath(env, markRequest.requestId), fields: encodeFields(markRequest.fields) },
      updateMask: { fieldPaths: Object.keys(markRequest.fields) },
      currentDocument: { updateTime: markRequest.updateTime }
    });
  }
  const url = FIRESTORE_HOST + '/v1/projects/' + env.FIRESTORE_PROJECT_ID + '/databases/(default)/documents:commit';

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes })
    });
  } catch (cause) {
    throw new InfrastructureError('Firestore write failed.', cause);
  }

  if (!response.ok) {
    const status = await readErrorBody(response);
    if (status === 'FAILED_PRECONDITION' || status === 'ABORTED' || status === 'ALREADY_EXISTS') {
      const existing = await getRequestRecord(env, accessToken, requestId, fetchImpl);
      if (existing) throw new RequestAlreadyRecordedError(existing);
      const current = await getUserDocument(env, accessToken, fetchImpl);
      throw new RevisionConflictError(current);
    }
    throw new InfrastructureError('Firestore write failed (' + (status || response.status) + ').');
  }

  let body;
  try {
    body = await response.json();
  } catch (cause) {
    throw new InfrastructureError('Firestore returned an unreadable commit response.', cause);
  }
  const results = (body && body.writeResults) || [];
  return {
    revision: nextVersion,
    updateTime: (results[0] && results[0].updateTime) || (body && body.commitTime) || null
  };
}

// Request-local bulk transports. Results are keyed by document name because batchGet may
// return documents in any order. No user mutation is ever sent through batchWrite.
export async function batchGetRequestDocuments(env, accessToken, ids, fetchImpl = fetch) {
  const names = ids.map(id => requestDocumentPath(env, id));
  const response = await fetchImpl(FIRESTORE_HOST + '/v1/projects/' + env.FIRESTORE_PROJECT_ID + '/databases/(default)/documents:batchGet', {
    method: 'POST', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ documents: names })
  });
  if (!response.ok) throw new InfrastructureError('Firestore batch request read failed.');
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new InfrastructureError('Firestore returned an unreadable batch read.');
  const found = new Map();
  const expected = new Set(names);
  for (const row of rows) {
    const object = value => value != null && typeof value === 'object' && !Array.isArray(value);
    if (!object(row) || Object.hasOwn(row, 'found') === Object.hasOwn(row, 'missing')) {
      throw new InfrastructureError('Firestore returned an ambiguous batch read.');
    }
    const name = row.found?.name ?? row.missing;
    if (typeof name !== 'string' || !expected.has(name) || found.has(name) ||
        (Object.hasOwn(row, 'found') && (!object(row.found) ||
          (row.found.fields != null && !object(row.found.fields))))) {
      throw new InfrastructureError('Firestore returned an unexpected batch document.');
    }
    found.set(name, Object.hasOwn(row, 'found')
      ? { record: decodeFields(row.found.fields || {}), updateTime: row.found.updateTime || null } : null);
  }
  return ids.map((id, i) => {
    if (!found.has(names[i])) throw new InfrastructureError('Firestore batch read omitted a document.');
    return found.get(names[i]);
  });
}

export async function batchCreateRequestRecords(env, accessToken, entries, fetchImpl = fetch) {
  const response = await fetchImpl(FIRESTORE_HOST + '/v1/projects/' + env.FIRESTORE_PROJECT_ID + '/databases/(default)/documents:batchWrite', {
    method: 'POST', headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: entries.map(entry => ({
      update: { name: requestDocumentPath(env, entry.requestId), fields: encodeRequestRecord(entry.record) },
      currentDocument: { exists: false }
    })) })
  });
  if (!response.ok) throw new InfrastructureError('Firestore batch request write failed.');
  const body = await response.json();
  if (!Array.isArray(body.status) || body.status.length !== entries.length) throw new InfrastructureError('Firestore returned an unreadable batch write.');
  if (body.status.some(status => status == null || typeof status !== 'object' || Array.isArray(status) ||
      (Object.hasOwn(status, 'code') && (!Number.isInteger(status.code) || status.code < 0 || status.code > 16)) ||
      (!Object.hasOwn(status, 'code') && Object.keys(status).length !== 0))) {
    throw new InfrastructureError('Firestore returned an unreadable batch write status.');
  }
  return body.status;
}

// Capability readers deliberately do not widen the V2 read/write snapshot.
const KNOWLEDGE_MASKS = Object.freeze({
  get_recipes: Object.freeze(['recipes', 'version']),
  get_flavors: Object.freeze(['flavors', 'preparedFlavors', 'version']),
  get_shopping_list: Object.freeze(['groceryList', 'pantry', 'version'])
});
export async function getKnowledgeDocument(env, accessToken, capability, fetchImpl = fetch) {
  const mask = KNOWLEDGE_MASKS[capability];
  if (!mask) throw new InfrastructureError('Unknown read capability.');
  const url = new URL(FIRESTORE_HOST + '/v1/' + documentPath(env));
  mask.forEach(field => url.searchParams.append('mask.fieldPaths', field));
  const response = await fetchImpl(url.toString(), { headers: { Authorization: 'Bearer ' + accessToken } });
  if (response.status === 404) return { revision: 0, updateTime: null };
  if (!response.ok) throw new InfrastructureError('Knowledge read failed.');
  const wire = await response.json();
  const result = { revision: 0, updateTime: wire.updateTime || null };
  // Decode only the requested fields even if a faulty transport returns extra fields.
  for (const field of mask) {
    const value = decodeValue(wire.fields?.[field]);
    if (field === 'version') result.revision = typeof value === 'number' ? value : 0;
    else result[field] = value == null ? [] : value;
  }
  return result;
}
