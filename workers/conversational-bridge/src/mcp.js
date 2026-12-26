import { knowledgeInput, projectKnowledge, validateKnowledgeArgs } from './knowledge.js';
import { getKnowledgeDocument } from './firestore.js';
import {
  McpServer,
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse
} from '@modelcontextprotocol/server';
import { z } from 'zod';
import { getFirestoreAccessToken } from './auth.js';
import { requestIo, RequestContentionError } from './requestIo.js';
import { commitRequestWrite, getRequestDocument, getRequestRecord, getUserDocument, RequestAlreadyRecordedError, RevisionConflictError } from './firestore.js';
import { AmbiguousError, InsufficientServingsError, InsufficientStockError, NotFoundError, ValidationError } from './errors.js';
import { splitStock } from './operations/splitStock.js';
import { setReadyFoodStorage } from './operations/readyFoodStorage.js';
import * as inventory from './operations/inventory.js';
import * as pantryItems from './operations/pantryItems.js';
import * as convert from './operations/convert.js';
import * as pantryBatch from './operations/applyChanges.js';
import * as readyFood from './operations/readyFood.js';
import * as requests from './operations/requests.js';
import { householdDayFromEnv } from './householdDay.js';
import { INVENTORY_UNITS } from './operations/quantity.js';
import '../../../shared/foodSafety.js';
import {
  MCP_SCOPE,
  MCP_WRITE_SCOPE,
  McpAuthError,
  mcpAuthChallenge,
  requireMcpReadContext,
  requireMcpWriteContext
} from './mcpAuth.js';

const MAX_MCP_BODY_BYTES = 8 * 1024;
// The app's cooked-leftover fridge limit, from the shared rules (loaded by the operations imports).
const COOKED_FRIDGE_LIMIT = globalThis.MealPrepFoodSafety.COOKED_FRIDGE_LIMIT;
const PRODUCTION_HOSTNAME = 'meal-prep-conversational-bridge.shinyamadasan.workers.dev';
const ALLOWED_HOSTNAMES = localhostAllowedHostnames().concat(PRODUCTION_HOSTNAME);
const ALLOWED_ORIGIN_HOSTNAMES = localhostAllowedOrigins().concat(PRODUCTION_HOSTNAME);

const READ_SECURITY_SCHEMES = [{ type: 'oauth2', scopes: [MCP_SCOPE] }];
const READ_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false
};

const WRITE_SECURITY_SCHEMES = [{ type: 'oauth2', scopes: [MCP_WRITE_SCOPE] }];
// idempotentHint is deliberately false: recordCookedFood() mints a fresh random cookedMealId on
// every call, so two calls made with two different (sequentially valid) expectedRevision values
// create two distinct records. Conflict-safety under expectedRevision is not idempotence.
// Optional consume can use up a pantry lot and write its tombstone: advertise that worst case.
const WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false
};

// consume_ready_food has its own annotations: consuming the final serving removes the record and
// writes a deletion tombstone, so destructiveHint is true (the tool's worst case). idempotentHint
// is false: replaying with a freshly re-read revision consumes AGAIN. A replay with the SAME
// revision is safe only because the first success advanced it (revision_conflict) — conflict-safety
// is not idempotence, and transport/model replay of this tool is unsafe.
const CONSUME_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false
};

// A stock delta is not idempotent: replaying it against a fresh revision consumes again.
const CONSUME_STOCK_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false
};

// A stock delta is not idempotent: replaying it against a fresh revision adds stock again.
const ADD_STOCK_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false
};

const MARK_OUT_OF_STOCK_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false
};

// set_stock_level (TASK-098) overwrites a staple's level (and can turn an item into a staple), so
// destructiveHint is true; idempotentHint is true for the same reason as set_inventory_quantity:
// the same arguments (same expectedRevision) add no further effect.
const SET_STOCK_LEVEL_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false
};

const MARK_IN_STOCK_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};

// set_inventory_quantity overwrites an existing quantity, so destructiveHint is true (false would
// mean additive-only updates). idempotentHint is true by the MCP definition: repeated calls with the
// SAME ARGUMENTS add no further effect. expectedRevision is one of the arguments, so an exact
// replay (same revision) is a revision_conflict with zero mutation; a call with the new revision is
// a different call, not a replay.
const SET_QUANTITY_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false
};

// add_pantry_item (TASK-099) creates one new lot with a fresh id on every applied call, so it is not
// idempotent across different requestIds; it never removes or overwrites anything.
const ADD_PANTRY_ITEM_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false
};

// convert_stock (TASK-100) uses up stock and can remove a lot (tombstone at zero), so destructiveHint
// is true; it is a delta, so replaying it with a fresh revision would convert again.
const CONVERT_STOCK_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false
};

// update_pantry_item (TASK-099) overwrites storage and dates (destructive); the same arguments give
// the same record, so repeating it adds no further effect.
const UPDATE_PANTRY_ITEM_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false
};

// undo_request (TASK-095) can remove a ready-food batch and overwrites values, so destructiveHint is
// true. idempotentHint is true: repeating the same call (same undoRequestId) replays the stored
// result, and any other undo of the same request is refused as already_undone.
const UNDO_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false
};

function toolResult(data) {
  return {
    structuredContent: data,
    content: [{ type: 'text', text: JSON.stringify(data) }]
  };
}

// TASK-093: required on every write tool. Same rule as operations/requests.js validateRequestId(),
// which the adapter repeats before any Firestore access.
function requestIdSchema() {
  return z.string().regex(requests.REQUEST_ID_PATTERN, requests.REQUEST_ID_MESSAGE);
}

// Present (true) only when a retried request returns its stored result instead of writing again.
const REPLAYED_SCHEMA = z.boolean().optional();

function inventoryItemSchema() {
  return z.strictObject({
    ingredientId: z.string(),
    name: z.string().nullable(),
    quantity: z.number().nullable(),
    unit: z.string().nullable(),
    inStock: z.boolean(),
    staple: z.boolean(),
    stockLevel: z.enum(['full', 'ok', 'low', 'empty']).nullable(),
    storage: z.string().nullable(),
    updatedAt: z.string().nullable()
  });
}

// Business-field values are deliberately left as z.unknown() rather than typed so malformed
// values fail with recordCookedFood()'s own validation error shape (matching the REST route).
// Servings is the exception: this public schema advertises whole portions, while the operation
// repeats integer validation for non-MCP callers. The object shape itself (exactly these keys,
// no more) is still enforced by strictObject — no UID, path, collection, or document field can
// ever reach the domain function.
function recordReadyFoodInputSchema() {
  return z.strictObject({
    name: z.unknown().optional(),
    servings: z.number().int().min(1).max(99).optional(),
    storage: z.unknown().optional(),
    cookedDate: z.unknown().optional(),
    recipeId: z.unknown().optional(),
    source: z.enum(readyFood.READY_FOOD_SOURCES).optional(),
    // TASK-100: pantry lots used for the dish, used up in the same write (optional; without it the
    // tool is unchanged).
    consume: consumeLinesSchema().optional(),
    requestId: requestIdSchema(),
    expectedRevision: z.unknown().optional()
  });
}

// TASK-100: one pantry lot used by convert_stock or record_ready_food, as consume_stock takes it.
function consumeLinesSchema() {
  return z.array(z.strictObject({
    ingredientId: z.string().min(1).refine((value) => value.trim().length > 0),
    quantity: z.number().finite().positive(),
    expectedUnit: z.string().min(1).refine((value) => value.trim().length > 0)
  })).min(1).max(convert.MAX_CONSUME_LINES);
}

// TASK-100: the new lot convert_stock makes (the add_pantry_item fields that apply; prepared: true).
function convertStockInputSchema() {
  return z.strictObject({
    consume: consumeLinesSchema(),
    produce: z.strictObject({
      name: z.string().min(1).max(pantryItems.MAX_NAME_LENGTH).refine((value) => value.trim().length > 0),
      quantity: z.number().finite().positive().optional(),
      unit: z.string().min(1).max(pantryItems.MAX_UNIT_LENGTH).refine((value) => value.trim().length > 0).optional(),
      storage: z.enum(pantryItems.PREPARED_STORAGE),
      staple: z.boolean().optional(),
      level: z.enum(pantryItems.STOCK_LEVELS).optional(),
      foodType: z.enum(pantryItems.FOOD_TYPES),
      prepared: z.literal(true)
    }),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

// TASK-100: each consumed line stated back, before -> after.
function consumedLineSchema() {
  return z.strictObject({
    ingredientId: z.string(),
    name: z.string().nullable(),
    unit: z.string().nullable(),
    used: z.number(),
    usedUnit: z.string(),
    quantityBefore: z.number().nullable(),
    quantityAfter: z.number().nullable(),
    stockLevelBefore: z.string().nullable(),
    stockLevelAfter: z.string().nullable(),
    removed: z.boolean()
  });
}

// Typed and required, so the public tool schema truthfully advertises the contract. servings is
// deliberately z.number() and NOT .int(): consumePortions() floors the value first (2.9 consumes
// 2, 99.9 consumes 99) and then rejects a floored value outside 1..99 with its own validation
// error, so the domain stays authoritative for consumption semantics. strictObject guarantees no uid/path/collection/
// operation key can reach the domain function.
function consumeReadyFoodInputSchema() {
  return z.strictObject({
    cookedMealId: z.string().min(1),
    servings: z.number(),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

function inventoryStockInputSchema() {
  return z.strictObject({
    ingredientId: z.string().min(1),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

// quantity is typed > 0 so the public schema advertises the contract; the message steers a zero
// ("none left") to mark_out_of_stock. expectedUnit is a precondition asserted against the stored
// unit, never a replacement. `unit` (TASK-098) is accepted ONLY for an item recorded without an
// amount (tracking "presence"); the operation refuses it on every other item.
function setInventoryQuantityInputSchema() {
  return z.strictObject({
    ingredientId: z.string().min(1),
    quantity: z.number().positive('quantity must be a number > 0. For none left, use mark_out_of_stock.'),
    expectedUnit: z.string().min(1),
    unit: z.enum(INVENTORY_UNITS).optional(),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

// TASK-098: makeStaple is true or absent (false is not a value, so it cannot be sent by habit).
function setStockLevelInputSchema() {
  return z.strictObject({
    ingredientId: z.string().min(1),
    level: z.enum(inventory.STOCK_LEVELS),
    makeStaple: z.literal(true).optional(),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

function consumeStockInputSchema() {
  return z.strictObject({
    ingredientId: z.string().min(1).refine((value) => value.trim().length > 0),
    quantity: z.number().finite().positive(),
    expectedUnit: z.string().min(1).refine((value) => value.trim().length > 0),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

function addStockInputSchema() {
  return z.strictObject({
    ingredientId: z.string().min(1).refine((value) => value.trim().length > 0),
    quantity: z.number().finite().positive(),
    expectedUnit: z.string().min(1).refine((value) => value.trim().length > 0),
    // TASK-094: the day the NEW stock was bought (household calendar). Required by the Worker for a
    // fridge safety lot; a business argument, so it is part of the request's argsHash.
    boughtDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

// TASK-099: add_pantry_item / update_pantry_item. Shapes are typed for the public schema; the
// operation repeats every rule (operations/pantryItems.js) before and after the read.
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

// D-094 (TASK-103): the whole fridge days a lot used before it was frozen, from the user (with a thaw,
// answering a freeze's needs_storage_history over stale history, or a bought-date correction's).
function fridgeDaysBeforeFreezeSchema() {
  return z.number().int().min(0).max(pantryItems.MAX_FRIDGE_DAYS_BEFORE_FREEZE).optional();
}

function addPantryItemInputSchema() {
  return z.strictObject({
    name: z.string().min(1).max(pantryItems.MAX_NAME_LENGTH).refine((value) => value.trim().length > 0),
    quantity: z.number().finite().positive().optional(),
    unit: z.string().min(1).max(pantryItems.MAX_UNIT_LENGTH).refine((value) => value.trim().length > 0).optional(),
    storage: z.enum(pantryItems.PANTRY_STORAGE).optional(),
    boughtDate: z.string().regex(CALENDAR_DAY).optional(),
    printedDate: z.string().regex(CALENDAR_DAY).optional(),
    printedDateKind: z.enum(pantryItems.PRINTED_DATE_KINDS).optional(),
    staple: z.boolean().optional(),
    level: z.enum(pantryItems.STOCK_LEVELS).optional(),
    prepared: z.boolean().optional(),
    confirmNewLot: z.boolean().optional(),
    foodType: z.enum(pantryItems.FOOD_TYPES).optional(),
    fridgeDaysBeforeFreeze: fridgeDaysBeforeFreezeSchema(),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

function updatePantryItemInputSchema() {
  return z.strictObject({
    ingredientId: z.string().min(1).refine((value) => value.trim().length > 0),
    storage: z.enum(pantryItems.PANTRY_STORAGE).optional(),
    boughtDate: z.string().regex(CALENDAR_DAY).optional(),
    printedDate: z.string().regex(CALENDAR_DAY).nullable().optional(),
    printedDateKind: z.enum(pantryItems.PRINTED_DATE_KINDS).optional(),
    thawedToday: z.literal(true).optional(),
    thawedOn: z.string().regex(CALENDAR_DAY).optional(),
    thawMethod: z.enum(pantryItems.THAW_METHODS).optional(),
    fridgeDaysBeforeFreeze: fridgeDaysBeforeFreezeSchema(),
    foodType: z.enum(pantryItems.FOOD_TYPES).optional(),
    requestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

// Reuse the strict public shapes, stripping only the outer request envelope.
function applyChangesInputSchema() {
  const schemas = {
    add_pantry_item: addPantryItemInputSchema(), add_stock: addStockInputSchema(),
    consume_stock: consumeStockInputSchema(), set_inventory_quantity: setInventoryQuantityInputSchema(),
    set_stock_level: setStockLevelInputSchema(), mark_in_stock: inventoryStockInputSchema(),
    mark_out_of_stock: inventoryStockInputSchema(), update_pantry_item: updatePantryItemInputSchema(),
    convert_stock: convertStockInputSchema()
  };
  const operations = Object.entries(schemas).map(([tool, schema]) => z.strictObject({
    tool: z.literal(tool), args: schema.omit({ requestId: true, expectedRevision: true })
  }));
  return z.strictObject({
    requestId: requestIdSchema(), expectedRevision: z.number().int().nonnegative(),
    operations: z.array(z.discriminatedUnion('tool', operations)).min(1).max(10),
    dryRun: z.boolean().optional(), confirmToken: z.string().regex(/^[a-f0-9]{64}$/).optional()
  });
}

// TASK-095: requestId names the request to undo; undoRequestId is this undo's own id.
function undoRequestInputSchema() {
  return z.strictObject({
    requestId: requestIdSchema(),
    undoRequestId: requestIdSchema(),
    expectedRevision: z.number().int().nonnegative()
  });
}

function undoRecordRefSchema() {
  return z.strictObject({
    collection: z.enum(['pantry', 'cookedMeals']),
    id: z.string()
  });
}

function readyFoodItemSchema() {
  return z.strictObject({
    cookedMealId: z.string(),
    recipeId: z.string().nullable(),
    name: z.string().nullable(),
    servingsRemaining: z.number().int().nullable(),
    trackedPortions: z.boolean(),
    storage: z.enum(['fridge', 'freezer']),
    cookedDate: z.string().nullable(),
    source: z.enum(readyFood.READY_FOOD_SOURCES).nullable(),
    updatedAt: z.string().nullable()
  });
}

// TASK-092 (D-091): the safety verdict on every get_inventory / get_ready_food item.
function safetySchema() {
  return z.strictObject({
    status: z.enum(['ok', 'use-soon', 'check', 'expired', 'unknown']),
    reason: z.string(),
    label: z.string(),
    daysLeft: z.number().int().nullable(),
    usable: z.boolean()
  });
}

// get_inventory's item: the write-result item plus stored dates/category and the safety verdict.
// Write tools keep inventoryItemSchema() / readyFoodItemSchema() unchanged.
function inventoryReadItemSchema() {
  return inventoryItemSchema().extend({
    // TASK-097: how the lot is tracked; null only for an invalid-record lot (never guessed).
    tracking: z.enum(['level', 'quantity', 'presence']).nullable(),
    category: z.string().nullable(),
    purchaseDate: z.string().nullable(),
    expiryDate: z.string().nullable(),
    dateMode: z.string().nullable(),
    printedDateKind: z.string().nullable(),
    safety: safetySchema()
  });
}

// TASK-099: the pantry-item tools state back the get_inventory item plus the stored shelf life.
// D-094 (TASK-103): plus the lot's storage history (null when it has none).
function pantryItemReadBackSchema() {
  return inventoryReadItemSchema().extend({
    shelfLifeDays: z.number().nullable(),
    foodType: z.enum(pantryItems.FOOD_TYPES).nullable(),
    storageHistory: z.strictObject({
      fridgeDaysUsed: z.number().int().nonnegative().nullable(),
      fridgeSince: z.string().nullable(),
      frozenOn: z.string().nullable(),
      thawMethod: z.enum(pantryItems.THAW_METHODS).nullable()
    }).nullable()
  });
}

function readyFoodReadItemSchema() {
  return readyFoodItemSchema().extend({ safety: safetySchema() });
}

// Shared by both read tools so chat gets one rule.
const SAFETY_RULES_TEXT = 'Every item carries safety {status, reason, label, daysLeft, usable}, ' +
  'computed with the app\'s own food-safety rules for the household\'s calendar day. NEVER suggest, ' +
  'plan with, or describe as available any item with usable:false. status "unknown" means safety ' +
  'information is missing or unreadable (for example no storage location, a ready-food batch with ' +
  'no valid cooked date, or a record the app must fix): it is NOT usable; ' +
  'tell the user to check it in the app. status "check" means the user must look at it before ' +
  'using it; say so whenever you mention it. status "expired" is never usable. Give the label as ' +
  'the reason; daysLeft is whole days left on the household calendar. A pantry item labelled "No ' +
  'date recorded" has no freshness information; say so when you suggest it. safety.usable is the ' +
  'only availability signal: inStock, staple and servingsRemaining are bookkeeping fields and never ' +
  'override it.';

// TASK-097: staple classification is the app's own rule (shared/foodSafety.js isStaple).
const TRACKING_TEXT = 'Every pantry item carries tracking, decided by the app\'s own staple rule: "level" = a ' +
  'staple tracked by stockLevel (full/ok/low/empty), changed with set_stock_level (or mark_in_stock / mark_out_of_stock) (add_stock ' +
  'and consume_stock also accept a staple that has a recorded quantity, within their unit rules; consume_stock ' +
  'only when the whole recorded amount is used); "quantity" = a non-staple with a recorded quantity and unit, ' +
  'changed with set_inventory_quantity, consume_stock and add_stock within their unit rules (a negative stored ' +
  'quantity can only be corrected with set_inventory_quantity); "presence" = a non-staple recorded without an amount: ' +
  'the quantity tools refuse it, so never invent an amount; ask the user how much they have. tracking never says ' +
  'whether an item is available: for that use inStock and safety.usable (a presence item can be out of stock or ' +
  'unsafe). Only on the user\'s explicit words, one item per call, a presence item becomes a staple (set_stock_level ' +
  'with makeStaple: true, "salt is a staple") or a counted item (set_inventory_quantity with unit, "we have 200 g ' +
  'of paprika"); never convert one on your own initiative. tracking null means the record could not be read (safety reason invalid-record): do not change it ' +
  'from chat.';

// TASK-093: appended to every write tool's description.
const REQUEST_ID_TEXT = ' requestId is required: generate a new unique id (8-128 characters of A-Z, a-z, 0-9, _ or -) ' +
  'once for each change the user asks for, and send the SAME requestId when you retry that same change ' +
  '(for example after a timeout or a dropped connection). A retried requestId never applies twice: it ' +
  'returns the original result with replayed:true and changes nothing. Never reuse a requestId for a ' +
  'different change; that is refused as request_id_reused.';

// Tool schemas and descriptive metadata are static. Construct them once at isolate startup;
// each request still creates its own server, callbacks and authorization context.
const TOOL_DEFINITIONS = Object.freeze({
  get_recipes: {
    title: 'Get recipes',
    description: 'Search recipe names, ingredients and tags; filter exact equipment, effort or tag. Detail preserves saved culinary instructions, servings, source and adaptations. activeTime is declared, appActiveMinutesEstimate is a separate fallback. Default10/max20 whole rows, stable-ID pages; id detail excludes search/filters/cursor. Oversized results refuse explicitly. Returns saved facts only; ChatGPT reasons. ',
    inputSchema: knowledgeInput,
    outputSchema: z.object({ ok: z.boolean(), revision: z.number(), items: z.array(z.unknown()), complete: z.boolean(), nextCursor: z.string().nullable(), updateTime: z.string().nullable() }),
    annotations: READ_ANNOTATIONS,
    _meta: { securitySchemes: READ_SECURITY_SCHEMES }
  },
  get_flavors: {
    title: 'Get flavors',
    description: 'Search flavor knowledge or fetch id detail. stockOnly reads prepared batches by their own ids, including orphan batches. Library preparationStyle is not actual stock; missing expiry makes no safety claim. Equipment/effort filters are unsupported. Default10/max20 whole rows, stable-ID pages; id detail excludes search/filters/cursor. Oversized results refuse explicitly. Returns saved facts only; ChatGPT reasons. ',
    inputSchema: knowledgeInput,
    outputSchema: z.object({ ok: z.boolean(), revision: z.number(), items: z.array(z.unknown()), complete: z.boolean(), nextCursor: z.string().nullable(), updateTime: z.string().nullable() }),
    annotations: READ_ANNOTATIONS,
    _meta: { securitySchemes: READ_SECURITY_SCHEMES }
  },
  get_shopping_list: {
    title: 'Get shopping list',
    description: 'Read stored shopping rows with existing presentation flags and coherent pantry evidence. Stock evidence arrays contain at most5examples with exact counts and explicit completeness flags; get_inventory supplies full pantry records. Availability, selection, purchased, suggestions and restock facts overlap; coverage is presence, not quantity sufficiency. Roles can be uncertain. No list generation. Equipment/effort/stockOnly filters are unsupported. Default10/max20 whole rows, stable-ID pages; id detail excludes search/filters/cursor. Oversized individual records refuse explicitly. Returns saved facts only; ChatGPT reasons. ',
    inputSchema: knowledgeInput,
    outputSchema: z.object({ ok: z.boolean(), revision: z.number(), items: z.array(z.unknown()), complete: z.boolean(), nextCursor: z.string().nullable(), updateTime: z.string().nullable() }),
    annotations: READ_ANNOTATIONS,
    _meta: { securitySchemes: READ_SECURITY_SCHEMES }
  },
  get_inventory: {
    title: 'Get inventory',
    description: 'Read the owner\'s current canonical pantry inventory. ' + TRACKING_TEXT + ' ' + SAFETY_RULES_TEXT,
    inputSchema: z.strictObject({}),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      items: z.array(inventoryReadItemSchema())
    }),
    _meta: { securitySchemes: READ_SECURITY_SCHEMES },
    annotations: READ_ANNOTATIONS
  },
  get_ready_food: {
    title: 'Get ready food',
    description: 'Read the owner\'s current canonical ready-to-eat food. ' + SAFETY_RULES_TEXT,
    inputSchema: z.strictObject({}),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      items: z.array(readyFoodReadItemSchema())
    }),
    _meta: { securitySchemes: READ_SECURITY_SCHEMES },
    annotations: READ_ANNOTATIONS
  },
  record_ready_food: {
    title: 'Record ready food',
    // Audit C3 (TASK-092): without a source the app still caps a fridge batch at its cooked
    // fridge limit (null fridgeLife included), so "freshness unknown" was no longer true.
    description: 'Create exactly one new ready-to-eat (cooked) food record. Append-only: ' +
      'never edits, removes, or finishes any existing record. Optional source is leftovers or ' +
      'takeout; with a source the record stores the shared ready-food shelf lives (' +
      readyFood.READY_FOOD_DEFAULT_FRIDGE_LIFE + ' fridge days, ' + readyFood.READY_FOOD_DEFAULT_FREEZER_LIFE +
      ' freezer days). Without a source no shelf life is stored, but freshness is NOT unknown: the ' +
      'app still applies its ' + COOKED_FRIDGE_LIMIT + '-day fridge safety limit from cookedDate, so a ' +
      'fridge record shows Expired after ' + COOKED_FRIDGE_LIMIT + ' days and the app can offer it for ' +
      'removal; a freezer record without a source has no quality date. cookedDate is the day it was ' +
      'cooked on the household calendar. Optional consume (TASK-100): the pantry lots the user NAMED as used for this ' +
      'dish, 1-' + convert.MAX_CONSUME_LINES + ' lines { ingredientId (from get_inventory only; never guess), quantity, expectedUnit }, ' +
      'each following consume_stock\'s rules (units, staples, presence_only, insufficient_stock; a lot used up is removed); ' +
      'they are used up in the same write, all or nothing, and the result states each line before -> after. Never deduct ' +
      'ingredients the user did not name. A lot that is expired or not usable now is refused (expired_input, input_not_usable). ' +
      'Cooked food already in the pantry is moved to ready food this way: consume that lot, with a cookedDate on or before the ' +
      'lot\'s bought date (later_cooked_date otherwise; ask the user what day it was cooked). undo_request reverses the ' +
      'whole change.' + REQUEST_ID_TEXT,
    inputSchema: recordReadyFoodInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: readyFoodItemSchema(),
      // Present only when consume was sent.
      consumed: z.array(consumedLineSchema()).optional()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: WRITE_ANNOTATIONS
  },
  consume_ready_food: {
    title: 'Consume ready food',
    description: 'Consume N servings from one existing ready-to-eat record, identified by ' +
      'cookedMealId (from get_ready_food). Consuming the final serving permanently removes the ' +
      'record. NOT safe to replay: calling again with a freshly read revision consumes again. ' +
      'Requires expectedRevision; on revision_conflict, re-read before deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: consumeReadyFoodInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: readyFoodItemSchema().nullable(),
      removed: z.boolean()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: CONSUME_ANNOTATIONS
  },
  mark_out_of_stock: {
    title: 'Mark inventory item out of stock',
    description: 'Mark one existing pantry item out of stock using ingredientId from ' +
      'get_inventory. Never guess or fuzzy-match an id; if multiple rows match the user\'s ' +
      'words, ask which row. Staples remain as empty; non-staples are permanently removed ' +
      'from ChatGPT (staple or not is the app\'s own rule: tracking "level" in get_inventory). On ' +
      'invalid_record, ask the user to check the item in the app. Requires ' +
      'expectedRevision; on revision_conflict, re-read before deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: inventoryStockInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: inventoryItemSchema().nullable(),
      unchanged: z.boolean(),
      removed: z.boolean()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: MARK_OUT_OF_STOCK_ANNOTATIONS
  },
  mark_in_stock: {
    title: 'Mark staple inventory item in stock',
    description: 'Mark one existing staple pantry item in stock using ingredientId from ' +
      'get_inventory. Never guess or fuzzy-match an id; if multiple rows match the user\'s ' +
      'words, ask which row. This does not create an item or restore a removed non-staple. ' +
      'Requires expectedRevision; on revision_conflict, re-read before deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: inventoryStockInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: inventoryItemSchema(),
      unchanged: z.boolean()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: MARK_IN_STOCK_ANNOTATIONS
  },
  set_stock_level: {
    title: 'Set staple stock level',
    description: 'Set the stock level of one existing staple pantry item (tracking "level" in get_inventory) to ' +
      'full, ok, low or empty ("we are low on rice", "salt is full"). empty keeps the item listed as out of ' +
      'stock (staples are never removed); low and empty are what the app puts on the Shop list. The same level ' +
      'again changes nothing (unchanged:true). Tell the user the item, its previousLevel and the new level from ' +
      'the result. mark_in_stock (full) and mark_out_of_stock (empty) still work. makeStaple: true turns an item ' +
      'with tracking "presence" (recorded without an amount) into a staple at this level, ONLY when the user says ' +
      'so ("salt is a staple, we have plenty" -> level full, makeStaple true); never on your own initiative, and ' +
      'one item per call. Without makeStaple a presence item is refused as presence_only: ask the user whether it ' +
      'is a staple or how much they have (for an amount, use set_inventory_quantity with unit). An item with ' +
      'tracking "quantity" keeps its count and is refused as quantity_tracked, with or without makeStaple. A ' +
      'conversion that would change or remove its food-safety check is refused as unsafe_conversion: keep ' +
      'the item as it is and ask the user to check it in the app. Take ' +
      'ingredientId ONLY from get_inventory; never guess or fuzzy-match, and ask which row if several match. On ' +
      'invalid_record, ask the user to check the item in the app. undo_request can put back a change. Requires ' +
      'expectedRevision; on revision_conflict, re-read before deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: setStockLevelInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: inventoryItemSchema(),
      // null = the item had no level (it was not a staple, or a staple with none recorded).
      previousLevel: z.enum(inventory.STOCK_LEVELS).nullable(),
      level: z.enum(inventory.STOCK_LEVELS),
      // true = makeStaple turned a presence item into a staple in this request.
      converted: z.boolean(),
      unchanged: z.boolean()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: SET_STOCK_LEVEL_ANNOTATIONS
  },
  set_inventory_quantity: {
    title: 'Set inventory quantity',
    description: 'Set the ABSOLUTE quantity of one existing non-staple pantry item ("I have 7 eggs", ' +
      '"chicken is 650g"). Not for adding, buying, using or consuming: "I bought/used/added N" is ' +
      'NOT supported. Required flow: 1) read get_inventory; 2) identify the stable row; 3) pass the ' +
      'stored unit of the row as expectedUnit (a precondition only: it is never saved, never relabels the ' +
      'row, and must match the stored unit exactly); 4) express quantity in that SAME stored unit; ' +
      '5) call this tool. Stored unit g: "I have 650g chicken" -> quantity=650, expectedUnit="g". ' +
      'Stored unit g: "I have 0.65kg chicken" -> do NOT send quantity=0.65 with expectedUnit="g"; ' +
      'resolve or ask first. The tool never converts units; g vs kg, ml vs L, pieces vs cans are ' +
      'rejected as unit_mismatch. For none left or out of milk, use mark_out_of_stock. Only items with ' +
      'tracking "quantity" in get_inventory: staples (tracking "level") are refused (use ' +
      'set_stock_level, mark_in_stock or mark_out_of_stock). An item with tracking "presence" (no amount recorded) is ' +
      'refused as presence_only unless you also send unit: never invent an amount, ask the user. Only when the user ' +
      'states the amount ("we have 200 g of paprika"), send quantity=200, unit="g" and expectedUnit="g" (unit is one ' +
      'of ' + INVENTORY_UNITS.join(', ') + '; it must equal expectedUnit and, if the item already has a stored unit, that unit); ' +
      'this records the quantity and unit and the item becomes tracking "quantity". unit is refused on any other item ' +
      '(unit_not_allowed, or the staple refusal). Take ingredientId ONLY from ' +
      'get_inventory; never guess or fuzzy-match, and ask which row if several match. On invalid_record, ' +
      'ask the user to check the item in the app. Requires expectedRevision; on revision_conflict, re-read before deciding ' +
      'whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: setInventoryQuantityInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: inventoryItemSchema()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: SET_QUANTITY_ANNOTATIONS
  },
  consume_stock: {
    title: 'Consume pantry stock',
    description: 'Consume a quantity from one existing pantry row using ingredientId ONLY from ' +
      'get_inventory; never guess or fuzzy-match, and ask which row if several match. Submit the ' +
      'amount the user used and its stated unit as expectedUnit; only exact same-unit arithmetic ' +
      'and g/kg or ml/L metric scaling are supported. Do not infer cups, density, pieces-to-mass, ' +
      'or can/package conversions. Partial consumption is for items with tracking "quantity" in ' +
      'get_inventory; a staple can only be marked empty when its exact current amount is consumed, and ' +
      'an item with tracking "presence" (no amount recorded) is refused as presence_only: never invent ' +
      'an amount, ask the user. If the user says “all”, ' +
      'first read the current quantity, unit, and revision, then submit that exact amount against ' +
      'that revision. On insufficient_stock, unit mismatch, presence_only, or invalid_record, stop and clarify. This is ' +
      'a delta and is NOT safe to replay with a fresh revision; on revision_conflict, re-read before ' +
      'deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: consumeStockInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: inventoryItemSchema().nullable(),
      removed: z.boolean()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: CONSUME_STOCK_ANNOTATIONS
  },
  add_stock: {
    title: 'Add pantry stock',
    description: 'Add an exact purchased quantity to one existing pantry row using ingredientId ' +
      'ONLY from get_inventory; never guess or fuzzy-match, and ask which row if several match. ' +
      'State the exact amount and unit the user bought. The Worker adds this delta to the live ' +
      'stored quantity; do not calculate or submit an absolute total. Only exact same-unit arithmetic ' +
      'and g/kg or ml/L metric scaling are supported. Do not infer cups, density, pieces-to-mass, ' +
      'or can/package conversions. New stock only joins a lot the shared safety verdict allows: a lot ' +
      'that is expired, unknown, check, or has a printed date is refused, and the user must record the ' +
      'new purchase with add_pantry_item. For a fridge safety lot (raw meat, poultry, seafood, ground ' +
      'or variety meat, sausage, cooked food) send boughtDate (YYYY-MM-DD, the day the NEW stock was ' +
      'bought); it merges only when it equals the bought date of the lot, otherwise it must be recorded ' +
      'with add_pantry_item. On needs_bought_date, ask the user when they bought it; use today only ' +
      'if they said "today" or "just bought", never guess. A future boughtDate is rejected. Other lots ' +
      'keep their stored dates; stock bought BEFORE the bought date of the lot is refused. Tell the user the ' +
      'bought date and storage of the lot from the result; when lot.storageSource is "inferred", say ' +
      'the storage was not recorded and was guessed from the ingredient. ' +
      'Stock-level-only staples and removed/tombstoned items must be handled in the app; use ' +
      'mark_in_stock for a stock-level-only staple. An item with tracking "presence" in get_inventory (no ' +
      'amount recorded) is refused as presence_only: never invent an amount, ask the user. This delta is NOT safe to replay with a fresh ' +
      'revision; on revision_conflict, re-read before deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: addStockInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: inventoryItemSchema(),
      // TASK-094: stated back to the user ("bought 2026-11-27, stored in fridge").
      lot: z.strictObject({
        boughtDate: z.string().nullable(),
        storage: z.string().nullable(),
        // 'recorded' = stored on the lot; 'inferred' = no storage recorded, guessed from the
        // ingredient (say so to the user); null = unknown.
        storageSource: z.enum(['recorded', 'inferred']).nullable()
      })
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: ADD_STOCK_ANNOTATIONS
  },
  add_pantry_item: {
    title: 'Add a pantry item',
    description: 'Register ONE new pantry lot the user explicitly asked to record: a grocery purchase, or (prepared: true) a ' +
      'prepared ingredient such as frozen minced garlic or chopped onions. It creates a new record the same way the app\'s ' +
      'own Add does and never changes an existing lot (to add to an existing lot use add_stock). name is used exactly as ' +
      'given; the app\'s ingredient list (exact name) supplies shelf life, default unit and the staple flag, and the ' +
      'category (exact name or alias). ' +
      'foodType (raw-meat, raw-poultry, raw-seafood, cured-meat, cooked, produce, dairy, eggs, bread-grain, pantry, ' +
      'condiment) says what kind of food it is. It is REQUIRED when the ingredient list does not know the name (by name or ' +
      'alias): on needs_food_type ask the user what kind of food it is, listing the choices. Send foodType only when the ' +
      'user\'s own words make the type plain ("raw chicken thighs" -> raw-poultry, "leftover adobo" -> cooked); otherwise ask; ' +
      'never guess, and there is no "other". foodType "cooked" is refused here (use_ready_food): cooked ready-to-eat food ' +
      '(cooked dishes, cooked rice, leftovers) is recorded with record_ready_food. A cooked lot already in the pantry is moved ' +
      'with record_ready_food + consume. For a name the bridge does not recognise, the declared foodType governs, so ask the ' +
      'user when unsure. ' +
      'In the fridge, a canned or shelf name the ingredient list knows whose words read as meat or fish ("Tuna flakes", ' +
      '"Corned beef", "Beef cubes") also needs foodType (an opened can is "cooked"). On unreadable_name (the name mixes ' +
      'Latin letters with Cyrillic or Greek look-alikes) ask the user to retype the name. ' +
      'raw-meat, raw-poultry, raw-seafood and cured-meat follow the raw meat rules below and their fridge limit ' +
      '(2 days poultry and seafood, 3 meat and cured meat); the name can only make it stricter. ' +
      'food_type_conflict means the type does not match the name (for example "pantry" for a name that reads as raw meat, ' +
      'or "cooked" for Chicken Breast): ask the user what it is, or ask them to record it in the app. ' +
      'Storage history (D-094): raw meat, poultry, fish and other foods with a fridge safety limit recorded in the freezer ' +
      'start their freezer time today; if bought on an earlier day, send fridgeDaysBeforeFreeze (whole days it was in the ' +
      'fridge before it was frozen, 0 = frozen the day it was bought; a day partly in the fridge counts as a whole day, so ' +
      'from 0 to the days since it was bought + 1): on needs_storage_history ask the user, never guess. ' +
      'Those fridge days still count after it thaws. ' +
      'boughtDate defaults to today on the household calendar; a future boughtDate is refused. storage: send it when the ' +
      'user said it; otherwise it is inferred from the ingredient list and the result says storageSource "inferred": tell ' +
      'the user ("stored in the fridge - say if not"). For raw meat, poultry, fish, other foods with a fridge safety limit ' +
      'and foods the bridge cannot classify, storage and bought date are never guessed: on needs_storage or ' +
      'needs_bought_date ask the user (use today only if they said "today" or "just bought"); they are never kept on the ' +
      'counter (unsafe_storage). A fridge lot already past its fridge safety limit is refused (past_safety_limit), and so ' +
      'is a printed date that ends after that limit (unsafe_printed_date). A meat or fish word directly after canned or ' +
      'tinned ("Canned corned beef", "Tuna (canned)"), or a fish word after jarred, is not treated as raw meat, unless the ' +
      'name also says raw, uncooked or fresh. On unrecognized_food, unsafe_storage or unsafe_printed_date, ask for the ingredient\'s name as the app lists it, or ask the user to check ' +
      'the item in the app. A prepared ingredient needs storage (fridge or freezer); in the freezer with no printed date ' +
      'it gets the ready-food freezer life, in the fridge the ready-food fridge life, never longer than the raw ' +
      'ingredient\'s; this tool ' +
      'does NOT deduct the raw ingredients used (convert_stock does, when the user names them). printedDate is the date printed on the pack (printedDateKind "use-by", ' +
      'the default, or "best-before"). staple: true makes it a staple tracked by level (default "full"). If the same ' +
      'item with the same bought date, storage and printed date is already recorded, the result is ambiguous with its ' +
      'ingredientId: ask the user, then use add_stock on that lot (offered only when neither lot has a printed date) or ' +
      'call again with confirmNewLot: true and a new requestId. A different printed date is a new lot. Never ' +
      'register items the user did not mention. State back the stored name, amount, storage, bought date, printed date ' +
      'and safety label from the result. Requires expectedRevision; on revision_conflict, re-read before deciding ' +
      'whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: addPantryItemInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: pantryItemReadBackSchema(),
      storageSource: z.enum(['given', 'inferred']),
      prepared: z.boolean()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: ADD_PANTRY_ITEM_ANNOTATIONS
  },
  update_pantry_item: {
    title: 'Correct a pantry item\'s storage or dates',
    description: 'Correct the storage location, dates and/or foodType of ONE existing pantry lot, using ingredientId ONLY from ' +
      'get_inventory (never guess or fuzzy-match; ask which row if several match). storage is fridge, freezer or ' +
      'counter; boughtDate is the bought day (not in the future); printedDate is the date printed on the pack (null ' +
      'clears it; a new printed date counts as use-by unless printedDateKind "best-before" is sent). ' +
      'Freezing and thawing keep the lot\'s history (D-094): the bought date NEVER changes, fridge days used before freezing ' +
      'still count after a thaw, and the thaw method sets how long it keeps. Freezing raw meat, poultry or fish (fridge -> ' +
      'freezer) records the fridge days it used; an expired lot is refused (expired_cannot_freeze), and so is raw food last ' +
      'thawed in cold water or the microwave (cook_before_refreezing: it must be cooked first). Thawing (freezer -> fridge) ' +
      'raw meat, poultry or fish needs thawMethod ("fridge", "cold-water" or "microwave"; on needs_thaw_method ask the user ' +
      'how it was thawed) and the thaw day (on needs_thaw_date: thawedToday: true if it moved today, else thawedOn, the day ' +
      'it moved; never in the future or before it was frozen). Thawed in the fridge it keeps its remaining fridge days; in ' +
      'cold water or the microwave it is usable on the thaw day only; raw food last thawed that way and refrozen in the app ' +
      'is not thawed again (refrozen_after_quick_thaw). A lot frozen in the app (no recorded freezing) also ' +
      'needs fridgeDaysBeforeFreeze, the whole days it was in the fridge before it was frozen (0 = frozen the day it was ' +
      'bought); a lot thawed from chat and refrozen in the app needs the fridge days after that thaw instead (the message ' +
      'says which): on needs_storage_history ask the user exactly that, never guess. A user count never lowers recorded ' +
      'days. A freeze (fridge -> freezer) of a lot the app has changed since chat recorded its history may be refused ' +
      'needs_storage_history too: ask the user how many days it was in the fridge since the thaw or freeze the message ' +
      'names, counting today, and send the freeze again with fridgeDaysBeforeFreeze. A bought date corrected to an earlier ' +
      'day on a lot with storage history adds days that history never counted: it is refused needs_storage_history; ask the ' +
      'user how many days it was in the fridge between the two dates the message names (0 if it was frozen all that time) ' +
      'and send the same boughtDate correction again with fridgeDaysBeforeFreeze (no storage; with a move it is ' +
      'bought_date_with_move). If the app moved the bought date earlier, a freeze or thaw is refused the same way first: ' +
      'send that correction with the current boughtDate the message names, then the move. Never send boughtDate with a thaw ' +
      '(bought_date_not_thaw). Freezing and thawing on the same day is allowed. A frozen prepared ingredient (any lot whose ' +
      'freezer shelf life is longer than its fridge life) also needs the thaw day, and its shelf life becomes the fridge ' +
      'life counted from its bought date (a long-frozen one reads past its estimate: tell the user to check it). Tell the user the days left and the reason from the result\'s safety label. ' +
      'Food safety refusals (raw meat, poultry, fish or a food the bridge cannot classify): ' +
      'unsafe_storage (never the counter), expired_cannot_freeze or unknown_bought_date (a lot past its fridge limit, or with ' +
      'no known bought date, is not moved to the freezer: freezing does not make it safe again), later_bought_date (its ' +
      'bought date may only move earlier), past_safety_limit (a lot past its fridge limit is not recorded in the fridge), ' +
      'unrecognized_food (a meat or fish name with no shared fridge limit never moves into the fridge), ' +
      'frozen_printed_date (a lot with a printed date is not moved from the freezer to the fridge from chat, even with ' +
      'the thaw day: its printed date no longer applies; nor is that printed date cleared while it is frozen), not_usable (a lot that is not usable now, for example ' +
      'with no recorded storage, is not moved to the freezer), unsafe_printed_date (a passed printed date is never cleared, moved ' +
      'later or made a best-before, nor moved past the fridge limit), unsafe_edit (no edit makes a lot that is not ' +
      'usable, or has a warning, read as usable or clean; a lot whose only warning is an unrecorded storage may be ' +
      'given its storage alone, with no date fields, when it reads with no warning there). On any of these, tell the user and ' +
      'ask them to check the item in the app; never retry with a different date to get past it. foodType (same choices ' +
      'as add_pantry_item, only from the user\'s words) can be set or changed only to a type that is the same or stricter ' +
      '(food_type_conflict otherwise: a lot is never made to read as having more fridge time). A lot with no recorded ' +
      'storage whose name the ingredient list does not know can only be given its storage once it has a foodType. Name, ' +
      'amount, staple flag and level are not changed here. unchanged: true means nothing needed changing. On ' +
      'invalid_record, ask the user to check the item in the app. Tell the user the new safety label from the result. ' +
      'Requires expectedRevision; on revision_conflict, re-read before deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: updatePantryItemInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      item: pantryItemReadBackSchema(),
      storageSource: z.enum(['given', 'recorded', 'inferred']).nullable(),
      unchanged: z.boolean(),
      thawed: z.boolean()
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: UPDATE_PANTRY_ITEM_ANNOTATIONS
  },
  split_stock: {
    title: 'Split a raw lot into equal portions',
    description: 'Repackage one measured raw lot into 2..32 equal portions. Use ingredientId from get_inventory. Preserves dates, storage, classification and history; creates no preparation or consumption. Unsafe, unmeasured, cooked or frozen raw safety lots are refused. State back every portion and safety. Undo restores the whole original lot or refuses changed_since.' + REQUEST_ID_TEXT,
    inputSchema: z.strictObject({ ingredientId: z.string().min(1), portions: z.number().int().min(2).max(32), requestId: requestIdSchema(), expectedRevision: z.number().int().nonnegative() }),
    outputSchema: z.strictObject({ ok: z.literal(true), revision: z.number().int().nonnegative(), replayed: REPLAYED_SCHEMA, sourceIngredientId: z.string(), items: z.array(pantryItemReadBackSchema()) }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES }, annotations: CONVERT_STOCK_ANNOTATIONS
  },
  set_ready_food_storage: {
    title: 'Move an existing ready-food batch',
    description: 'Move cookedMealId from get_ready_food to fridge or freezer. Preserves initial and remaining portions, original cooked date and consumption history. Creates no consumption or thaw date. Refuses unsafe or unknown food and destinations unsafe under the original cooked date. State back remaining servings, cooked date, storage and safety. Undo also refuses unsafe restoration; same storage is unchanged.' + REQUEST_ID_TEXT,
    inputSchema: z.strictObject({ cookedMealId: z.string().min(1), storage: z.enum(['fridge', 'freezer']), requestId: requestIdSchema(), expectedRevision: z.number().int().nonnegative() }),
    outputSchema: z.strictObject({ ok: z.literal(true), revision: z.number().int().nonnegative(), replayed: REPLAYED_SCHEMA, item: readyFoodItemSchema().extend({ safety: safetySchema() }), unchanged: z.boolean() }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES }, annotations: UPDATE_PANTRY_ITEM_ANNOTATIONS
  },
  convert_stock: {
    title: 'Convert pantry stock into a prepared ingredient',
    description: 'Turn raw pantry stock into ONE new prepared-but-raw pantry lot (marinated chicken, minced garlic, chopped ' +
      'onions) in ONE write, so nothing is counted twice or lost. consume lists the lots the user NAMED as used, 1-' +
      convert.MAX_CONSUME_LINES + ' lines { ingredientId (from get_inventory only; never guess or fuzzy-match), quantity, ' +
      'expectedUnit }, one line per lot; each follows consume_stock\'s rules exactly (units, staples, presence_only, ' +
      'insufficient_stock; a lot used up is removed). produce is the new lot: name, foodType (required; never "cooked"), ' +
      'storage (fridge or freezer, required), prepared: true, and optional quantity, unit, staple, level. Its bought date is ' +
      'today; callers cannot set a printed date, and the earliest input use-by is inherited. All or nothing: any refusal changes nothing and the requestId stays unspent. ' +
      'Food safety (D-094): the new lot is never safer than what it was made from. It keeps the strictest fridge safety ' +
      'limit of its own type and every lot used, and it carries their fridge time: the most fridge days any raw input has ' +
      'used still count (preparing never restarts a clock). A lot with raw meat, poultry or fish in it must be typed ' +
      'raw-poultry, raw-seafood, raw-meat or cured-meat (food_type_conflict otherwise: ask the user). Refusals: ' +
      'expired_input (an expired lot is never used), input_not_usable (not usable now or carries a warning), cooked_input ' +
      '(cooked food goes to ready food: use record_ready_food with consume), thaw_first (raw food in the freezer: record ' +
      'the thaw with update_pantry_item first), needs_storage_history (its history was changed in the app: ask the user to ' +
      'check it in the app), cook_before_refreezing (raw food thawed in cold water or the microwave never goes back in the ' +
      'freezer raw), expired_cannot_freeze, use_ready_food (produce foodType cooked), produce_not_usable, duplicate_line. ' +
      'State back each consumed line (before -> after) and the new lot with its safety label from the result. undo_request ' +
      'reverses the whole conversion or refuses as a whole (changed_since). A delta: NOT safe to replay with a fresh ' +
      'revision; on revision_conflict, re-read before deciding whether to retry.' + REQUEST_ID_TEXT,
    inputSchema: convertStockInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      consumed: z.array(consumedLineSchema()),
      produced: z.strictObject({
        item: pantryItemReadBackSchema(),
        prepared: z.literal(true),
        // The consumed lot whose fridge days the new lot carries (null = none).
        carriedFrom: z.string().nullable()
      })
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: CONVERT_STOCK_ANNOTATIONS
  },
  apply_changes: {
    title: 'Apply routine pantry changes together',
    description: 'Apply 1-10 pantry operations {tool,args} in order as one atomic, undoable request. ' +
      'Each operation follows its individual tool rules. Use only ingredient ids returned by reads; never guess ids, ' +
      'including ids for new lots in this batch. Nested requestId and expectedRevision are forbidden. ' +
      'Any refusal names the failing operation and writes nothing. dryRun:true returns every readback and a ' +
      'confirmToken with zero writes, without spending requestId. Removing two or more distinct pantry records ' +
      'requires a preview first: send its confirmToken with the exact same operations and expectedRevision. ' +
      'A changed revision requires a new read and preview. One removal needs no confirmation. State each readback ' +
      'to the user. undo_request reverses the whole batch or refuses it as a whole.' + REQUEST_ID_TEXT,
    inputSchema: applyChangesInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true), revision: z.number().int().nonnegative(), replayed: REPLAYED_SCHEMA,
      dryRun: z.boolean(), confirmToken: z.string().optional(), removedCount: z.number().int().nonnegative(),
      operations: z.array(z.strictObject({ index: z.number().int().positive(), tool: z.string(), result: z.record(z.string(), z.unknown()) }))
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  },
  undo_request: {
    title: 'Undo an earlier chat change',
    description: 'Undo ONE earlier chat change (within 30 days) when the user asks to undo, reverse or ' +
      'put back something chat did. requestId is the requestId of the change to undo (the one you sent ' +
      'with it); undoRequestId is a NEW unique id for this undo (8-128 characters of A-Z, a-z, 0-9, _ or ' +
      '-), and you send the SAME undoRequestId when you retry this undo after a timeout: a retried ' +
      'undoRequestId never applies twice and returns the original result with replayed:true. Never ' +
      'reuse an undoRequestId for a different undo (request_id_reused). Removed items come back with ' +
      'the same id, changed items return to their earlier values, and ready food that change recorded is ' +
      'removed again; a convert_stock or record_ready_food with consume is undone as a whole (every used lot back, the new ' +
      'lot or batch removed) or not at all. The undo is refused and NOTHING changes when: the change is unknown or older than ' +
      '30 days (request_not_found, undo_expired); it was already undone (already_undone); any affected ' +
      'item changed since (changed_since; so to undo two changes to the same item, only the latest can ' +
      'be undone - the earlier one is then refused) or a removed item\'s id is in use again (id_in_use); it was ' +
      'itself an undo (undo_of_undo); it changed nothing (nothing_to_undo); it recorded food that was ' +
      'eaten (undo_not_supported: eaten-meal history is permanent); putting back an update_pantry_item ' +
      'edit would make the item read safer than it is (unsafe_restore: for example a thawed item now past its ' +
      'fridge limit going back into the freezer, a thaw undone after its thaw day - ask the user where the item is ' +
      'and record a real refreeze with update_pantry_item - or a later bought date); or its record is incomplete ' +
      '(undo_record_incomplete). Tell the user the reason and suggest fixing it in the app. Requires ' +
      'expectedRevision from a fresh read; on revision_conflict, re-read before deciding whether to retry. ' +
      'Undo one change per call.',
    inputSchema: undoRequestInputSchema(),
    outputSchema: z.strictObject({
      ok: z.literal(true),
      revision: z.number().int().nonnegative(),
      replayed: REPLAYED_SCHEMA,
      undoneRequestId: z.string(),
      undoneTool: z.string(),
      restored: z.array(undoRecordRefSchema()),
      removed: z.array(undoRecordRefSchema())
    }),
    _meta: { securitySchemes: WRITE_SECURITY_SCHEMES },
    annotations: UNDO_ANNOTATIONS
  },
});

// Preserve Zod's original validation while sharing the static JSON representation consumed
// by the SDK. No callback, request, token or owner context is retained here.
function precompiledToolSchema(schema, io) {
  const standard = schema['~standard'];
  const target = 'draft-2020-12'; // The pinned SDK's StandardJSONSchema target.
  const json = standard.jsonSchema[io]({ target });
  return { '~standard': {
    ...standard,
    jsonSchema: {
      ...standard.jsonSchema,
      [io]: (options) => options?.target === target ? json : standard.jsonSchema[io](options)
    }
  } };
}

for (const definition of Object.values(TOOL_DEFINITIONS)) {
  definition.inputSchema = precompiledToolSchema(definition.inputSchema, 'input');
  definition.outputSchema = precompiledToolSchema(definition.outputSchema, 'output');
  Object.freeze(definition);
}

export function createReadServer(env = {}, deps = {}, ctx = {}, onDispatch) {
  const server = new McpServer({
    name: 'meal-prep-private-reads',
    version: '1.0.0'
  });

  // SDK-supported legacy batches may contain both discovery and tool calls. Mark the SDK's
  // actual request-handler entry before its async tool validation, independently for discovery.
  // Registration still installs the original SDK handlers and the original fresh tool callbacks.
  const setRequestHandler = server.server.setRequestHandler;
  if (onDispatch) server.server.setRequestHandler = function (method, handler, ...options) {
    const callback = method === 'tools/list' || method === 'tools/call'
      ? (...args) => onDispatch(method === 'tools/list' ? 'discovery' : 'tool', () => handler(...args))
      : handler;
    return setRequestHandler.call(this, method, callback, ...options);
  };
  try {
    server.registerTool(
      'get_inventory',
      TOOL_DEFINITIONS.get_inventory,
      async () => readTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, (doc, today) => ({
        ok: true,
        revision: doc.revision,
        items: inventory.listInventoryWithSafety(doc.pantry, today)
      }), 'get_inventory')
    );

    server.registerTool(
      'get_ready_food',
      TOOL_DEFINITIONS.get_ready_food,
      async () => readTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, (doc, today) => ({
        ok: true,
        revision: doc.revision,
        items: readyFood.listReadyFoodWithSafety(doc.cookedMeals, today)
      }), 'get_ready_food')
    );

    server.registerTool(
      'record_ready_food',
      TOOL_DEFINITIONS.record_ready_food,
      async (args) => recordReadyFoodTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'consume_ready_food',
      TOOL_DEFINITIONS.consume_ready_food,
      async (args) => consumeReadyFoodTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'mark_out_of_stock',
      TOOL_DEFINITIONS.mark_out_of_stock,
      async (args) => markOutOfStockTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'mark_in_stock',
      TOOL_DEFINITIONS.mark_in_stock,
      async (args) => markInStockTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'set_stock_level',
      TOOL_DEFINITIONS.set_stock_level,
      async (args) => setStockLevelTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'set_inventory_quantity',
      TOOL_DEFINITIONS.set_inventory_quantity,
      async (args) => setInventoryQuantityTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'consume_stock',
      TOOL_DEFINITIONS.consume_stock,
      async (args) => consumeStockTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'add_stock',
      TOOL_DEFINITIONS.add_stock,
      async (args) => addStockTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'add_pantry_item',
      TOOL_DEFINITIONS.add_pantry_item,
      async (args) => addPantryItemTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'update_pantry_item',
      TOOL_DEFINITIONS.update_pantry_item,
      async (args) => updatePantryItemTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    for (const name of ['split_stock', 'set_ready_food_storage']) {
      server.registerTool(name, TOOL_DEFINITIONS[name], async (args) => {
        const scopedDeps = deps.toolScope ? deps.toolScope() : deps;
        return requestWriteTool(env, scopedDeps, ctx, name, args, workflowOperationPlan(name, args, env, scopedDeps));
      });
    }
    server.registerTool(
      'convert_stock',
      TOOL_DEFINITIONS.convert_stock,
      async (args) => convertStockTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'apply_changes',
      TOOL_DEFINITIONS.apply_changes,
      async (args) => applyChangesTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    server.registerTool(
      'undo_request',
      TOOL_DEFINITIONS.undo_request,
      async (args) => undoRequestTool(env, deps.toolScope ? deps.toolScope() : deps, ctx, args)
    );

    for (const name of ['get_recipes', 'get_flavors', 'get_shopping_list']) {
      server.registerTool(name, TOOL_DEFINITIONS[name], async args => {
        const scope = deps.toolScope ? deps.toolScope() : deps;
        try {
          requireMcpReadContext(env, ctx, scope.nowSeconds);
          args = validateKnowledgeArgs(name,args);
          const today = householdDayFromEnv(env, scope.now);
          if (scope.enroll) await scope.enroll([]);
          const token = await (scope.getFirestoreAccessToken || getFirestoreAccessToken)(env, { fetchImpl:scope.fetchImpl || fetch, cryptoImpl:scope.cryptoImpl || globalThis.crypto });
          const doc = await (scope.getKnowledgeDocument || getKnowledgeDocument)(env, token, name, scope.fetchImpl || fetch);
          const key = name + ':' + JSON.stringify(args);
          const select = () => projectKnowledge(name,doc,today,args);
          return await (scope.projectRead ? scope.projectRead(key,doc,today,select) : select());
        } catch (error) {
          if (error instanceof McpAuthError) return mcpAuthChallenge(error);
          const code = ['record_too_large','invalid_record','duplicate_id','invalid_cursor','stale_cursor','not_found','invalid_arguments'].includes(error.message) ? error.message : 'read_failed';
          return { isError:true, content:[{type:'text',text:code}] };
        } finally { scope.toolDone?.(); }
      });
    }

  } finally {
    if (onDispatch) server.server.setRequestHandler = setRequestHandler;
  }

  return server;
}

// Every write tool runs through this one adapter (TASK-093, PROP-041 P1-3):
//   auth -> requestId shape (before ANY Firestore access) -> tool-specific prechecks ->
//   argsHash -> read this request's record: present => stored result (replayed:true) or
//   request_id_reused, zero writes, whatever expectedRevision now says -> read the user document
//   -> compare expectedRevision (no retry) -> the canonical operation (unchanged) -> ONE commit of
//   the guarded user-document update plus the create-only request record.
// `plan.apply(doc)` returns { write: { fieldPaths, fields } | null, result(revision) }. A no-op
// (write null, e.g. an already-out item) leaves the user document alone but still commits its
// request record, so the id is spent: a lost-response retry gets the same "unchanged" answer
// instead of applying a change nobody confirmed (review should-fix 2).
// TASK-095 (undo_request) adds four optional plan hooks, unused by the other tools:
//   `idKey` / `unhashed` - the argument naming THIS request's id and the keys left out of argsHash;
//   `load(io)`           - async, after the replay check and before the user-document read;
//                          its value is passed to apply(doc, loaded);
//   step.markRequest     - a guarded field update of another request record in the same commit;
//   `onCommitConflict`   - async, may replace a revision_conflict from the commit with a clearer error.
// Every request record also stores `after` (TASK-095): the after-state undo compares against.
async function requestWriteTool(env, deps, ctx, tool, args, plan) {
  try {
    const auth = requireMcpWriteContext(env, ctx, deps.nowSeconds);
    const idKey = plan.idKey || 'requestId';
    requests.validateRequestId(args ? args[idKey] : undefined);
    if (plan.precheck) plan.precheck(args);

    const fetchImpl = deps.fetchImpl || fetch;
    const cryptoImpl = deps.cryptoImpl || globalThis.crypto;
    const getToken = deps.getFirestoreAccessToken || getFirestoreAccessToken;
    const readDoc = deps.getUserDocument || getUserDocument;
    const readRequest = deps.getRequestRecord || getRequestRecord;
    const commitWrite = deps.commitRequestWrite || commitRequestWrite;
    const nowMs = typeof deps.now === 'function' ? Number(deps.now()) : Date.now();

    if (deps.enroll) await deps.enroll(plan.preview ? [] : [args[idKey], ...(tool === requests.UNDO_TOOL ? [args.requestId] : [])]);
    const hash = await requests.argsHash(args, cryptoImpl, plan.unhashed);
    const accessToken = await getToken(env, { fetchImpl, cryptoImpl });
    const ownId = args[idKey];
    const stored = plan.preview ? null : await readRequest(env, accessToken, ownId, fetchImpl);
    if (stored) return toolResult(requests.replayResult(stored, tool, hash));

    const io = { env, accessToken, fetchImpl, deps, nowMs };
    const loaded = plan.load ? await plan.load(io) : undefined;
    const doc = await readDoc(env, accessToken, fetchImpl);
    if (args.expectedRevision !== doc.revision) throw new RevisionConflictError(doc);

    const step = await plan.apply(doc, loaded);
    const write = step.write || null;
    const revisionAfter = write && !plan.preview ? doc.revision + 1 : doc.revision;
    const result = step.result(revisionAfter);
    if (plan.preview) return toolResult(result);
    const record = requests.buildRequestRecord({
      tool,
      argsHash: hash,
      actor: auth.subject,
      nowMs,
      revisionBefore: doc.revision,
      revisionAfter,
      result,
      before: write ? requests.beforeSnapshot(doc, write) : requests.EMPTY_BEFORE,
      added: write ? requests.addedRecords(doc, write) : {},
      after: write ? requests.afterSnapshot(doc, write) : requests.EMPTY_AFTER,
      undoes: step.undoes
    });
    try {
      await commitWrite(env, accessToken, Object.assign({}, write || { fieldPaths: [], fields: {}, recordOnly: true }, {
        expectedUpdateTime: doc.updateTime,
        nextVersion: revisionAfter,
        requestId: ownId,
        record
      }, step.markRequest ? { markRequest: step.markRequest } : {}), fetchImpl);
    } catch (error) {
      // A concurrent call with this requestId committed first: answer as its replay.
      if (error instanceof RequestAlreadyRecordedError) return toolResult(requests.replayResult(error.record, tool, hash));
      if (error instanceof RevisionConflictError && plan.onCommitConflict) await plan.onCommitConflict(io);
      throw error;
    }
    return toolResult(result);
  } catch (error) {
    return (plan.mapError || inventoryStockError)(error, plan.fallback);
  } finally {
    if (deps.toolDone) deps.toolDone();
  }
}

// Only the final document reaches the guarded adapter; intermediate operations never do I/O.
async function applyChangesTool(env, deps, ctx, args) {
  const operationError = (error, index, tool) => {
    const mapped = inventoryStockError(error, 'The pantry change could not be applied.');
    return new ValidationError('operation ' + (index + 1) + ' (' + tool + '): ' + mapped.content[0].text);
  };
  let plans;
  return requestWriteTool(env, deps, ctx, 'apply_changes', args, {
    fallback: 'The pantry changes could not be applied.',
    preview: args.dryRun === true,
    // These are transport controls; a retry still names the same business change.
    unhashed: new Set(['requestId', 'expectedRevision', 'dryRun', 'confirmToken']),
    precheck: () => {
      plans = args.operations.map((operation, index) => {
        try {
          const plan = pantryOperationPlan(operation.tool, operation.args, env, deps);
          if (plan.precheck) plan.precheck(operation.args);
          return plan;
        } catch (error) { throw operationError(error, index, operation.tool); }
      });
    },
    apply: async (doc) => {
      const batch = pantryBatch.planChanges(doc, plans, args.operations, operationError);
      const token = await requests.argsHash({ operations: args.operations, expectedRevision: args.expectedRevision },
        deps.cryptoImpl || globalThis.crypto, new Set());
      if (!args.dryRun && batch.removedCount >= 2 && args.confirmToken !== token) {
        throw new ValidationError('confirmation_required: Preview these exact operations with dryRun:true at this revision, then send its confirmToken.');
      }
      return {
        write: batch.write,
        result: (revision) => ({ ok: true, revision, dryRun: args.dryRun === true,
          ...(args.dryRun ? { confirmToken: token } : {}), removedCount: batch.removedCount, operations: batch.results })
      };
    }
  });
}

// Shared pure plans keep individual and batch validation, mutation and readback identical.
function pantryOperationPlan(tool, args, env, deps) {
  let today;
  switch (tool) {
    case 'set_inventory_quantity': return {
      fallback: 'The inventory quantity could not be set.',
      // Only the presence-item path (unit given) reads the household day (review should-fix 2).
      precheck: (input) => {
        if (input.unit !== undefined) today = householdDayFromEnv(env, deps.now);
      },
      apply: (doc) => {
        const r = inventory.setCountedQuantity(doc.pantry, {
          ingredientId: args.ingredientId,
          quantity: args.quantity,
          expectedUnit: args.expectedUnit,
          unit: args.unit
        }, today);
        return {
          write: { fieldPaths: ['pantry'], fields: { pantry: r.pantry } },
          result: (revision) => ({ ok: true, revision, item: r.item })
        };
      }
    };
    case 'set_stock_level': return {
      fallback: 'The stock level could not be set.',
      precheck: () => {
        today = householdDayFromEnv(env, deps.now);
      },
      apply: (doc) => {
        const r = inventory.setStockLevel(doc.pantry, {
          ingredientId: args.ingredientId,
          level: args.level,
          makeStaple: args.makeStaple
        }, today);
        return {
          write: r.unchanged ? null : { fieldPaths: ['pantry'], fields: { pantry: r.pantry } },
          result: (revision) => ({
            ok: true,
            revision,
            item: r.item,
            previousLevel: r.previousLevel,
            level: r.level,
            converted: r.converted,
            unchanged: r.unchanged
          })
        };
      }
    };
    case 'consume_stock': return {
      fallback: 'The inventory stock could not be consumed.',
      apply: (doc) => {
        const r = inventory.consumeStock(doc.pantry, doc.deletions.pantry || {}, {
          ingredientId: args.ingredientId,
          quantity: args.quantity,
          expectedUnit: args.expectedUnit
        });
        return {
          write: pantryWriteSpec(r),
          result: (revision) => ({ ok: true, revision, item: r.item, removed: r.removed })
        };
      }
    };
    case 'add_stock': return {
      fallback: 'The inventory stock could not be increased.',
      precheck: (input) => {
        today = householdDayFromEnv(env, deps.now);
        inventory.validateBoughtDate(input.boughtDate, today);
      },
      apply: (doc) => {
        const r = inventory.addStock(doc.pantry, doc.deletions.pantry || {}, {
          ingredientId: args.ingredientId,
          quantity: args.quantity,
          expectedUnit: args.expectedUnit,
          boughtDate: args.boughtDate
        }, today);
        return {
          write: { fieldPaths: ['pantry'], fields: { pantry: r.pantry } },
          result: (revision) => ({ ok: true, revision, item: r.item, lot: r.lot })
        };
      }
    };
    case 'add_pantry_item': return {
      fallback: 'The pantry item could not be added.',
      precheck: (input) => {
        today = householdDayFromEnv(env, deps.now);
        pantryItems.validateAddPantryItemArgs(input, today);
      },
      apply: (doc) => {
        const r = pantryItems.addPantryItem(doc.pantry || [], doc.deletions.pantry || {}, args, {
          today,
          nowMs: toolClock(deps),
          random: typeof deps.random === 'function' ? deps.random : Math.random
        });
        return {
          write: { fieldPaths: ['pantry'], fields: { pantry: r.pantry } },
          result: (revision) => ({ ok: true, revision, item: r.item, storageSource: r.storageSource, prepared: args.prepared === true })
        };
      }
    };
    case 'convert_stock': return {
      fallback: 'The conversion could not be recorded.',
      precheck: (input) => {
        today = householdDayFromEnv(env, deps.now);
        convert.validateConvertArgs(input, today);
      },
      apply: (doc) => {
        const r = convert.convertStock(doc.pantry || [], doc.deletions.pantry || {}, args, {
          today,
          nowMs: toolClock(deps),
          random: typeof deps.random === 'function' ? deps.random : Math.random
        });
        return {
          write: r.removedAny
            ? { fieldPaths: ['pantry', 'deletions.pantry'], fields: { pantry: r.pantry, deletions: { pantry: r.deletionsPantry } } }
            : { fieldPaths: ['pantry'], fields: { pantry: r.pantry } },
          result: (revision) => ({ ok: true, revision, consumed: r.consumed, produced: r.produced })
        };
      }
    };
    case 'update_pantry_item': return {
      fallback: 'The pantry item could not be updated.',
      precheck: (input) => {
        today = householdDayFromEnv(env, deps.now);
        pantryItems.validateUpdatePantryItemArgs(input, today);
      },
      apply: (doc) => {
        const r = pantryItems.updatePantryItem(doc.pantry || [], doc.deletions.pantry || {}, args, { today, nowMs: toolClock(deps) });
        return {
          write: r.unchanged ? null : { fieldPaths: ['pantry'], fields: { pantry: r.pantry } },
          result: (revision) => ({ ok: true, revision, item: r.item, storageSource: r.storageSource, unchanged: r.unchanged, thawed: r.thawed })
        };
      }
    };
    case 'mark_out_of_stock': return {
      fallback: 'The inventory item could not be marked out of stock.',
      apply: (doc) => {
        const r = inventory.markOutOfStock(doc.pantry, doc.deletions.pantry || {}, {
          ingredientId: args.ingredientId
        });
        return {
          write: r.unchanged ? null : pantryWriteSpec(r),
          result: (revision) => ({ ok: true, revision, item: r.item, unchanged: r.unchanged, removed: r.removed })
        };
      }
    };
    case 'mark_in_stock': return {
      fallback: 'The inventory item could not be marked in stock.',
      apply: (doc) => {
        const r = inventory.markInStock(doc.pantry, { ingredientId: args.ingredientId });
        return {
          write: r.unchanged ? null : { fieldPaths: ['pantry'], fields: { pantry: r.pantry } },
          result: (revision) => ({ ok: true, revision, item: r.item, unchanged: r.unchanged })
        };
      }
    };
    default: throw new ValidationError('Unsupported pantry operation.');
  }
}

async function setInventoryQuantityTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'set_inventory_quantity', args, pantryOperationPlan('set_inventory_quantity', args, env, deps));
}

// set_stock_level (TASK-098): one guarded pantry write, or a record-only commit for the same level.
// The household day is fixed once per call, before any Firestore access; makeStaple's safety gate
// (review MF-1) uses the same pantrySafety() verdict get_inventory gives for that day.
async function setStockLevelTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'set_stock_level', args, pantryOperationPlan('set_stock_level', args, env, deps));
}

// Apply exactly one delta against the observed revision, then make one guarded write. Exact-zero
// deletion and staple-empty semantics come from the canonical inventory operation.
async function consumeStockTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'consume_stock', args, pantryOperationPlan('consume_stock', args, env, deps));
}

// Apply exactly one purchase delta to the observed existing row, then make one guarded pantry write.
// The household day (TASK-092 setting, injectable clock) is fixed once per call, before any
// Firestore access: an invalid HOUSEHOLD_TIME_ZONE or a malformed/future boughtDate fails here.
async function addStockTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'add_stock', args, pantryOperationPlan('add_stock', args, env, deps));
}

// Pure workflow operations share the request adapter and its per-tool I/O scope.
function workflowOperationPlan(tool, args, env, deps) {
  let today;
  return {
    precheck: () => { today = householdDayFromEnv(env, deps.now); },
    fallback: 'The inventory workflow could not be applied.',
    apply: (doc) => {
      const options = { today, nowMs: toolClock(deps),
        generateId: () => 'pi_' + (deps.cryptoImpl || globalThis.crypto).randomUUID() };
      const r = tool === 'split_stock'
        ? splitStock(doc, { ingredientId: args.ingredientId, portions: args.portions }, options)
        : setReadyFoodStorage(doc, { cookedMealId: args.cookedMealId, storage: args.storage }, options);
      return { write: r.write, result: (revision) => tool === 'split_stock'
        ? { ok: true, revision, sourceIngredientId: args.ingredientId, items: r.items }
        : { ok: true, revision, item: r.item, unchanged: r.unchanged } };
    }
  };
}

function toolClock(deps) {
  return typeof deps.now === 'function' ? Number(deps.now()) : Date.now();
}

async function addPantryItemTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'add_pantry_item', args, pantryOperationPlan('add_pantry_item', args, env, deps));
}

// convert_stock (TASK-100): consume the named lots and add the prepared lot; one guarded pantry write
// (plus the tombstones of lots used up). The household day and the arguments are checked before any
// Firestore access.
async function convertStockTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'convert_stock', args, pantryOperationPlan('convert_stock', args, env, deps));
}

// update_pantry_item (TASK-099): storage/date correction of one existing lot; one guarded pantry
// write, or none when nothing changes (the request record is still kept, like mark_in_stock).
async function updatePantryItemTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'update_pantry_item', args, pantryOperationPlan('update_pantry_item', args, env, deps));
}

async function markOutOfStockTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'mark_out_of_stock', args, pantryOperationPlan('mark_out_of_stock', args, env, deps));
}

async function markInStockTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'mark_in_stock', args, pantryOperationPlan('mark_in_stock', args, env, deps));
}

// The pantry field-path split shared by consume_stock and mark_out_of_stock: a removal also
// writes the tombstone bucket (D-071).
function pantryWriteSpec(r) {
  return r.removed
    ? { fieldPaths: ['pantry', 'deletions.pantry'], fields: { pantry: r.pantry, deletions: { pantry: r.deletionsPantry } } }
    : { fieldPaths: ['pantry'], fields: { pantry: r.pantry } };
}

function requestError(error) {
  if (error instanceof RequestContentionError) {
    return { content: [{ type: 'text', text: 'request_contention: ' + error.message }], isError: true };
  }
  if (error instanceof requests.RequestIdReusedError) {
    return { content: [{ type: 'text', text: 'request_id_reused: ' + error.message }], isError: true };
  }
  return null;
}

function inventoryStockError(error, fallback) {
  if (error instanceof McpAuthError) return mcpAuthChallenge(error, MCP_WRITE_SCOPE);
  const reused = requestError(error);
  if (reused) return reused;
  if (error instanceof RevisionConflictError) {
    return { content: [{ type: 'text', text: 'revision_conflict: ' + error.message }], isError: true };
  }
  if (error instanceof AmbiguousError) {
    return { content: [{ type: 'text', text: 'ambiguous: ' + error.message }], isError: true };
  }
  if (error instanceof NotFoundError) {
    return { content: [{ type: 'text', text: 'not_found: ' + error.message }], isError: true };
  }
  if (error instanceof InsufficientStockError) {
    return { content: [{ type: 'text', text: 'insufficient_stock: ' + error.message }], isError: true };
  }
  if (error instanceof ValidationError) {
    return { content: [{ type: 'text', text: error.message }], isError: true };
  }
  return { content: [{ type: 'text', text: fallback }], isError: true };
}

// Mirrors index.js's POST /v1/ready-food/consume flow: auth (input shape was already enforced by
// consumeReadyFoodInputSchema()) -> read -> compare expectedRevision (no retry, no re-read) ->
// readyFood.consumeReadyFood() (the canonical op shared with REST, TASK-071) -> ONE guarded write
// of cookedMeals + mealConsumptions (+ tombstone), same field-path spec as REST.
async function consumeReadyFoodTool(env, deps, ctx, args) {
  return requestWriteTool(env, deps, ctx, 'consume_ready_food', args, {
    fallback: 'The ready-food record could not be consumed.',
    mapError: readyFoodError,
    apply: (doc) => {
      // Project only the two business fields the canonical operation destructures.
      const r = readyFood.consumeReadyFood(
        { cookedMeals: doc.cookedMeals, deletionsCookedMeals: doc.deletions.cookedMeals || {}, mealConsumptions: doc.mealConsumptions },
        { cookedMealId: args.cookedMealId, servings: args.servings }
      );
      return {
        write: readyFood.consumeWriteSpec(r),
        result: (revision) => ({ ok: true, revision, item: r.item, removed: r.removed })
      };
    }
  });
}

// Mirrors index.js's POST /v1/ready-food/record flow exactly: auth -> expectedRevision shape ->
// read -> compare expectedRevision -> recordCookedFood() (the one, already-reviewed
// validation+record-shape function) -> write. No persistence or business validation is
// reimplemented here (D-082 decision 7 / TASK-069).
async function recordReadyFoodTool(env, deps, ctx, args) {
  let today;
  return requestWriteTool(env, deps, ctx, 'record_ready_food', args, {
    fallback: 'The ready-food record could not be created.',
    mapError: readyFoodError,
    precheck: (a) => {
      requireValidExpectedRevision(a ? a.expectedRevision : undefined);
      // TASK-100: the household day and the consume lines only when consume is sent.
      if (a && a.consume !== undefined) {
        today = householdDayFromEnv(env, deps.now);
        convert.validateConsumeLines(a.consume);
      }
    },
    apply: (doc) => {
      // Project only the canonical business fields recordCookedFood() actually destructures —
      // expectedRevision and requestId (not business fields) must never reach it.
      const r = readyFood.recordCookedFood({
        name: args.name,
        servings: args.servings,
        storage: args.storage,
        cookedDate: args.cookedDate,
        recipeId: args.recipeId,
        source: args.source
      });
      const cookedMeals = (doc.cookedMeals || []).concat([r.record]);
      if (args.consume === undefined) {
        return {
          write: { fieldPaths: ['cookedMeals'], fields: { cookedMeals } },
          result: (revision) => ({ ok: true, revision, item: r.item })
        };
      }
      // TASK-100: the named pantry lots are used up in the same write (all or nothing).
      const c = convert.consumeForCooking(doc.pantry || [], doc.deletions.pantry || {}, args.consume, { today, cookedDate: r.record.cookedDate });
      const write = c.removedAny
        ? { fieldPaths: ['pantry', 'deletions.pantry', 'cookedMeals'], fields: { pantry: c.pantry, cookedMeals, deletions: { pantry: c.deletionsPantry } } }
        : { fieldPaths: ['pantry', 'cookedMeals'], fields: { pantry: c.pantry, cookedMeals } };
      return {
        write,
        result: (revision) => ({ ok: true, revision, item: r.item, consumed: c.used.map((u) => u.report) })
      };
    }
  });
}

// undo_request (TASK-095, PROP-041 P1-5): puts back what one earlier chat request changed. Its
// own id is `undoRequestId`; `requestId` names the request to undo (part of argsHash, so the same
// undoRequestId used for a different request is request_id_reused). Flow: the shared adapter
// (auth, id shapes, replay of THIS undo) -> load the original record with its updateTime ->
// record-level refusals -> read the user document -> expectedRevision -> requests.planUndo() ->
// ONE commit: the guarded user-document update, this undo's create-only record, and `undoneBy` on
// the original record under its updateTime precondition (two undos can never both apply).
// A refusal writes nothing, not even this undo's record: undoRequestId stays unspent, so a retry
// re-evaluates against the then-current state (TASK-095 decision, README).
async function undoRequestTool(env, deps, ctx, args) {
  let originalUpdateTime = null;
  const readOriginal = (io) => (deps.getRequestDocument || getRequestDocument)(io.env, io.accessToken, args.requestId, io.fetchImpl);
  return requestWriteTool(env, deps, ctx, requests.UNDO_TOOL, args, {
    idKey: 'undoRequestId',
    unhashed: requests.UNDO_UNHASHED_ARG_KEYS,
    fallback: 'The request could not be undone.',
    mapError: undoError,
    precheck: (a) => requests.validateRequestId(a.requestId),
    load: async (io) => {
      const found = await readOriginal(io);
      requests.checkUndoable(found ? found.record : null, args.requestId, io.nowMs);
      originalUpdateTime = found.updateTime;
      // One household day for the whole call (the restore safety check below).
      return Object.assign({ nowMs: io.nowMs, today: householdDayFromEnv(env, deps.now) }, found);
    },
    apply: (doc, original) => {
      const plan = requests.planUndo(original.record, doc, args.requestId, original.nowMs);
      if (original.record.tool === 'update_pantry_item' || original.record.tool === 'apply_changes' || original.record.tool === 'split_stock' || original.record.tool === 'set_ready_food_storage') refuseUnsafeRestore(original.record, plan, original.today, args.requestId);
      return {
        write: plan.write,
        undoes: args.requestId,
        markRequest: { requestId: args.requestId, updateTime: originalUpdateTime, fields: { undoneBy: args.undoRequestId } },
        result: (revision) => ({
          ok: true,
          revision,
          undoneRequestId: args.requestId,
          undoneTool: original.record.tool,
          restored: plan.restored,
          removed: plan.removed
        })
      };
    },
    // Lost the commit race: if another undo of the same request won, say so plainly.
    onCommitConflict: async (io) => {
      const found = await readOriginal(io);
      if (found && found.record && found.record.undoneBy != null) requests.checkUndoable(found.record, args.requestId, io.nowMs);
    }
  });
}

// undo_request of update_pantry_item (TASK-099 review MF1): putting the edited lot back is itself
// a storage/date edit, so it must pass the same food-safety rules update_pantry_item applies. Each
// restored pantry record is checked as the move from what the request left (its `after` copy, which
// planUndo has just matched against the live record) to its `before` copy. A refusal throws before
// any write, so undoRequestId stays unspent.
function refuseUnsafeRestore(record, plan, today, requestId) {
  plan.restored.filter((entry) => entry.collection === 'cookedMeals').forEach((entry) => {
    const current = record.after.cookedMeals.find((r) => String(r.id) === entry.id);
    const restored = record.before.cookedMeals.find((r) => String(r.id) === entry.id);
    if (!current || !restored) return;
    try {
      setReadyFoodStorage({ cookedMeals: [current] }, { cookedMealId: entry.id, storage: restored.storage },
        { today, nowMs: Date.now() });
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      throw new requests.UndoRefusedError('unsafe_restore', 'Request "' + requestId + '" cannot be undone: ' + error.message);
    }
  });
  plan.restored.filter((entry) => entry.collection === 'pantry').forEach((entry) => {
    let current = record.after.pantry.find((r) => String(r.id) === entry.id);
    const restored = record.before.pantry.find((r) => String(r.id) === entry.id);
    if (record.tool === 'apply_changes') current = pantryBatch.undoSafetyCurrent(record, entry.id, current, restored, requestId);
    if (record.tool === 'split_stock' && restored) {
      const item = pantryItems.readBackItem(restored, today);
      if (!item.safety.usable || ['expired', 'unknown', 'check'].includes(item.safety.status)) {
        throw new requests.UndoRefusedError('unsafe_restore', 'The original lot is no longer safe to restore. Nothing was changed.');
      }
    }
    if (!current || !restored) return;
    const reason = pantryItems.unsafeRestoreReason(current, restored, today);
    if (reason) {
      throw new requests.UndoRefusedError('unsafe_restore', 'Request "' + requestId + '" cannot be undone from chat: ' + reason +
        ' Nothing was changed. Ask the user to check the item in the app.');
    }
  });
}

function undoError(error, fallback) {
  if (error instanceof requests.UndoRefusedError) {
    return { content: [{ type: 'text', text: error.reason + ': ' + error.message }], isError: true };
  }
  return inventoryStockError(error, fallback);
}

function readyFoodError(error, fallback) {
  if (error instanceof McpAuthError) return mcpAuthChallenge(error, MCP_WRITE_SCOPE);
  const reused = requestError(error);
  if (reused) return reused;
  if (error instanceof RevisionConflictError) {
    return { content: [{ type: 'text', text: 'revision_conflict: ' + error.message }], isError: true };
  }
  if (error instanceof InsufficientServingsError) {
    return { content: [{ type: 'text', text: 'insufficient_servings: ' + error.message + ' (remaining: ' + error.detail.remaining + ')' }], isError: true };
  }
  // TASK-100: record_ready_food with consume uses consume_stock's refusals.
  if (error instanceof InsufficientStockError) {
    return { content: [{ type: 'text', text: 'insufficient_stock: ' + error.message }], isError: true };
  }
  if (error instanceof NotFoundError) {
    return { content: [{ type: 'text', text: 'not_found: ' + error.message }], isError: true };
  }
  if (error instanceof ValidationError) {
    return { content: [{ type: 'text', text: error.message }], isError: true };
  }
  return { content: [{ type: 'text', text: fallback }], isError: true };
}

// Mirrors index.js's validateBody() expectedRevision shape check exactly (same message, code,
// and field) so MCP and REST reject a missing/malformed expectedRevision identically, before any
// Firestore read.
function requireValidExpectedRevision(value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new ValidationError('expectedRevision must be a non-negative integer.', { field: 'expectedRevision' });
  }
}

async function readTool(env, deps, ctx, selectResult, projectionKey) {
  try {
    requireMcpReadContext(env, ctx, deps.nowSeconds);
    // Household calendar day (TASK-092): computed before any Firestore access; a missing or
    // invalid HOUSEHOLD_TIME_ZONE fails the read closed instead of guessing a day.
    const today = householdDayFromEnv(env, deps.now);
    const fetchImpl = deps.fetchImpl || fetch;
    const cryptoImpl = deps.cryptoImpl || globalThis.crypto;
    const getToken = deps.getFirestoreAccessToken || getFirestoreAccessToken;
    const readDoc = deps.getUserDocument || getUserDocument;
    if (deps.enroll) await deps.enroll([]);
    const accessToken = await getToken(env, { fetchImpl, cryptoImpl });
    const doc = await readDoc(env, accessToken, fetchImpl);
    return deps.projectRead ? deps.projectRead(projectionKey, doc, today, (snapshot, day) => toolResult(selectResult(snapshot, day))) : toolResult(selectResult(doc, today));
  } catch (error) {
    if (error instanceof McpAuthError) return mcpAuthChallenge(error);
    return {
      content: [{ type: 'text', text: 'The meal-prep data could not be read.' }],
      isError: true
    };
  } finally {
    if (deps.toolDone) deps.toolDone();
  }
}

export async function handleMcpRequest(request, env = {}, deps = {}, ctx = {}) {
  const rejected = validateMcpRequestOrigin(request);
  if (rejected) return rejected;
  // This exchange owns its markers. No request preparse, shared dependency mutation or
  // cached authentication context is needed to distinguish tool results from discovery.
  const dispatched = { tool: false, discovery: false };
  const pendingTools = [];
  const exchangeDeps = requestIo(env, deps);
  const handler = createMcpHandler(() => createReadServer(env, exchangeDeps, ctx, (kind, invoke) => {
    dispatched[kind] = true;
    if (kind === 'tool') exchangeDeps.dispatched();
    const result = invoke();
    if (kind === 'tool') result.finally(() => exchangeDeps.completed()).catch(() => {});
    if (kind === 'tool') pendingTools.push(result);
    return result;
  }), {
    legacy: 'stateless',
    maxRequestBodySize: MAX_MCP_BODY_BYTES
  });
  const response = await handler.fetch(request);
  if (dispatched.tool && !dispatched.discovery) {
    // Preserve completion before returning a tool exchange, without copying/parsing its body.
    // SDK handlers still map every rejection to the protocol response; do not rethrow it here.
    await Promise.allSettled(pendingTools);
    return response;
  }
  return addToolSecuritySchemes(response);
}

const TOOL_SECURITY_SCHEMES = {
  get_recipes: READ_SECURITY_SCHEMES, get_flavors: READ_SECURITY_SCHEMES, get_shopping_list: READ_SECURITY_SCHEMES,
  get_inventory: READ_SECURITY_SCHEMES,
  get_ready_food: READ_SECURITY_SCHEMES,
  record_ready_food: WRITE_SECURITY_SCHEMES,
  consume_ready_food: WRITE_SECURITY_SCHEMES,
  mark_out_of_stock: WRITE_SECURITY_SCHEMES,
  mark_in_stock: WRITE_SECURITY_SCHEMES,
  set_stock_level: WRITE_SECURITY_SCHEMES,
  set_inventory_quantity: WRITE_SECURITY_SCHEMES,
  consume_stock: WRITE_SECURITY_SCHEMES,
  add_stock: WRITE_SECURITY_SCHEMES,
  add_pantry_item: WRITE_SECURITY_SCHEMES,
  update_pantry_item: WRITE_SECURITY_SCHEMES,
  split_stock: WRITE_SECURITY_SCHEMES,
  set_ready_food_storage: WRITE_SECURITY_SCHEMES,
  convert_stock: WRITE_SECURITY_SCHEMES,
  apply_changes: WRITE_SECURITY_SCHEMES,
  undo_request: WRITE_SECURITY_SCHEMES
};

async function addToolSecuritySchemes(response) {
  // @modelcontextprotocol/server (2.2 through 2.6) emits the compatibility mirror in `_meta` but its standard
  // Tool schema drops OpenAI's top-level extension. Decorate only tools/list wire responses so
  // ChatGPT receives both forms without replacing the reviewed MCP transport.
  const contentType = response.headers.get('Content-Type') || '';
  if (!/application\/json|text\/event-stream/i.test(contentType)) return response;

  const original = await response.clone().text();
  let changed = false;
  const decorate = (message) => {
    const tools = message && message.result && message.result.tools;
    if (!Array.isArray(tools)) return message;
    for (const tool of tools) {
      const schemes = tool && TOOL_SECURITY_SCHEMES[tool.name];
      if (schemes) {
        tool.securitySchemes = schemes;
        changed = true;
      }
    }
    return message;
  };

  let body = original;
  try {
    if (/text\/event-stream/i.test(contentType)) {
      body = original.split(/(\r?\n)/).map((line) => {
        if (!line.startsWith('data: ')) return line;
        return 'data: ' + JSON.stringify(decorate(JSON.parse(line.slice(6))));
      }).join('');
    } else {
      body = JSON.stringify(decorate(JSON.parse(original)));
    }
  } catch (error) {
    return response;
  }
  if (!changed) return response;

  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export function validateMcpRequestOrigin(request) {
  return hostHeaderValidationResponse(request, ALLOWED_HOSTNAMES) ||
    originValidationResponse(request, ALLOWED_ORIGIN_HOSTNAMES);
}
