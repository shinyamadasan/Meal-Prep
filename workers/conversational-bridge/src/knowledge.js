// Fixed capability projections: stored culinary facts only, never recommendations or writes.
import { z } from 'zod';
import { pantrySafety } from './operations/inventory.js';
import '../../../shared/shoppingRead.js';
const shopping = globalThis.MealPrepShoppingRead;
const MAX_LIST_BYTES = 32 * 1024, MAX_DETAIL_BYTES = 64 * 1024;
const text = z.string().trim().min(1).max(160);
export const knowledgeInput = z.object({
 id: text.optional(), query: z.string().trim().max(120).optional(),
 equipment: text.optional(), effort: text.optional(), tag: text.optional(),
 stockOnly: z.boolean().optional(), limit: z.number().int().min(1).max(20).default(10),
 cursor: z.string().max(2048).optional()
}).strict().superRefine((args, ctx) => {
 if (args.id && (args.query || args.equipment || args.effort || args.tag || args.cursor))
  ctx.addIssue({ code: 'custom', message: 'Detail id cannot be combined with search, filters or cursor.' });
});
const RECIPE_KEYS = ('id name description ingredients baseIngredients baseServings currentServings servings instructions method methods equipment effort activeTime tags mealBalance sourceUrl sourceSite importedAt source sourceType originalSource adaptationNotes original adaptation provenance notes nutrition nutritionPerServing calories protein carbs fat fiber sodium sugar basePrepTime prepTime baseCookTime cookTime favorite category cuisine storage fridgeLife freezerLife').split(' ');
const FLAVOR_KEYS = ('id name description ingredients instructions activeTime preparationStyle worksWith tags source sourceUrl sourceSite importedAt original adaptation provenance notes').split(' ');
const STOCK_KEYS = ('id flavorId name portionsInitial portionsRemaining storage preparedAt expiresAt').split(' ');
const SHOP_KEYS = ('id name category quantity unit plannedNeed sources checked userSet custom fromStaple suggested optional').split(' ');
function pick(row, keys) { return Object.fromEntries(keys.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]])); }
function rows(value) {
 if (value == null) return [];
 if (!Array.isArray(value)) throw new Error('invalid_record');
 const ids = new Set();
 return value.map(row => {
  if (!row || typeof row !== 'object' || Array.isArray(row) || !['string','number'].includes(typeof row.id) || !String(row.id)) throw new Error('invalid_record');
  const id = String(row.id);
  if (ids.has(id)) throw new Error('duplicate_id');
  ids.add(id); return { ...row, id };
 }).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
function declared(value) { return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null; }
function minutes(base, legacy) { const n = Number(base); return Number.isFinite(n) ? n : Number.isFinite(Number(legacy)) ? Number(legacy) : 0; }
function culinary(row, detail, flavor) {
 const result = pick(row, flavor ? FLAVOR_KEYS : RECIPE_KEYS);
 result.activeTime = declared(row.activeTime);
 if (!flavor) {
  result.prepMinutes = minutes(row.basePrepTime, row.prepTime);
  result.cookMinutes = minutes(row.baseCookTime, row.cookTime);
  result.appActiveMinutesEstimate = result.activeTime ?? result.prepMinutes + result.cookMinutes;
 }
 if (!detail) {
  delete result.instructions; delete result.notes; delete result.description;
  result.ingredients = (row.baseIngredients || row.ingredients || []).map(ing => {
   if (!ing || typeof ing !== 'object' || typeof ing.name !== 'string') throw new Error('invalid_record');
   return { ...pick(ing, ['name','quantity','baseQuantity','unit','optional']), role: shopping.ingredientLineRole(ing) };
  });
  delete result.baseIngredients;
 }
 return result;
}
function matches(row, args) {
 if (args.query && !JSON.stringify(pick(row, ['name','ingredients','baseIngredients','tags','worksWith'])).toLowerCase().includes(args.query.toLowerCase())) return false;
 return (!args.equipment || row.equipment?.includes(args.equipment)) && (!args.effort || row.effort === args.effort) && (!args.tag || row.tags?.includes(args.tag));
}
function result(data) { return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data }; }
function bytes(value) { return new TextEncoder().encode(JSON.stringify(value)).length; }
async function fingerprint(value) {
 const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
 return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
}
export function validateKnowledgeArgs(tool, raw) {
 const args = knowledgeInput.parse(raw);
 if (tool !== 'get_recipes' && (args.equipment || args.effort)) throw new Error('invalid_arguments');
 if (tool !== 'get_flavors' && args.stockOnly !== undefined) throw new Error('invalid_arguments');
 return args;
}
export async function projectKnowledge(tool, doc, day, raw) {
 const args = validateKnowledgeArgs(tool, raw);
 const detail = !!args.id;
 const library = tool === 'get_recipes' ? rows(doc.recipes) : tool === 'get_flavors' ? rows(doc.flavors) : rows(doc.groceryList);
 let items;
 if (tool === 'get_flavors' && args.stockOnly) {
  items = rows(doc.preparedFlavors).map(row => ({ ...pick(row, STOCK_KEYS), missingLibrary: !library.some(f => f.id === String(row.flavorId)), safety: 'not_evaluated' }));
 } else items = library;
 if (detail) items = items.filter(row => row.id === args.id);
 else items = items.filter(row => matches(row,args));
 const context = await fingerprint({ schema: 1, tool, args: { ...args, cursor: undefined }, updateTime: doc.updateTime, revision: doc.revision, day: tool === 'get_recipes' ? null : day, order: 'id' });
 let start = 0;
 if (args.cursor) {
  let cursor;
  try { cursor = JSON.parse(atob(args.cursor)); } catch { throw new Error('invalid_cursor'); }
  if (cursor.context !== context) throw new Error('stale_cursor');
  if (cursor.binding !== await fingerprint({ context, position:cursor.position })) throw new Error('invalid_cursor');
  if (!Number.isInteger(cursor.position) || cursor.position < 1 || cursor.position >= items.length) throw new Error('invalid_cursor');
  start = cursor.position;
 }
 const selected = items.slice(start, start + (detail ? 1 : args.limit));
 const projected = selected.map(row => {
  if (tool === 'get_recipes') return culinary(row,detail,false);
  if (tool === 'get_flavors') return args.stockOnly ? row : { ...culinary(row,detail,true), preparedStock: rows(doc.preparedFlavors).filter(p => String(p.flavorId) === row.id).map(p => pick(p,STOCK_KEYS)) };
  const pantry = rows(doc.pantry), available = p => pantrySafety(p,day).usable === true;
  const matching = pantry.filter(p => shopping.ingredientNamesMatch(row.name,p.name));
  return { ...pick(row,SHOP_KEYS), amount: shopping.groceryRowAmount(row, shopping.groceryUnitsCompatible),
   role: row.optional === true || /\(optional\)|,\s*optional\b/i.test(row.name) ? 'optional' : 'uncertain',
   available: shopping.groceryItemInPantry(row,pantry,available), selected: shopping.groceryItemChecked(row,pantry,available), purchased: !!row.checked,
   availableMatches: matching.filter(available).map(p => ({id:p.id})),
   restockEvidence: matching.map(p => ({ id:p.id, staple:globalThis.MealPrepFoodSafety.isStaple(p), stockLevel:p.stockLevel ?? null, quantity:p.quantity ?? null, unit:p.unit ?? null, dismissed:!!p.suggestDismissed, minimumStockQuantity:globalThis.MealPrepFoodSafety.INGREDIENT_DB.find(entry => entry.name === p.name)?.minStockQty ?? null })),
   coverage: 'presence_only', restock: matching.filter(shopping.shouldRestockStaple).map(p => ({ id:p.id, stockLevel:p.stockLevel })), suggested: !!row.suggested };
 });
 if (detail && !projected.length) throw new Error('not_found');
 const end = start + selected.length;
 const data = { ok:true, revision:doc.revision, updateTime:doc.updateTime, items:projected, complete:end === items.length,
  nextCursor:end < items.length ? btoa(JSON.stringify({ context,position:end, binding:await fingerprint({ context,position:end }) })) : null };
 const output = result(data);
 // Budget includes both SDK representations; reserve a bounded JSONRPC envelope (max8192B request id).
 if (bytes(output) + 8192 > (detail ? MAX_DETAIL_BYTES : MAX_LIST_BYTES)) throw new Error('record_too_large');
 return output;
}
