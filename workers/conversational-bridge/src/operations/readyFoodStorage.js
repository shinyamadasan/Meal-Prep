// Move an existing ready-food batch without creating portions, consumption facts
// or a new cook/thaw clock. Authentication, CAS and request history belong to callers.
import { NotFoundError, ValidationError } from '../errors.js';
import { isCalendarDay, readableId, requireHouseholdDay } from './inventory.js';
import { listReadyFoodWithSafety } from './readyFood.js';

function refuse(code, message, field = 'cookedMealId') {
  throw new ValidationError(code + ': ' + message + ' Nothing was changed.', { field, code });
}

export function validateReadyFoodStorageArgs(input, today) {
  requireHouseholdDay(today);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    refuse('invalid_storage', 'Provide cookedMealId and storage.');
  }
  const extra = Object.keys(input).find((key) => !['cookedMealId', 'storage'].includes(key));
  if (extra) refuse('invalid_storage', 'Unknown storage field "' + extra + '".', extra);
  if (typeof input.cookedMealId !== 'string' || !input.cookedMealId.trim()) {
    refuse('invalid_storage', 'cookedMealId must be a non-blank string from get_ready_food.');
  }
  if (!['fridge', 'freezer'].includes(input.storage)) {
    refuse('invalid_storage', 'storage must be fridge or freezer.', 'storage');
  }
}

function requireUsable(item, destination = false) {
  if (!item || item.safety.usable !== true || ['expired', 'unknown', 'check'].includes(item.safety.status)) {
    refuse(destination ? 'storage_not_usable' : 'input_not_usable', destination
      ? 'The batch would not be usable in that storage with its original cooked date. Check it in the app; a move cannot restart its cooked date or invent a thaw date.'
      : 'The existing batch is unsafe, unknown or has a warning (' + (item?.safety.label || 'unreadable record') + '); check it in the app before changing storage.');
  }
}

export function setReadyFoodStorage(doc, input, { today, nowMs }) {
  validateReadyFoodStorageArgs(input, today);
  if (!Number.isFinite(nowMs) || !Number.isFinite(new Date(nowMs).getTime())) throw new Error('A finite clock is required.');
  if (!doc || !Array.isArray(doc.cookedMeals)) refuse('invalid_record', 'The ready-food batches could not be read safely.');
  const markers = doc.deletions?.cookedMeals || {};
  if (typeof markers !== 'object' || Array.isArray(markers)) refuse('invalid_record', 'The ready-food deletion markers could not be read safely.');
  const matches = doc.cookedMeals.filter((meal) => meal && readableId(meal.id) && String(meal.id) === input.cookedMealId);
  if (!matches.length || Object.hasOwn(markers, input.cookedMealId)) throw new NotFoundError('No active ready-food batch with that cookedMealId.');
  if (matches.length !== 1) refuse('invalid_record', 'Duplicate ready-food batches use this cookedMealId.');
  const source = matches[0];
  const [before] = listReadyFoodWithSafety([source], today);
  requireUsable(before);
  // A future cook date cannot establish how much fridge time has already passed.
  if (!isCalendarDay(source.cookedDate) || source.cookedDate > today) refuse('input_not_usable', 'The batch needs a valid cooked date no later than today; check it in the app.');
  if (before.storage === input.storage) {
    return { cookedMeals: doc.cookedMeals, record: source, item: before, unchanged: true, write: null };
  }
  const record = Object.assign(structuredClone(source), { storage: input.storage, updatedAt: new Date(nowMs).toISOString() });
  const [item] = listReadyFoodWithSafety([record], today);
  requireUsable(item, true);
  const cookedMeals = doc.cookedMeals.map((meal) => meal === source ? record : meal);
  return {
    cookedMeals, record, item, unchanged: false,
    write: { fieldPaths: ['cookedMeals'], fields: { cookedMeals } }
  };
}
