// Detached pantry batch folding. The individual tool plans own all business rules.
import { readableId } from './inventory.js';
import { UndoRefusedError } from './requests.js';
import '../../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;

export function planChanges(doc, plans, operations, operationError) {
  return FoodSafety.withPantryEvaluation(() => foldChanges(doc, plans, operations, operationError));
}

function foldChanges(doc, plans, operations, operationError) {
  // Canonical operations copy changed records. Preserve untouched references so request
  // snapshots (and therefore undo conflict checks) include only affected records.
  let current = Object.assign({}, doc, { deletions: Object.assign({}, doc.deletions) });
  const paths = new Set();
  const removed = new Set();
  const results = [];
  plans.forEach((plan, index) => {
    const operation = operations[index];
    try {
      const step = plan.apply(current);
      if (step.write) {
        const fields = step.write.fields;
        if (fields.pantry) {
          const kept = new Set(fields.pantry.map((p) => p && readableId(p.id) ? String(p.id) : null));
          (current.pantry || []).forEach((p) => {
            if (p && readableId(p.id) && !kept.has(String(p.id))) removed.add(String(p.id));
          });
        }
        current = Object.assign({}, current, fields, {
          deletions: Object.assign({}, current.deletions, fields.deletions || {})
        });
        step.write.fieldPaths.forEach((path) => paths.add(path));
      }
      // One batch revision; intermediate readbacks deliberately omit a revision.
      const { revision, ...result } = step.result(doc.revision);
      results.push({ index: index + 1, tool: operation.tool, result });
    } catch (error) { throw operationError(error, index, operation.tool); }
  });
  const fields = {};
  if (paths.has('pantry')) fields.pantry = current.pantry;
  if (paths.has('deletions.pantry')) fields.deletions = { pantry: current.deletions.pantry };
  return { write: paths.size ? { fieldPaths: [...paths], fields } : null, results, removedCount: removed.size };
}

// Return the after-state to check, or null when this is only a stock change.
export function undoSafetyCurrent(record, id, current, restored, requestId) {
  if (!Array.isArray(record.result.operations)) {
    throw new UndoRefusedError('undo_record_incomplete', 'The batch operation readbacks are missing. Nothing was changed.');
  }
  if (!current && restored) {
    const editedThenRemoved = record.result.operations.some((operation) => operation.tool === 'update_pantry_item' &&
      operation.result.unchanged === false && operation.result.item && operation.result.item.ingredientId === id);
    // The final snapshot no longer carries that edit's complete storage history. Restoring the
    // original freezer/date state could erase a thaw, so fail closed instead of reconstructing
    // a stored record from a deliberately lossy user-facing readback.
    if (editedThenRemoved) throw new UndoRefusedError('unsafe_restore', 'Request "' + requestId +
      '" cannot be undone from chat: it edited and then removed pantry item "' + id +
      '", so its intervening storage history cannot be restored safely. Nothing was changed. Check it in the app.');
  }
  if (!current || !restored) return null;
  // Stock-only undo keeps its existing semantics. When the batch also edited safety metadata,
  // compare safety at the same stock amount/level: restocking is not itself a safety improvement.
  const safetyFields = ['storage', 'purchaseDate', 'expiryDate', 'dateMode', 'printedDateKind',
    'foodType', 'fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod'];
  if (safetyFields.every((field) => current[field] === restored[field])) return null;
  return Object.assign({}, current, { quantity: restored.quantity, stockLevel: restored.stockLevel, staple: restored.staple });
}
