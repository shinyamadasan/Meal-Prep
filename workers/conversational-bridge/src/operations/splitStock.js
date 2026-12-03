// Repackage one measured raw lot. This is neither consumption nor preparation: every
// date, classification and storage-history field is inherited without restarting a clock.
import { NotFoundError, ValidationError } from '../errors.js';
import { listInventoryWithSafety, readableId, requireHouseholdDay } from './inventory.js';
import { isCookedLot } from './convert.js';
import { fridgeClock } from './nameSafety.js';
import { effectiveStorage, readBackItem, uncountedSpanError } from './pantryItems.js';
import { historyMayBeIncomplete, stampWrite } from './historyStamp.js';
import { convertQuantity } from './quantity.js';

function refuse(code, message, field = 'ingredientId') {
  throw new ValidationError(code + ': ' + message + ' Nothing was changed.', { field, code });
}

export function validateSplitArgs(input, today) {
  requireHouseholdDay(today);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    refuse('invalid_split', 'Provide ingredientId and portions.');
  }
  const extra = Object.keys(input).find((key) => !['ingredientId', 'portions'].includes(key));
  if (extra) refuse('invalid_split', 'Unknown split field "' + extra + '".', extra);
  if (typeof input.ingredientId !== 'string' || !input.ingredientId.trim()) {
    refuse('invalid_split', 'ingredientId must be a non-blank string from get_inventory.');
  }
  if (!Number.isInteger(input.portions) || input.portions < 2 || input.portions > 32) {
    refuse('invalid_split', 'portions must be a whole number from 2 to 32.', 'portions');
  }
}

// Stock quantities are decimal measurements. Avoid both binary subtraction drift
// and a rounded third masquerading as an exact equal portion. Up to five additional
// decimal places suffice for denominators 2..32 having only factors 2 and 5.
function decimalParts(value) {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  return { coefficient: BigInt(whole + fraction), scale: fraction.length - Number(exponent) };
}

function equalQuantity(quantity, portions) {
  const original = decimalParts(quantity);
  let { coefficient, scale } = original;
  const divisor = BigInt(portions);
  for (let added = 0; added <= 5; added++, coefficient *= 10n, scale++) {
    if (coefficient % divisor !== 0n) continue;
    const each = Number(String(coefficient / divisor) + 'e' + String(-scale));
    if (!Number.isFinite(each) || each <= 0) break;
    const stored = decimalParts(each);
    const commonScale = Math.max(original.scale, stored.scale);
    if (stored.coefficient * divisor * 10n ** BigInt(commonScale - stored.scale) ===
        original.coefficient * 10n ** BigInt(commonScale - original.scale)) return each;
    break;
  }
  refuse('invalid_split', 'This amount cannot be represented as exactly equal measured portions; clarify the amounts.', 'portions');
}

// Pure domain plan: caller owns authentication, request deduplication, CAS and undo.
// generateId is mandatory and supplied by the caller, never from tool arguments.
export function splitStock(doc, input, { today, nowMs, generateId }) {
  validateSplitArgs(input, today);
  if (!Number.isFinite(nowMs) || !Number.isFinite(new Date(nowMs).getTime())) throw new Error('A finite clock is required.');
  if (typeof generateId !== 'function') throw new Error('An ID generator is required.');
  if (!doc || !Array.isArray(doc.pantry)) refuse('invalid_record', 'The pantry could not be read safely.');
  const pantry = doc.pantry;
  const deletionsPantry = doc.deletions?.pantry || {};
  if (typeof deletionsPantry !== 'object' || Array.isArray(deletionsPantry)) {
    refuse('invalid_record', 'The pantry deletion markers could not be read safely.');
  }
  const matches = pantry.filter((p) => p && readableId(p.id) && String(p.id) === input.ingredientId);
  if (!matches.length || Object.hasOwn(deletionsPantry, input.ingredientId)) throw new NotFoundError('No active pantry record with that ingredientId.');
  if (matches.length !== 1) refuse('invalid_record', 'The pantry has duplicate records for this ingredientId.');
  const source = matches[0];
  const [read] = listInventoryWithSafety([source], today);
  if (!read || read.tracking == null) refuse('invalid_record', 'This lot could not be read safely; check it in the app.');
  if (read.tracking !== 'quantity' || !Number.isFinite(source.quantity) || source.quantity <= 0 || source.quantity > Number.MAX_SAFE_INTEGER) {
    refuse('presence_only', 'A split requires a positive measured quantity and known unit; clarify the amount first.');
  }
  convertQuantity(source.quantity, source.unit, source.unit);
  if (read.safety.status === 'expired') refuse('expired_input', 'This lot is expired and cannot be split from chat; it should not be eaten.');
  if (read.safety.usable !== true || ['unknown', 'check'].includes(read.safety.status)) {
    refuse('input_not_usable', 'This lot is not usable without a warning; check it in the app.');
  }
  const asFridge = Object.assign({}, source, { storage: 'fridge' });
  if (isCookedLot(asFridge, today)) refuse('cooked_input', 'Cooked food belongs in ready food.');
  const storage = effectiveStorage(source);
  const clock = fridgeClock(asFridge, today);
  if (storage === 'counter' && clock) refuse('unsafe_storage', 'This lot needs refrigeration; check its storage in the app.');
  if (storage === 'freezer' && clock) refuse('thaw_first', 'Record how and when this raw lot thawed with update_pantry_item before splitting it.');
  if (historyMayBeIncomplete(source)) refuse('needs_storage_history', 'This lot has changed since its storage history was recorded; check its history first.');
  const uncounted = uncountedSpanError(source.name, source, 'The split');
  if (uncounted) throw uncounted;
  const quantity = equalQuantity(source.quantity, input.portions);
  const taken = new Set(pantry.filter((p) => p && readableId(p.id)).map((p) => String(p.id)));
  const ids = Array.from({ length: input.portions }, () => {
    const id = generateId();
    // IDs are opaque single segments. No caller-controlled paths or special map keys.
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
        ['__proto__', 'constructor', 'prototype'].includes(id) || taken.has(id) || Object.hasOwn(deletionsPantry, id)) {
      refuse('invalid_split', 'The generated lot ID is invalid or already used.');
    }
    taken.add(id);
    return id;
  });
  const nowIso = new Date(nowMs).toISOString();
  const records = ids.map((id) => stampWrite(source, Object.assign(structuredClone(source), { id, quantity }), nowIso));
  const items = records.map((record) => readBackItem(record, today));
  if (items.some((item) => item.safety.usable !== true || ['expired', 'unknown', 'check'].includes(item.safety.status))) {
    refuse('produce_not_usable', 'The portions would not be usable; check the source in the app.');
  }
  const nextPantry = pantry.filter((p) => p !== source).concat(records);
  const nextDeletions = { ...deletionsPantry, [input.ingredientId]: nowIso };
  return {
    pantry: nextPantry, deletionsPantry: nextDeletions, source, records, items, removedAny: true,
    write: { fieldPaths: ['pantry', 'deletions.pantry'], fields: { pantry: nextPantry, deletions: { pantry: nextDeletions } } }
  };
}
