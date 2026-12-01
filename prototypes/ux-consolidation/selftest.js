// First-time-user self-test for prototypes/ux-consolidation/index.html.
// Clicks visible labels only. Usage: node selftest.js <path-to-index.html> <audit-dir>
// Needs Playwright (set PLAYWRIGHT_PATH to a node_modules/playwright folder if it is not resolvable).
const PLAYWRIGHT = process.env.PLAYWRIGHT_PATH || 'playwright';
const { chromium } = require(PLAYWRIGHT);
const path = require('path');
const fs = require('fs');
const FILE = path.resolve(process.argv[2]);
const SHOTS = process.argv[3] ? path.resolve(process.argv[3]) : null;
const URL = 'file:///' + FILE.replace(/\\/g, '/');

// Use the parser bundled with the Playwright version running this suite.
const playwrightRoot = path.dirname(require.resolve(PLAYWRIGHT));
const { babelParse, traverse } = require(path.join(playwrightRoot, 'lib/transform/babelBundle.js'));
const script = fs.readFileSync(FILE, 'utf8').match(/<script>([\s\S]+)<\/script>/)[1];
const ast = babelParse(script, FILE, false);
const namedFunction = p => p.isFunctionDeclaration() ? p.node.id?.name
  : p.parentPath.isVariableDeclarator() ? p.parentPath.node.id.name
  : p.parentPath.isObjectProperty() ? p.parentPath.node.key.name || p.parentPath.node.key.value
  : undefined;
const scopeName = p => {
  for (let scope = p.getFunctionParent(); scope; scope = scope.getFunctionParent()) {
    const name = namedFunction(scope);
    if (name) return name;
  }
  return '<script>';
};
const memberKey = n => n.computed ? n.property.value : n.property.name;
const stateRoot = n => n?.type === 'Identifier' ? n.name === 'S'
  : n?.type === 'MemberExpression' && stateRoot(n.object);
const isStockSeed = p => p.isCallExpression() && p.node.callee.name === 'kitchenRecord' &&
  namedFunction(p.getFunctionParent()) === 'seed' &&
  namedFunction(p.getFunctionParent().getFunctionParent()) === 'freshState' &&
  p.node.arguments[1]?.properties?.some(prop => prop.key?.name === 'seed' && prop.value.type === 'BooleanLiteral' && prop.value.value);

function mutationBypasses() {
  // These helpers implement mutations or their inverses. Check their callers too.
  const helpers = new Set(['push', 'del', 'set', 'removeById', 'dismissShopRow', 'removePlanBatch',
    'applyTakeOut', 'addShop', 'kitchenRecord', 'stockPurchased', 'unstockBought', 'logCooked',
    'saveBulkAddLine', 'applyBulkPurchase']);
  const arrayWrites = new Set(['push', 'pop', 'splice', 'shift', 'unshift', 'sort', 'reverse', 'fill', 'copyWithin']);
  const bypasses = [];
  const insideCommit = p => p.findParent(parent => parent.isFunction() &&
    (namedFunction(parent) === 'commit' ||
      (parent.parentPath.isCallExpression() && parent.parentPath.node.callee.name === 'commit'
        && parent.parentPath.node.arguments[0] === parent.node)));
  const check = p => {
    if (!insideCommit(p) && !helpers.has(scopeName(p)) && !isStockSeed(p)) {
      bypasses.push(scopeName(p) + ': ' + script.slice(p.node.start, p.node.end).split('\n')[0]);
    }
  };
  const isState = (n, p) => {
    if (stateRoot(n)) return true;
    if (n?.type === 'CallExpression') return n.callee.name === 'listFor'
      || (n.callee.type === 'MemberExpression' && memberKey(n.callee) === 'find' && isState(n.callee.object, p));
    if (n?.type === 'MemberExpression') return isState(n.object, p);
    if (n?.type !== 'Identifier') return false;
    const declaration = p.scope.getBinding(n.name)?.path;
    return declaration?.isVariableDeclarator() && declaration.node.init !== n
      && isState(declaration.node.init, declaration);
  };
  traverse(ast, {
    AssignmentExpression(p) { if (isState(p.node.left, p)) check(p); },
    UpdateExpression(p) { if (isState(p.node.argument, p)) check(p); },
    UnaryExpression(p) { if (p.node.operator === 'delete' && isState(p.node.argument, p)) check(p); },
    CallExpression(p) {
      const fn = p.node.callee;
      if (fn.type === 'Identifier' && helpers.has(fn.name) ||
        fn.type === 'MemberExpression' && arrayWrites.has(memberKey(fn)) && isState(fn.object, p)) check(p);
    }
  });
  return bypasses;
}

function readyBypasses() {
  // Raw access is limited to the shared lists and specific identity/mutation operations.
  // Check each occurrence, so a new read even in an allowed function is visible.
  const allowed = new Map(Object.entries({
    readyStock: 1, attention: 1, listFor: 1, lotKind: 1,
    madeSheet: 1, readySheet: 1, classifyFood: 1, eat: 1, move: 1, consumeReady: 1,
    'ready-amount': 1, 'save-ready-amount': 1,
    applyTakeOut: 1, refreshTakeOut: 1, kitchenRecord: 1, unstockBought: 1, saveBulkAddLine: 1,
    toss: 2, keep: 1, 'mark-out': 1, 'not-anymore-confirm': 1, 'remove-expired-confirm': 1
  }));
  const bypasses = [];
  const check = p => {
    const name = scopeName(p);
    const remaining = allowed.get(name) || 0;
    if (remaining) allowed.set(name, remaining - 1);
    else bypasses.push(name + ': ' + script.slice(p.node.start, p.node.end));
  };
  traverse(ast, {
    MemberExpression(p) {
      const n = p.node;
      if (n.object.name === 'S' && (memberKey(n) === 'ready' ||
        (n.computed && n.property.type !== 'StringLiteral'))) check(p);
    },
    CallExpression(p) { if (p.node.callee.name === 'listFor') check(p); }
  });
  return bypasses;
}

function commitHandlers() {
  const callers = new Map();
  let actions;
  traverse(ast, {
    VariableDeclarator(p) {
      if (p.node.id.name === 'A') actions = p.node.init.properties;
    },
    CallExpression(p) {
      const fn = p.node.callee;
      const target = fn.name || (fn.type === 'MemberExpression' && fn.object.name === 'A' && memberKey(fn));
      if (!target) return;
      const caller = scopeName(p);
      if (!callers.has(caller)) callers.set(caller, new Set());
      callers.get(caller).add(target);
    }
  });
  const commits = new Set(['commit']);
  for (let before = 0; before !== commits.size;) {
    before = commits.size;
    callers.forEach((targets, caller) => {
      if ([...targets].some(target => commits.has(target))) commits.add(caller);
    });
  }
  return actions.map(p => p.key.name || p.key.value).filter(name => commits.has(name));
}

function stockFactoryBypasses() {
  const stockNames = new Set(['ing', 'ready', 'prepped']);
  const writes = [];
  const factory = 'kitchenRecord';
  const calls = new Set();
  const stockList = (n, p) => {
    if (n?.type === 'MemberExpression') return n.object.name === 'S' &&
      (stockNames.has(memberKey(n)) || (n.computed && n.property.type !== 'StringLiteral'));
    if (n?.type === 'CallExpression') return n.callee.name === 'listFor';
    if (n?.type !== 'Identifier') return false;
    const binding = p.scope.getBinding(n.name)?.path;
    return binding?.isVariableDeclarator() && stockList(binding.node.init, binding);
  };
  const report = p => writes.push(scopeName(p) + ': ' + script.slice(p.node.start, p.node.end).split('\n')[0]);
  traverse(ast, {
    ObjectProperty(p) {
      if (scopeName(p) !== 'freshState' || p.parentPath.parentPath.node.type !== 'ReturnStatement') return;
      const key = p.node.key.name || p.node.key.value;
      const elements = p.node.value.elements;
      if (!stockNames.has(key)) return;
      const seed = p.scope.getBinding('seed')?.path;
      if (!seed?.isVariableDeclarator() || !isStockSeed(seed.get('init.body')) ||
        !elements || elements.some(el => el?.callee?.name !== 'seed')) report(p);
    },
    AssignmentExpression(p) {
      const { left } = p.node;
      if (scopeName(p) !== factory && (stockList(left, p) ||
        (left.type === 'MemberExpression' && stockList(left.object, p)))) report(p);
    },
    CallExpression(p) {
      const { callee, arguments: args } = p.node;
      if (scopeName(p) === factory) { calls.add(callee.name); return; }
      if (callee.type === 'Identifier' && ['push', 'set'].includes(callee.name) &&
        (stockList(args[0], p) || (callee.name === 'set' && args[0]?.name === 'S' && stockNames.has(args[1]?.value)))) report(p);
      if (callee.type === 'MemberExpression' && stockList(callee.object, p)) {
        const method = memberKey(callee);
        if (['push', 'unshift', 'fill'].includes(method) || (method === 'splice' && args.length > 2)) report(p);
      }
    }
  });
  for (const call of ['classifyFood', 'localISO', 'shiftDate']) {
    if (!calls.has(call)) writes.push(factory + ' must call ' + call);
  }
  return writes;
}

const CONFIGS = [
  { name: '390x844 light', w: 390, h: 844, scheme: 'light', shots: true },
  { name: '390x844 dark', w: 390, h: 844, scheme: 'dark' },
  { name: '360x780 light', w: 360, h: 780, scheme: 'light' },
  { name: '360x780 dark', w: 360, h: 780, scheme: 'dark' }
];

// Runs in the page. Recompute from live state and compare with the stored fields and actual UI.
function checkInvariants() {
  const must = (ok, message) => { if (!ok) throw new Error(message); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const records = { ing: new Map(), ready: new Map(), prepped: new Map() };
  const expectedAttention = [];
  for (const [kind, byId] of Object.entries(records)) {
    for (const lot of S[kind]) {
      const label = `${kind}:${lot.id} ${lot.name}`;
      must(lot.classificationInputs, `${label} is missing factory inputs`);
      const expected = classifyFood(lot.name, { ...lot.classificationInputs, purchaseDate: lot.purchaseDate });
      must(expected.kind === kind, `${label} belongs in ${expected.kind}`);
      must(lot.foodType === expected.foodType, `${label} has class ${lot.foodType}, expected ${expected.foodType}`);
      if (lot.shelfLifeDays != null) {
        must(lot.shelfLifeDays === ingredientShelfLife(lot.name, lot.category), `${label} has the wrong bulk purchase shelf life`);
      }
      if (kind === 'ing') {
        must(lot.prepared === (expected.preparation === 'prepared-raw'), `${label} has wrong preparation`);
        must(lot.fridgeLimit === expected.fridgeLimit && lot.sourceName === expected.sourceName, `${label} has wrong source class or limit`);
      } else if (kind === 'prepped') {
        must(lot.type === 'sauce', `${label} is missing the sauce class`);
      }
      must(!byId.has(lot.id), `${label} is a duplicate record ID`);
      for (const key of [amountKey(kind), 'init']) {
        const value = lot[key];
        must(value == null || (Number.isFinite(value) && value === normalizeQty(value)), `${label} has unnormalized ${key} ${value}`);
      }
      const clock = dateSignal(lot, kind);
      byId.set(lot.id, { lot, clock });
      if (kind !== 'prepped' && clock.signal && (clock.signal === 'use-soon' || !isKeptToday(lot))) {
        expectedAttention.push([kind, lot.id, clock.signal, clock.remaining, clock.safety, clock.date]);
      }
    }
  }
  must(same(S.shop, planShopRows()), 'Shop differs from planShopRows() plus manual rows');
  for (const { amt } of [...S.shop, ...S.bought.map(b => b.row)]) {
    must(amt == null || (Number.isFinite(amt) && amt === normalizeQty(amt)), `Unnormalized Shop amount ${amt}`);
  }
  for (const value of [...S.plan.map(b => b.servings), ...S.history.map(h => h.portions)]) {
    must(Number.isFinite(value) && value === normalizeQty(value), `Unnormalized servings or portions ${value}`);
  }
  const actualAttention = attention().map(a => [a.kind, a.id, a.sig, a.remaining, a.safety, a.date]);
  expectedAttention.sort((a, b) => a[3] - b[3]);
  must(same(actualAttention, expectedAttention), 'Review signals differ from dateSignal()');
  const badge = $('kitchen-badge');
  must(+badge.textContent === expectedAttention.length && badge.hidden === !expectedAttention.length, 'Kitchen badge differs from Review signals');

  const query = selector => [...document.querySelectorAll(selector)].filter(el => !el.closest('#sheet:not(.open)'));
  for (const el of query('[data-date-kind][data-date-id]')) {
    const { dateKind: kind, dateId: id } = el.dataset;
    const entry = records[kind]?.get(id);
    must(entry, `Rendered date refers to missing ${kind}:${id}`);
    const { lot, clock: { remaining, signal } } = entry;
    const expected = [];
    if (kind !== 'prepped' && signal === 'expired') {
      expected.push('Expired');
      if (isKeptToday(lot)) expected.push('Kept today');
    } else if (kind !== 'prepped' && signal === 'check') {
      expected.push('Check it');
      if (isKeptToday(lot)) expected.push('Still good today');
    } else if (remaining != null) {
      expected.push(remaining < 0 ? (kind === 'prepped' ? 'Expired' : 'Past its estimate')
        : remaining === 0 ? 'Today' : remaining > 99 ? 'Keeps' : `${remaining}d left`);
    }
    const shown = [...el.querySelectorAll('.chip')].map(chip => chip.textContent);
    must(same(shown, expected), `${kind}:${id} date badge shows [${shown}], expected [${expected}]`);
  }
  const available = (kind, id) => {
    const entry = records[kind]?.get(id);
    return Boolean(entry && availableByKind[kind](entry.lot));
  };
  const checkLotAmount = (container, lot, hasAmount = true) => {
    const shown = [...container.querySelectorAll('[data-lot-amount]')].map(el => el.textContent);
    const expected = hasAmount ? [lotQty(lot)] : [];
    must(same(shown, expected), `${lot.name}:${lot.id} amount shows ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`);
  };
  for (const el of query('[data-inline-lot-amount]')) {
    const { lotKind: kind, lotId: id } = el.dataset;
    const lot = records[kind]?.get(id)?.lot;
    must(lot && el.textContent === lotQty(lot), `${kind}:${id} inline amount differs from its lot`);
  }
  if (S.tab === 'shop') {
    const names = restockNames();
    const shown = document.querySelector('main [data-act="restock"] b');
    must((shown?.textContent ?? '') === names.join(', '), 'Shop restock banner differs from aggregate stock');
    const amounts = query('main [data-shop-amount]');
    must(same(amounts.map(el => el.dataset.shopAmount).sort(), S.shop.filter(row => row.amt != null).map(row => row.id).sort()),
      'Shop amounts do not cover all measured rows');
    for (const el of amounts) {
      const row = S.shop.find(row => row.id === el.dataset.shopAmount);
      must(row && el.textContent === amtText(row.amt, row.unit), 'Shop amount differs from its row');
    }
  }
  const expectedReadyAction = lot => lot.portions >= 1 && /^(portion|portions|serving|servings)$/i.test(lot.portionUnit)
    ? 'eat' : 'ready-amount';
  for (const el of query('[data-recipe-stock]')) {
    const r = recipe(el.dataset.recipeStock);
    const miss = missing(r), check = checkFirst(r);
    const status = miss.length ? `Need ${miss.length}: ${miss.slice(0, 2).join(', ')}${miss.length > 2 ? '…' : ''}` : '✓ Have everything';
    const expected = [status, ...(check.length ? [`Check ${check.join(', ')} first`] : [])];
    const shown = [...el.querySelectorAll('.chip')].map(chip => chip.textContent).filter(text => text !== 'Sample');
    must(same(shown, expected), `${r.name} recipe stock badges differ from available stock`);
  }
  for (const el of query('[data-stock-name]')) {
    const name = el.dataset.stockName, hasStock = Boolean(haveLot(name));
    const mark = el.firstElementChild;
    must(mark.classList.contains(hasStock ? 'have' : 'miss') && mark.textContent === (hasStock ? '✓' : '•'),
      `${name} ingredient marker differs from available stock`);
  }
  const lotRows = '.row:has(.row-main:is([data-act="ready-sheet"], [data-act="item-sheet"])), .row[data-lot-id], [data-review-row]';
  const actionTargets = (container, expected, label) => {
    const shown = [...container.querySelectorAll('button[data-act]:not([data-act="close"])')].map(button => {
      const { act, id, kind, name } = button.dataset;
      return [act, id, kind, name];
    });
    const targets = expected.map(([act, id, kind, name]) => [act, id, kind, name]);
    must(same(shown, targets), `${label} action targets ${JSON.stringify(shown)}, expected ${JSON.stringify(targets)}`);
  };
  const checkLotView = (container, title, kind, id, hasDate) => {
    const label = `${kind}:${id}`;
    const entry = records[kind]?.get(id);
    must(entry, `Rendered inventory view refers to missing ${label}`);
    must(title?.textContent === entry.lot.name, `${label} title shows "${title?.textContent}", expected "${entry.lot.name}"`);
    const slots = [...container.querySelectorAll('[data-date-id]')];
    must(slots.length === Number(hasDate) && slots.every(el => el.dataset.dateKind === kind && el.dataset.dateId === id),
      `${label} date slot targets the wrong record or is missing`);
  };
  for (const row of query(lotRows)) {
    const { lotKind: kind, lotId: id } = row.dataset;
    const entry = records[kind]?.get(id);
    const inReview = row.hasAttribute('data-review-row');
    checkLotView(row, row.querySelector('.row-title'), kind, id, !entry?.lot.staple || inReview);
    const { lot, clock: { signal } } = entry;
    checkLotAmount(row, lot, kind === 'ready' || !inReview);
    const canUse = available(kind, id);
    const actions = [[kind === 'ready' ? 'ready-sheet' : 'item-sheet', id,
      kind === 'ready' && (!inReview || signal === 'use-soon') ? undefined : kind]];
    if (inReview) {
      must(expectedAttention.some(([k, key]) => k === kind && key === id), `${kind}:${id} shown in Review without a date signal`);
      if (signal === 'expired' || signal === 'check') {
        const keep = row.querySelector('[data-act="keep"]');
        must(keep?.textContent === (signal === 'expired' ? 'Keep' : 'Still good'), `${kind}:${id} Review action differs from its date signal`);
        actions.push(['keep', id, kind], ['toss', id, kind]);
      } else if (kind === 'ing' && canUse) {
        const recipe = RECIPES.find(r => r.ing.some(([name]) => nameMatch(name, lot.name)));
        if (recipe) actions.push(['recipe', recipe.id]);
      }
    }
    if (kind === 'ready') {
      must(inReview || canUse, `Unavailable Ready record ${id} shown outside Review`);
      if (canUse) actions.push([expectedReadyAction(lot), id]);
    } else if (kind === 'prepped' && canUse) {
      actions.push(['use-prepped', id]);
    } else if (lot.staple && !inReview) {
      actions.push(['level', id]);
    }
    actionTargets(row, actions, `${kind}:${id}`);
  }
  for (const row of query('#out-list .menu-row:not([hidden])')) {
    const { lotKind: kind, lotId: id, act } = row.dataset;
    checkLotView(row, row.querySelector('.row-title'), kind, id, false);
    must(act === 'mark-out' && row.dataset.id === id && row.dataset.kind === kind &&
      row.dataset.name === records[kind].get(id).lot.name, `${kind}:${id} We're out action targets the wrong record`);
  }
  const sheet = $('sheet');
  if (sheet.classList.contains('open')) {
    const title = $('sheet-title');
    if (title.hasAttribute('data-lot-id') || sheet.querySelector('[data-act="toss"]')) {
      const { lotKind: kind, lotId: id } = title.dataset;
      const lot = records[kind]?.get(id)?.lot;
      checkLotView(sheet, title, kind, id, !lot?.staple);
      checkLotAmount(sheet, lot);
      const printedDates = [...sheet.querySelectorAll('[data-printed-use-by]')].map(el => el.textContent);
      const expectedPrintedDates = kind !== 'ready' && lot.printed && validCalendarDay(lot.useBy)
        ? ['Printed use-by: ' + formatDate(lot.useBy) + '.'] : [];
      must(same(printedDates, expectedPrintedDates), `${kind}:${id} sheet printed use-by differs from its lot`);
      const actions = [];
      if (kind === 'ready') {
        if (available(kind, id)) actions.push([expectedReadyAction(lot), id]);
        const moveTo = records[kind].get(id).clock.moveTo;
        const move = sheet.querySelector('[data-act="move"]');
        if (moveTo) {
          actions.push(['move', id]);
          must(move?.textContent.startsWith('Move to ' + moveTo.toLowerCase()) &&
            move.textContent.includes('Thaw') === (moveTo === 'Fridge'), `${kind}:${id} move label differs from storage policy`);
        }
      } else {
        actions.push(['mark-out', id, kind]);
        if (lot.staple) actions.push(['level', id]);
        if (kind === 'ing' && !lot.staple && available(kind, id)) actions.push(['cook-with', undefined, undefined, lot.name]);
      }
      actions.push(['toss', id, kind]);
      actionTargets(sheet, actions, `${kind}:${id} sheet`);
    }
    const readyAmount = sheet.querySelector('p[data-lot-kind="ready"]');
    if (readyAmount) {
      const lot = records.ready.get(readyAmount.dataset.lotId)?.lot;
      must(lot, 'Ready amount sheet refers to missing stock');
      checkLotAmount(readyAmount, lot);
    }
    const sauce = sheet.querySelector('.facts [data-date-kind="prepped"]');
    if (sauce && sheet.querySelector('[data-act="made-sheet"][data-kind="sauce"]')) {
      must(Boolean(sheet.querySelector('[data-act="use-prepped"]')) === available('prepped', sauce.dataset.dateId),
        'Flavor sheet Use action differs from sauce availability');
    }
    for (const el of sheet.querySelectorAll('.used, .prep-source, [data-act="made-source"][data-id]')) {
      const takeOut = el.classList.contains('used');
      const id = el.dataset.id || el.value;
      const lot = records.ing.get(id)?.lot;
      const usable = takeOut ? available(el.dataset.kind, id) : Boolean(lot && sourceAvailable(lot, madeDraft.src));
      must(el.disabled === !usable && (usable || !el.checked), `${id} ${takeOut ? 'take-out' : 'source picker'} differs from availability`);
    }
    const replacement = $('replace-clock');
    if (replacement) {
      const { old, kind } = madeDraft;
      const clock = dateSignal(old, kind === 'sauce' ? 'prepped' : 'ready');
      const storageEnded = kind !== 'sauce' && clock.remaining < 0 && !readyUseByExpired({ ...old, date: clock.date });
      const expected = storageEnded ? (old.storage === 'Freezer' ? 'past its freezer quality window' : 'past its fridge window') : leftText(clock.remaining);
      must(replacement.textContent === expected, `Replacement date shows ${replacement.textContent}, expected ${expected}`);
    }
  }
}

function installInvariantChecks() {
  const errors = [];
  // Native MessageChannel works even while Playwright controls the page's clock.
  const channel = new MessageChannel();
  const tasks = [];
  channel.port1.onmessage = () => tasks.shift()();
  const afterMacrotask = fn => {
    tasks.push(fn);
    channel.port2.postMessage(null);
  };
  const check = label => {
    try { window.checkInvariants(); }
    catch (error) { errors.push(`${label}: ${error.message}`); }
  };
  const observe = label => {
    check(label);
    afterMacrotask(() => check(`${label} after macrotask`));
  };
  // Enumerate real runtime keys, including computed keys and nested/direct calls to A.
  for (const [name, handler] of Object.entries(A)) {
    A[name] = function (...args) {
      try { return handler.apply(this, args); }
      finally { observe(name); }
    };
  }
  for (const type of ['click', 'input', 'keydown', 'submit']) {
    document.addEventListener(type, () => observe(type));
  }
  window.settleInvariantChecks = () => new Promise(resolve => afterMacrotask(resolve));
  window.observeInvariants = async label => {
    observe(label);
    await window.settleInvariantChecks();
  };
  window.finishInvariantJob = async () => {
    await window.settleInvariantChecks();
    check('end of job');
    return [...new Set(errors.splice(0))];
  };
}

// Runs in the page: contrast of every visible text node + tap-target sizes.
function measure() {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } } let bg = parse(getComputedStyle(document.body).backgroundColor); if (bg[3] < 1) bg = [255, 255, 255, 1]; for (let i = stack.length - 1; i >= 0; i--) bg = over(stack[i], bg); return bg; };
  const visible = el => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return false; if (e.hidden) return false; } const vw = innerWidth, vh = innerHeight; return r.bottom > 0 && r.top < vh * 6 && r.right > 0 && r.left < vw; };
  const sel = el => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '')) + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 28) + '"';
  const text = [];
  document.querySelectorAll('body *').forEach(el => {
    if (['SCRIPT', 'STYLE', 'svg', 'path', 'circle', 'rect'].includes(el.tagName)) return;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own || !visible(el)) return;
    const fg = parse(getComputedStyle(el).color); const bg = bgOf(el);
    text.push({ el: sel(el), ratio: +ratio(over(fg, bg), bg).toFixed(2) });
  });
  // Non-text UI (WCAG 1.4.11, 3:1): badge fill vs nav, checkbox outline, selected-chip fill vs what is
  // around it, control borders vs both the outside and the control's own fill, and the focus ring
  // (the --focus outline, drawn 2px outside every focusable element) vs the surface it lands on.
  const ui = [];
  const add = (kind, el, r) => ui.push({ kind, el: sel(el), ratio: +r.toFixed(2) });
  document.querySelectorAll('.badge, .check').forEach(el => {
    if (!visible(el)) return;
    const cs = getComputedStyle(el);
    const on = el.classList.contains('on');
    const fill = el.classList.contains('check') ? parse(on ? cs.backgroundColor : cs.borderTopColor) : parse(cs.backgroundColor);
    const around = bgOf(el.parentElement);
    add(el.classList.contains('check') ? 'checkbox' : 'badge', el, ratio(over(fill, around), around));
  });
  document.querySelectorAll('[aria-pressed="true"]').forEach(el => {
    if (!visible(el)) return;
    const fill = parse(getComputedStyle(el).backgroundColor); if (fill[3] === 0) return; // hearts: icon only
    const around = bgOf(el.parentElement);
    add('selected', el, ratio(over(fill, around), around));
  });
  document.querySelectorAll('input:not([type=checkbox]):not([type=hidden]), select, textarea, .stepper').forEach(el => {
    if (!visible(el)) return;
    const cs = getComputedStyle(el); const b = parse(cs.borderTopColor);
    const around = bgOf(el.parentElement), own = bgOf(el);
    add('border', el, Math.min(ratio(over(b, around), around), ratio(over(b, own), own)));
  });
  // --focus is read per element (custom properties inherit), so a surface that redefines it is honoured.
  document.querySelectorAll('button, input:not([type=hidden]), select, textarea, summary').forEach(el => {
    if (!visible(el)) return;
    const focus = parse(getComputedStyle(el).getPropertyValue('--focus').trim());
    const around = bgOf(el.parentElement);
    add('focus', el, ratio(over(focus, around), around));
  });
  const taps = [];
  document.querySelectorAll('button, a[href], input:not([type=checkbox]):not([type=hidden]), select, textarea, summary, label').forEach(el => {
    if (el.tagName === 'LABEL' && !el.querySelector('input[type=checkbox]')) return;
    if (el.tagName === 'BUTTON' && el.closest('label')) return;
    if (!visible(el)) return;
    const r = el.getBoundingClientRect();
    taps.push({ el: sel(el), w: Math.round(r.width), h: Math.round(r.height) });
  });
  return { text, ui, taps, scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth };
}

(async () => {
  const browser = await chromium.launch();
  const summary = [];
  for (const cfg of CONFIGS) {
    const ctx = await browser.newContext({ viewport: { width: cfg.w, height: cfg.h }, colorScheme: cfg.scheme, hasTouch: true, isMobile: true, deviceScaleFactor: cfg.shots ? 2 : 1 });
    const page = await ctx.newPage();
    const testTime = new Date();
    testTime.setHours(12, 0, 0, 0);
    await page.clock.install({ time: testTime });
    const errors = [], requests = [], jobs = [], m = { text: [], ui: [], taps: [] }, overflow = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (!r.url().startsWith('file:')) requests.push(r.url()); });
    await page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.abort());
    page.setDefaultTimeout(5000);
    const installChecks = async () => {
      await page.evaluate(`window.checkInvariants = ${checkInvariants.toString()}; (${installInvariantChecks.toString()})();`);
    };
    const reload = async () => { await page.reload(); await installChecks(); };
    await page.goto(URL);
    await installChecks();
    const btn = (name, exact = true) => page.getByRole('button', { name, exact });
    const nav = name => page.locator('nav').getByRole('button', { name: new RegExp('^' + name + '( \\d+)?$') });
    const sheet = page.locator('#sheet');
    const toastText = () => page.locator('#toast-msg').textContent();
    const shot = async n => { if (cfg.shots && SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
    const snap = async label => {
      const r = await page.evaluate(measure);
      r.text.forEach(t => m.text.push({ ...t, at: label }));
      r.ui.forEach(t => m.ui.push({ ...t, at: label }));
      r.taps.forEach(t => m.taps.push({ ...t, at: label }));
      if (r.scrollW > r.clientW) overflow.push(label + ' ' + r.scrollW + '>' + r.clientW);
    };
    const closeSheet = async () => { if (await sheet.evaluate(s => s.classList.contains('open'))) { await sheet.getByRole('button', { name: 'Close', exact: true }).click(); } };
    const checkAfterClock = label => page.evaluate(label => window.observeInvariants(label), label);
    const advanceClock = async (milliseconds, method = 'fastForward') => {
      await page.clock[method](milliseconds);
      await checkAfterClock('after controlled clock advance');
    };
    const setCalendarTime = async time => {
      await page.clock.setFixedTime(time);
      await page.evaluate(() => { commit(); refreshSheetDates?.(); });
      await checkAfterClock('after setting the calendar time');
    };
    const restoreClock = () => setCalendarTime(testTime);
    const flushTimers = async () => {
      await checkAfterClock('before draining timers');
      // Playwright 1.61 has no public pending-timer enumeration. Read its installed
      // clock's deadlines and use runFor to execute callbacks at each deadline.
      // The recurring midnight refresh is exercised by the explicit day advances.
      for (let i = 0; i < 100; i++) {
        const wait = await page.evaluate(() => {
          const clock = window.__pwClock.controller;
          const timers = [...clock._timers.values()].filter(timer => timer.func?.name !== 'refreshAtMidnight');
          if (!timers.length) return null;
          return Math.max(0, Math.ceil(Math.min(...timers.map(timer => timer.callAt)) - clock._now.ticks));
        });
        if (wait === null) return;
        await advanceClock(wait, 'runFor');
      }
      throw new Error('Page timers did not settle');
    };
    const job = async (name, taps, fn) => {
      let failure;
      try { await fn(); }
      catch (error) { failure = String(error).split('\n').slice(0, 3).join(' '); }
      try { await flushTimers(); }
      catch (error) { failure = [failure, String(error)].filter(Boolean).join(' | '); }
      const invariantErrors = await page.evaluate(() => window.finishInvariantJob());
      if (failure || invariantErrors.length) {
        const msg = [failure, ...invariantErrors.slice(0, 4)].filter(Boolean).join(' | ');
        jobs.push({ name, ok: false, err: msg });
        console.error(cfg.name, 'FAIL', name, msg);
        await closeSheet().catch(() => {});
        await page.evaluate(() => window.finishInvariantJob());
      } else {
        jobs.push({ name, ok: true, taps });
        console.error(cfg.name, 'PASS', name);
      }
    };
    const expectText = async (loc, re) => { const t = await loc.textContent(); if (!re.test(t)) throw new Error('expected ' + re + ' got "' + t.slice(0, 80) + '"'); };
    const reset = async () => { await page.getByRole('button', { name: 'Settings, sync and backups' }).click(); await btn(/Reset prototype data/, false).click(); };

    await snap('home'); await shot('proto-01-home');

    await job('1 What can I eat now', 1, async () => {
      const eat = page.locator('#eat-now').getByRole('button', { name: 'Eat 1', exact: false }).first();
      const id = await eat.getAttribute('data-id');
      const portions = () => page.evaluate(id => S.ready.find(lot => lot.id === id)?.portions ?? 0, id);
      const before = await portions();
      await eat.click();
      await expectText(page.locator('#toast-msg'), /Enjoy!/);
      if (before <= 0 || await portions() !== before - 1) throw new Error('Home Eat 1 did not consume exactly one portion');
      await snap('home+toast');
    });

    await job('2 Cook something quick (deducts amounts, never deletes untracked)', 4, async () => {
      await nav('Cook').click();
      await snap('cook-quick'); await shot('proto-02-cook-quick');
      await page.locator('#recipe-browser').getByRole('button', { name: /^Tuna Rice Bowl/ }).click();
      await snap('recipe-sheet'); await shot('proto-03-recipe-sheet');
      await btn('I cooked this').click();
      await expectText(sheet, /Canned tuna: use 1 can · 1 can left/);
      await expectText(sheet, /Cooked rice: use 1 cup · 2 cups left/);
      await expectText(sheet, /Amount not tracked[\s\S]*Cucumber: the recipe uses ½\. Used it all up\?/);
      await expectText(sheet, /Staples are never deducted: Soy sauce/);
      if (await sheet.getByRole('checkbox', { name: /Cucumber/ }).isChecked()) throw new Error('untracked Cucumber ticked by default');
      await snap('cooked-sheet'); await shot('proto-19-cooked-deduct');
      await btn('Save').click();
      await expectText(page.locator('#toast-msg'), /2 reduced/);
      await nav('Kitchen').click();
      await page.getByLabel('Search kitchen').fill('tuna');
      await expectText(page.locator('main'), /Canned tuna\s*1 can/);
      await page.getByLabel('Search kitchen').fill('cucumber');
      await expectText(page.locator('main'), /Cucumber\s*Amount not tracked/);
      await page.getByLabel('Search kitchen').fill('');
    });

    await job('3 Plan a meal-prep batch (from Home)', 4, async () => {
      await nav('Home').click();
      await page.getByRole('button', { name: /^Meal prep/ }).click();
      await btn('+ Add').click();
      const all = await sheet.locator('#pick-list [data-act="pick"]').count();
      await btn('Low effort only').click();
      const low = await sheet.locator('#pick-list [data-act="pick"]').count();
      if (!(low < all)) throw new Error('Low effort did not narrow: ' + low + '/' + all);
      await page.getByLabel('Search recipes to add').fill('adobo');
      if (await sheet.locator('#pick-list [data-act="pick"]').count() !== 1) throw new Error('search did not narrow to Adobo');
      await snap('picker'); await shot('proto-20-picker');
      await btn('View Chicken Adobo recipe').click();
      await expectText(page.locator('#sheet-title'), /Chicken Adobo/);
      await btn('‹ Back to the list').click();
      await sheet.getByRole('button', { name: /^Chicken Adobo/ }).click();
      await btn('Done').click();
      await expectText(page.locator('main'), /Chicken Adobo/);
      await snap('meal-prep'); await shot('proto-04-meal-prep');
      await btn('Start prep day').click();
      await expectText(page.locator('#prep-count'), /^0 of \d+ steps done$/);
      await sheet.getByRole('checkbox').first().check();
      await expectText(page.locator('#prep-count'), /^1 of \d+ steps done$/);
      await snap('prep-day'); await shot('proto-05-prep-day');
      await btn(/^Done: \d+ portions to Kitchen/, false).first().click();
      await expectText(sheet, /Its ingredients are deducted from what you have on hand/);
      await expectText(sheet, /Mung beans: use 250 g · 250 g left/);
      await snap('batch-done-sheet'); await shot('proto-23-batch-done');
      await btn('Prepped — add to Kitchen').click();
      await expectText(page.locator('#toast-msg'), /portions in Kitchen · \d+ reduced/);
      await closeSheet();
    });

    await job('4 I just shopped', 2, async () => {
      await nav('Shop').click();
      await expectText(page.locator('main'), /Pechay · 1 bunch[\s\S]*≈ ₱25/);
      await expectText(page.locator('main'), /About ₱\d+ for the \d+ items? with a price/);
      await snap('shop'); await shot('proto-06-shop');
      await btn('Bought Milk').click();
      await expectText(page.locator('#toast-msg'), /→ Kitchen/);
      await page.waitForFunction(() => !document.getElementById('toast').classList.contains('show'), null, { timeout: 8000 });
      await page.waitForTimeout(300); // let the fade finish so the screenshot is clean
      await page.getByText(/^Bought today \(1\)$/).click();
      await snap('bought-today'); await shot('proto-21-bought-today');
      await btn('Untick Milk').click();
      await expectText(page.locator('#toast-msg'), /Milk is back on your list/);
      await nav('Kitchen').click();
      await page.getByLabel('Search kitchen').fill('milk');
      await expectText(page.locator('main'), /No “milk” in your kitchen/);
      await page.getByLabel('Search kitchen').fill('');
      await nav('Shop').click();
      await btn('Bought Milk').click();
      await btn('Bought something else?').click();
      await page.getByLabel('One item per line. Amount and date are optional.').fill('Yogurt 2');
      await btn('Add to Kitchen').click();
      await expectText(page.locator('#toast-msg'), /1 item added/);
    });

    await job('5 We\'re out of X (egg ranks Eggs first)', 3, async () => {
      await nav('Home').click();
      await btn('We\'re out of…').click();
      await page.getByLabel('Find the item you ran out of').fill('egg');
      const first = await page.locator('#out-list .menu-row:not([hidden])').first().getAttribute('data-name');
      if (first !== 'Eggs') throw new Error('first match was ' + first);
      await snap('out-of'); await shot('proto-08-out-of');
      await page.locator('#out-list').getByRole('button', { name: /^Eggs/ }).click();
      await expectText(page.locator('#toast-msg'), /Out of Eggs · added to Shop/);
    });

    await job('6 Make a sauce / cooked prep-ahead', 4, async () => {
      await nav('Cook').click();
      await btn('Sauces & prep').click();
      await btn('Made a batch of Chili-Garlic Oil').click();
      await expectText(sheet, /never guesses one for a sauce/);
      await btn('Save to Kitchen').click();
      await expectText(page.locator('#toast-msg'), /saved to Kitchen › Prepped/);
      await btn('Prep-aheads ↓ (cooked rice, garlic…)').click();
      await btn('Made Boiled eggs').click();
      const in4 = await page.evaluate(() => { const t = new Date(); t.setDate(t.getDate() + 4); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); });
      await page.getByLabel('Use by (optional)').fill(in4);
      await snap('made-sheet'); await shot('proto-22-made-use-by');
      await btn('Save to Kitchen').click();
      await nav('Kitchen').click();
      await btn(/^Prepped/, false).click();
      const chili = await page.locator('main .row', { hasText: 'Chili-Garlic Oil' }).textContent();
      if (!/no use-by date/.test(chili) || /d left|Today|Expired/.test(chili)) throw new Error('sauce got an inferred date: ' + chili.replace(/\s+/g, ' '));
      await snap('kitchen-prepped'); await shot('proto-07-kitchen');
      await btn(/^Ready/, false).click();
      await expectText(page.locator('main .row', { hasText: 'Boiled eggs' }), /3d left/);
    });

    await job('7 Find a flavor', 1, async () => {
      await nav('Cook').click();
      await page.getByLabel('Search recipes and flavors').fill('chili');
      await expectText(page.locator('main'), /Flavors \(\d\)[\s\S]*Chili-Garlic Oil/);
      await snap('search'); await shot('proto-10-search');
      await page.getByLabel('Search recipes and flavors').fill('');
    });

    await job('8 Shop without a plan', 2, async () => {
      await nav('Shop').click();
      await btn('+ Cabbage').click();
      await expectText(page.locator('#toast-msg'), /Cabbage added to Shop/);
      if (await page.getByRole('button', { name: '+ Bread' }).count() > 1) throw new Error('duplicate Bread quick pick');
    });

    await reset();
    await job('9 Flavor authoring: add, edit, delete, undo, style filter, starters', 4, async () => {
      await nav('Cook').click();
      await btn('Sauces & prep').click();
      await snap('flavor-library'); await shot('proto-09-flavors');
      await btn('+ Add your own flavor').click();
      await btn('Save flavor').click();
      if (await page.locator('#fl-err').isHidden()) throw new Error('empty name accepted');
      await page.getByLabel('Name').fill('Peanut Sauce');
      await sheet.getByText('Chicken', { exact: true }).click();
      await page.getByLabel('Ingredients (one per line)').fill('Peanut butter\nSoy sauce\nCalamansi');
      await snap('flavor-editor'); await shot('proto-15-flavor-editor');
      await btn('Save flavor').click();
      await expectText(page.locator('#toast-msg'), /Peanut Sauce added/);
      await expectText(page.locator('#sheet-title'), /Peanut Sauce/);
      await snap('flavor-sheet');
      await btn('Edit').click();
      await page.getByLabel('Name').fill('Peanut-Calamansi Sauce');
      await btn('Save flavor').click();
      await expectText(page.locator('#sheet-title'), /Peanut-Calamansi Sauce/);
      await btn('Delete').click();
      await btn('Delete flavor').click();
      await expectText(page.locator('#toast-msg'), /deleted/);
      if (await page.locator('#flavor-library').getByText('Peanut-Calamansi Sauce').count()) throw new Error('still listed after delete');
      await page.locator('#toast-undo').click();
      await expectText(page.locator('#flavor-library'), /Peanut-Calamansi Sauce/);
      await page.locator('#flavor-library').getByRole('button', { name: 'Freezer-friendly', exact: true }).click();
      const rows = await page.locator('#flavor-library .row .row-meta').allTextContents();
      if (!rows.length || rows.some(t => !/Freezer-friendly/.test(t))) throw new Error('style filter leaked: ' + rows.join(' | '));
      await page.locator('#flavor-library').getByRole('button', { name: 'Any', exact: true }).first().click();
      // Starter prompt: delete a starter (Garlic Butter), then add the rest; deleted one stays out.
      await page.locator('#flavor-library').getByRole('button', { name: /^Garlic Butter/ }).click();
      await btn('Delete').click(); await btn('Delete flavor').click();
      const prompt = await page.locator('#starter-flavors').textContent();
      if (/Garlic Butter/.test(prompt)) throw new Error('deleted starter re-offered');
      await btn('Add them').click();
      if (await page.locator('#starter-flavors').count()) throw new Error('prompt did not retire');
      await expectText(page.locator('#flavor-library'), /Sweet Chili Glaze/);
    });

    await job('10 Favorites (none hidden by the mode)', 2, async () => {
      await btn('Quick cook').click();
      await btn('Favorite Garlic Fried Rice').click();
      await page.locator('#recipe-browser').getByRole('button', { name: /♥ Favorites/ }).click();
      const names = await page.locator('#recipe-browser .row-title').allTextContents();
      if (!names.includes('Garlic Fried Rice') || !names.includes('Tuna Rice Bowl') || names.includes('Eggplant Omelette')) throw new Error('favorites list: ' + names.join(', '));
      await expectText(page.locator('#fav-note'), /1 more favorite over 30 min: Chicken Adobo/);
      await snap('favorites'); await shot('proto-16-favorites');
      await btn('Show all 4 favorites').click();
      const all = await page.locator('#recipe-browser .row-title').allTextContents();
      if (all.length !== 4 || !all.includes('Chicken Adobo')) throw new Error('all favorites: ' + all.join(', '));
      await page.locator('#recipe-browser').getByRole('button', { name: /♥ Favorites/ }).click();
    });

    await job('11 Method chips (D-060) + filters', 2, async () => {
      await btn('Quick cook').click();
      for (const l of ['Lowest effort', 'Rice cooker', 'Oven', 'Air Fryer', 'Instant Pot', 'No-cook', 'Pan', 'Batch-friendly'])
        if (!(await page.locator('#recipe-browser').getByRole('button', { name: new RegExp('^' + l + ' \\d') }).isVisible())) throw new Error(l + ' chip not visible in Quick cook');
      await page.locator('#recipe-browser').getByRole('button', { name: /^Rice cooker 0/ }).click();
      await expectText(page.locator('#recipe-browser'), /No rice cooker recipes under 30 min yet — open a recipe, tick Rice cooker under Cooking method/);
      await shot('proto-17-method-empty');
      await btn('All recipes').click();
      if (await page.locator('#recipe-browser').getByRole('button', { name: /^All \d/ }).getAttribute('aria-pressed') !== 'true') throw new Error('method chip carried over between modes');
      await page.locator('#recipe-browser').getByRole('button', { name: /^Rice cooker 1/ }).click();
      await expectText(page.locator('#recipe-browser'), /Rice Cooker Chicken & Rice/);
      await page.locator('#recipe-browser').getByRole('button', { name: /^All \d/ }).click();
      await page.locator('#recipe-browser').getByRole('button', { name: /^Filters/ }).click();
      await sheet.getByRole('button', { name: /^Breakfast \d/ }).click();
      await sheet.getByRole('button', { name: /^High fiber/ }).click();
      await snap('filter-sheet'); await shot('proto-18-filters');
      await sheet.getByRole('button', { name: /^Show 1 recipe$/ }).click();
      await expectText(page.locator('#recipe-browser'), /Overnight Oats/);
      await btn('Remove filter Breakfast').click(); await btn('Remove filter High fiber (>5 g)').click();
      await snap('all-recipes');
    });

    await job('12 Undo restores only its own change', 3, async () => {
      await btn('Meal prep').click();
      await btn('Remove Mung Bean Stew from plan').click();
      await btn('More servings').first().click(); // Rice Cooker batch 4 → 5 (not undoable)
      await page.locator('#toast-undo').click();
      const t = await page.locator('main').textContent();
      if (!/Mung Bean Stew/.test(t)) throw new Error('batch not restored');
      const riceServ = await page.locator('[aria-label="Servings for Rice Cooker Chicken & Rice"] span').textContent();
      if (riceServ !== '5') throw new Error('later servings change was reverted: ' + riceServ);
    });

    await job('13 Serving scaler in recipe sheet', 2, async () => {
      await btn('All recipes').click();
      await page.locator('#recipe-browser').getByRole('button', { name: /^Chicken Adobo/ }).click();
      await sheet.getByRole('button', { name: 'More servings' }).click();
      await expectText(page.locator('#detail-ings'), /1¼ kg/);
      await expectText(page.locator('#detail-ings'), /to taste|1¼ tsp/);
      await closeSheet();
    });

    await job('14 Cook history (Settings › History)', 2, async () => {
      await page.getByRole('button', { name: 'Settings, sync and backups' }).click();
      await snap('settings'); await shot('proto-11-settings');
      await btn(/^Cook history/, false).click();
      await expectText(sheet, /Egg & Tomato Rice/);
      await closeSheet();
    });

    await job('15 Remove expired (Kitchen ⋯): confirm names each record, then Undo', 4, async () => {
      await nav('Kitchen').click();
      await btn('More kitchen tools').click();
      await btn(/^Remove expired \(1\)/, false).click();
      await expectText(sheet, /Remove expired food\?/);
      await expectText(page.locator('#expired-confirm'), /^Pechay — use-by \d+ \w+ \d{4}$/);
      if (!(await page.evaluate(() => S.ing.some(i => i.name === 'Pechay')))) throw new Error('removed before confirming');
      await snap('remove-expired-confirm'); await shot('proto-26-remove-expired-confirm');
      await btn('Remove 1').click();
      await expectText(page.locator('#toast-msg'), /Removed 1 expired item/);
      await page.locator('#toast-undo').click();
      await btn(/expired ·/, false).click();
      await expectText(page.locator('main'), /Pechay/);
      await snap('kitchen-review');
      await btn('Show all').click();
      await btn(/^Ingredients/, false).click();
      await snap('kitchen-ingredients');
    });

    await job('16 Shop "Not anymore?"', 3, async () => {
      await nav('Shop').click();
      await page.getByText(/Already in your kitchen/).click();
      await btn('Garlic: not anymore?').click();
      await btn('It\'s gone · add to list').click();
      await expectText(page.locator('#toast-msg'), /Garlic corrected · Garlic on your list/);
      await snap('shop-after');
    });

    await job('17 Keep an expired item (today only, date unchanged)', 2, async () => {
      await nav('Kitchen').click();
      await btn(/expired ·/, false).click();
      await expectText(page.locator('main'), /Pechay[\s\S]*past its printed use-by/);
      await btn('Keep Pechay').click();
      await expectText(page.locator('#toast-msg'), /Pechay kept for today · still not counted as stock/);
      if (await page.locator('main .row', { hasText: 'Pechay' }).count()) throw new Error('kept item still in review');
      await btn('Show all').click();
      await btn(/^Ingredients/, false).click();
      await expectText(page.locator('main .row', { hasText: 'Pechay' }), /Expired\s*Kept today/);
      await page.locator('#toast-undo').click();
    });

    await job('18 Matching (D-086): Eggs is not Egg noodles', 2, async () => {
      await nav('Cook').click();
      await btn('All recipes').click();
      await expectText(page.locator('#recipe-browser .row', { hasText: 'Stir-Fried Noodles' }), /Need 3: Egg noodles, Cabbage/);
      await page.locator('#recipe-browser').getByRole('button', { name: /^Stir-Fried Noodles/ }).click();
      await expectText(sheet, /You need: Egg noodles, Cabbage, Carrots/);
      await closeSheet();
    });

    await job('19 Homes: Something different, balance line, Clear all data', 3, async () => {
      await nav('Home').click();
      await expectText(page.locator('main'), /Something different/);
      await nav('Cook').click(); await btn('All recipes').click();
      await page.locator('#recipe-browser').getByRole('button', { name: /^Rice Cooker Chicken & Rice/ }).click();
      await expectText(page.locator('#balance-line'), /^Protein ✓ · Veg ✓ · Carb ✓$/);
      await closeSheet();
      await page.getByRole('button', { name: 'Settings, sync and backups' }).click();
      await expectText(sheet, /Clear all data/);
      await closeSheet();
    });

    // ── Repros for the semantic re-check (must-fix 1–3) and should-fixes ──
    await job('20 Keep never makes expired food available (Mung Bean Stew still needs Pechay)', 3, async () => {
      await nav('Kitchen').click();
      await btn(/expired ·/, false).click();
      await btn('Keep Pechay').click();
      await nav('Cook').click(); await btn('All recipes').click();
      await expectText(page.locator('#recipe-browser .row', { hasText: 'Mung Bean Stew' }), /Need \d: [^…]*Pechay/); // Garlic may also be out after job 16
      await page.locator('#recipe-browser').getByRole('button', { name: /^Mung Bean Stew/ }).click();
      await expectText(sheet, /You need: [^.]*Pechay/);
      await closeSheet();
      await nav('Shop').click();
      await expectText(page.locator('main'), /Pechay/);
      await nav('Kitchen').click(); // the Needs-attention filter resets on return
    });

    await job('21 Attention tiers: Use soon has no Still good; Check has Still good', 2, async () => {
      await nav('Kitchen').click();
      if (await btn('Show all').count()) await btn('Show all').click();
      await btn(/to check/, false).click();
      const chicken = page.locator('main .row', { hasText: 'Chicken thigh' });
      await expectText(chicken, /1d left/);
      if (await chicken.getByRole('button', { name: /still good|^Keep/i }).count()) throw new Error('use-soon row offers Keep/Still good');
      const radish = page.locator('main .row', { hasText: 'Radish' });
      await expectText(radish, /estimated window passed — check it/);
      if (await radish.getByRole('button', { name: 'Keep Radish' }).count()) throw new Error('check row says Keep');
      await snap('kitchen-review-tiers'); await shot('proto-24-attention-tiers');
      await nav('Cook').click(); await btn('All recipes').click();
      await expectText(page.locator('#recipe-browser .row', { hasText: 'Pork & Tamarind Sour Soup' }), /Check Radish first/);
      await nav('Kitchen').click(); // the review filter resets on return (job 29), so open it again
      await btn(/to check/, false).click();
      await btn('Radish is still good').click();
      await expectText(page.locator('#toast-msg'), /Radish marked still good for today · date unchanged/);
      if (await page.locator('main .row', { hasText: 'Radish' }).count()) throw new Error('still-good item still in review');
      if (!(await page.locator('main .row', { hasText: 'Chicken thigh' }).count())) throw new Error('use-soon row disappeared');
      await nav('Cook').click(); await btn('All recipes').click();
      const soup = await page.locator('#recipe-browser .row', { hasText: 'Pork & Tamarind Sour Soup' }).textContent();
      if (/Check Radish first/.test(soup)) throw new Error('check note survived Still good');
      await page.locator('#toast-undo').click();
      await nav('Kitchen').click(); // the Needs-attention filter resets on return
    });

    await job('22 Meal prep Done deducts like I cooked this (and Undo restores)', 3, async () => {
      await nav('Cook').click(); await btn('Meal prep').click();
      await btn('Start prep day').click();
      const idx = await page.evaluate(() => S.plan.findIndex(b => b.rid === 'r5'));
      await sheet.locator('[data-act="batch-done"]').nth(idx).click();
      await expectText(sheet, /Rice Cooker Chicken & Rice — \d+ servings goes into your Kitchen/);
      await expectText(sheet, /Chicken thigh: use [\d.½¼¾⅓⅔]+ kg · [\d.½¼¾⅓⅔]+ kg left/);
      await expectText(sheet, /Staples are never deducted: Rice/);
      await btn('Prepped — add to Kitchen').click();
      await expectText(page.locator('#toast-msg'), /Rice Cooker Chicken & Rice: \d+ portions in Kitchen · 1 reduced/);
      await closeSheet();
      await nav('Kitchen').click();
      await page.getByLabel('Search kitchen').fill('chicken thigh');
      const after = await page.locator('main .row', { hasText: 'Chicken thigh' }).textContent();
      if (/\b1 kg/.test(after)) throw new Error('chicken not deducted: ' + after.replace(/\s+/g, ' '));
      await page.locator('#toast-undo').click();
      await expectText(page.locator('main'), /Chicken thigh\s*1 kg/);
      await page.getByLabel('Search kitchen').fill('');
    });

    await job('23 Made it says what happens to the existing batch', 3, async () => {
      await nav('Cook').click(); await btn('Sauces & prep').click();
      await btn('Prep-aheads ↓ (cooked rice, garlic…)').click();
      await btn('Replace batch of Cooked rice').click();
      await expectText(page.locator('#replace-note'), /Replaces your [23] cups \(2d left\)/);
      await snap('made-replace'); await shot('proto-25-made-replace');
      await btn('Replace batch').click();
      await expectText(page.locator('#toast-msg'), /Replaced Cooked rice — 4 cups/); // portionsInitial, not what is left
      await page.locator('#toast-undo').click();
      await btn('Replace batch of Soy-Calamansi').click();
      await expectText(page.locator('#replace-note'), /Replaces your 4 portions \(5d left\)/);
      await closeSheet();
    });

    await job('24 Matcher is the app\'s, verbatim (incl. its Soy-Calamansi false positive)', 0, async () => {
      const got = await page.evaluate(() => [['Garlic cloves', 'Garlic'], ['Onion, chopped', 'Onion'], ['Bay leaves', 'Bay leaf'], ['Rice', 'Sticky rice'], ['Soy-Calamansi sauce', 'Soy sauce'], ['Eggs', 'Egg noodles'], ['Rice', 'Rice vinegar']]
        .map(([a, b]) => a + '|' + b + '=' + nameMatch(a, b)).join(' ') + ' ' + amtText(2, 'bunch') + '/' + amtText(1, 'bunches'));
      const want = 'Garlic cloves|Garlic=true Onion, chopped|Onion=true Bay leaves|Bay leaf=true Rice|Sticky rice=false Soy-Calamansi sauce|Soy sauce=true Eggs|Egg noodles=false Rice|Rice vinegar=false 2 bunches/1 bunch';
      if (got !== want) throw new Error(got);
    });

    // ── Repros for the open items from re-check 2 (each starts from fresh sample data) ──
    await job('25 Remove expired leaves safety-expired lots out (D-089) and re-checks on confirm', 0, async () => {
      await reset(); await closeSheet();
      await page.evaluate(() => commit(() => { S.ing.find(i => i.name === 'Chicken thigh').safety = true; }));
      await nav('Kitchen').click();
      await expectText(page.locator('main .alert'), /2 expired/);
      await btn('More kitchen tools').click();
      await expectText(sheet, /Remove expired \(1\)Pechay · 1 with a food safety warning: remove it one by one/);
      await btn(/^Remove expired \(1\)/, false).click();
      const list = await page.locator('#expired-confirm').textContent();
      if (/Chicken/.test(list) || !/Pechay/.test(list)) throw new Error('confirm list: ' + list);
      await expectText(sheet, /1 item with a food safety warning is not included either/);
      await btn('Remove 1').click();
      const left = await page.evaluate(() => S.ing.map(i => i.name).join(','));
      if (/Pechay/.test(left) || !/Chicken thigh/.test(left)) throw new Error('after remove: ' + left);
      await page.locator('#toast-undo').click();
      // Stale list: the expired set changes while the sheet is open → nothing is removed.
      await btn('More kitchen tools').click();
      await btn(/^Remove expired \(1\)/, false).click();
      await page.evaluate(() => {
        const pechay = S.ing.find(i => i.name === 'Pechay');
        commit(() => { pechay.keptOn = localISO(); });
      });
      await btn('Remove 1').click();
      await expectText(page.locator('#toast-msg'), /The expired list changed/);
      if (!(await page.evaluate(() => S.ing.some(i => i.name === 'Pechay')))) throw new Error('stale confirm removed Pechay');
      // The safety lot's own sheet: removed one by one, never offered for a recipe.
      await btn(/expired ·/, false).click();
      await expectText(page.locator('main .row', { hasText: 'Chicken thigh' }), /past its fridge safety limit/);
      await page.locator('main .row', { hasText: 'Chicken thigh' }).locator('.row-main').click();
      await expectText(sheet, /fridge safety limit[\s\S]*Remove expired never includes it/);
      if (await sheet.getByRole('button', { name: /^Cook with it/ }).count()) throw new Error('safety lot offers Cook with it');
      await closeSheet();
    });

    await job('26 Use-soon ready food offers Eat 1, not Cook', 1, async () => {
      await reset(); await closeSheet();
      await nav('Kitchen').click();
      await btn(/use soon/, false).click();
      const row = page.locator('main .row', { hasText: 'Leftover fried rice' });
      await expectText(row, /Ready food · 1 portion · Fridge/);
      if (await row.getByRole('button', { name: /^Cook/ }).count()) throw new Error('ready row offers Cook');
      await row.getByRole('button', { name: 'Eat 1 portion of Leftover fried rice' }).click();
      await expectText(page.locator('#toast-msg'), /That was the last of Leftover fried rice/);
      await page.locator('#toast-undo').click();
    });

    await job('27 Expired lot sheet never offers Cook with it', 2, async () => {
      await reset(); await closeSheet();
      await nav('Kitchen').click(); await btn(/^Ingredients/, false).click();
      await page.locator('main .row', { hasText: 'Pechay' }).locator('.row-main').click();
      await expectText(sheet, /never suggested for a recipe/);
      if (await sheet.getByRole('button', { name: /^Cook with it/ }).count()) throw new Error('expired Pechay offers Cook with it');
      await closeSheet();
      await page.locator('main .row', { hasText: 'Tofu' }).locator('.row-main').click();
      if (!(await sheet.getByRole('button', { name: /^Cook with it/ }).count())) throw new Error('Tofu lost Cook with it');
      await closeSheet();
    });

    await job('28 Made it defaults copy openPrepareFlavorDialog()', 0, async () => {
      await reset(); await closeSheet();
      await nav('Cook').click(); await btn('Sauces & prep').click();
      const opts = () => page.locator('#mstore option').allTextContents();
      await btn('Replace batch of Soy-Calamansi').click();
      await expectText(page.locator('#mq'), /^6$/); // portionsInitial 6, though 4 are left
      if ((await opts()).join() !== 'Fridge,Freezer') throw new Error('sauce places: ' + (await opts()));
      await closeSheet();
      await btn('Made a batch of Chili-Garlic Oil').click();
      await expectText(page.locator('#mq'), /^6$/);
      if ((await opts()).join() !== 'Fridge,Freezer') throw new Error('new sauce places: ' + (await opts()));
      await closeSheet();
      await btn('Prep-aheads ↓ (cooked rice, garlic…)').click();
      await btn('Made Fried garlic bits').click();
      await expectText(page.locator('#mq'), /^6$/);
      if ((await opts()).join() !== 'Fridge,Freezer') throw new Error('cooked prep-ahead places: ' + (await opts()));
      await closeSheet();
      await btn('Made Chopped onions').click();
      await btn(/Not from kitchen stock/, false).click();
      await expectText(page.locator('#mq'), /^6$/);
      if ((await opts()).join() !== 'Fridge,Freezer,Pantry') throw new Error('raw prep-ahead places: ' + (await opts()));
      await closeSheet();
    });

    await job('29 Nits: Replace batch label, Kitchen filter resets, no doubled "with"', 0, async () => {
      await reset(); await closeSheet();
      await nav('Cook').click(); await btn('Sauces & prep').click();
      await expectText(page.locator('#flavor-library .row', { hasText: 'Soy-Calamansi' }).locator('[data-act="made-sheet"]'), /^Replace batch$/);
      await expectText(page.locator('#flavor-library .row', { hasText: 'Chili-Garlic Oil' }).locator('[data-act="made-sheet"]'), /^Made it$/);
      await expectText(page.locator('#prep-aheads .row', { hasText: 'Cooked rice' }).locator('[data-act="made-sheet"]'), /^Replace batch$/);
      await nav('Kitchen').click();
      await btn(/use soon/, false).click();
      const labels = await page.locator('main [aria-label]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
      const bad = labels.filter(l => /\bwith (\w+(?: \w+)*) with \1\b/i.test(l) || /with Banana with Banana/.test(l));
      if (bad.length) throw new Error('doubled label: ' + bad.join(' | '));
      if (!labels.includes('Cook Overnight Oats with Banana')) throw new Error('Banana row label: ' + labels.filter(l => /Banana/.test(l)).join(' | '));
      await nav('Home').click(); await nav('Kitchen').click();
      if (await btn('Show all').count()) throw new Error('Needs-attention filter survived leaving Kitchen');
      if (!(await btn(/^Ready/, false).count())) throw new Error('Kitchen sections not shown on return');
      await nav('Home').click();
      await page.locator('main').getByRole('button', { name: /^Review \d/ }).click(); // a link that asks for the filter still sets it
      if (!(await btn('Show all').count())) throw new Error('Home › Review did not open the filter');
      await btn('Show all').click();
    });

    const openPrepAheads = async () => {
      await nav('Cook').click();
      await btn('Sauces & prep').click();
      await btn('Prep-aheads ↓ (cooked rice, garlic…)').click();
    };
    const kitchenRow = name => page.locator('main .row', { hasText: name });
    const localDate = days => page.evaluate(offset => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    }, days);
    const openMarinatedChicken = async () => {
      await btn('Made Marinated chicken').click();
      await btn(/^Chicken thigh.*Bought/, false).click();
    };

    await job('30 Prepared-raw pantry lots count as stock and show in attention', 0, async () => {
      await reset(); await openPrepAheads();
      if (!(await page.evaluate(() => haveLot('Minced garlic')?.prepared))) throw new Error('seeded minced garlic is missing from pantry stock');
      await btn('Made Chopped onions').click();
      await btn(/Not from kitchen stock/, false).click();
      await page.getByLabel('Use by (optional)').fill(await localDate(1));
      await btn('Save to Kitchen').click();
      await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
      await expectText(kitchenRow('Chopped onions'), /6 cups · Fridge\s*Prepped\s*1d left/);
      const counted = await page.evaluate(() => {
        const lot = S.ing.find(i => i.name === 'Chopped onions');
        return lot?.prepared && haveLot(lot.name) === lot && !S.prepped.some(p => p.name === lot.name);
      });
      if (!counted) throw new Error('chopped onions failed the pantry stock check');
      await btn(/use soon/, false).click();
      await expectText(kitchenRow('Chopped onions'), /Prepped ingredient/);
      await snap('prepared-raw-attention');
      await page.evaluate(() => { S.ing.find(i => i.name === 'Chopped onions').useBy = localISO(-1); render(); });
      await expectText(kitchenRow('Chopped onions'), /past its use-by/);
      if (await page.evaluate(() => haveLot('Chopped onions')?.name === 'Chopped onions')) throw new Error('expired prepared pantry lot still counts');
    });

    await job('31 Cooked prep-aheads land in Ready food with portions, a date and Eat 1', 0, async () => {
      await reset(); await openPrepAheads();
      await btn('Made Boiled eggs').click();
      await expectText(sheet, /Kitchen › Ready/);
      await page.getByLabel('Use by (optional)').fill(await localDate(1));
      await btn('Save to Kitchen').click();
      await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
      if (await kitchenRow('Boiled eggs').count()) throw new Error('cooked prep-ahead also in Prepped');
      await btn(/^Ready/, false).click();
      await expectText(kitchenRow('Boiled eggs'), /6 portions · Fridge\s*1d left/);
      await snap('cooked-prep-ahead-ready'); await shot('proto-27-cooked-prep-ahead');
      await btn(/use soon/, false).click();
      await kitchenRow('Boiled eggs').getByRole('button', { name: 'Eat 1 portion of Boiled eggs' }).click();
      await expectText(kitchenRow('Boiled eggs'), /5 portions/);
    });

    await job('32 Marinating raw chicken preserves its bought date and fridge clock', 0, async () => {
      await reset(); await openPrepAheads();
      await openMarinatedChicken();
      await page.getByLabel('How much? (kg)').fill('0.5');
      await page.getByLabel('Use by (optional)').fill(await localDate(10));
      await snap('made-raw-protein');
      await btn('Save to Kitchen').click();
      await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
      await expectText(kitchenRow('Marinated chicken'), /½ kg · Fridge\s*Prepped\s*1d left/);
      await kitchenRow('Marinated chicken').locator('.row-main').click();
      const bought = await localDate(-1);
      await expectText(sheet, new RegExp('Clock from the chicken bought ' + bought));
      await snap('prepared-raw-clock'); await shot('proto-28-prepared-raw-clock');
      const [source, result] = await page.evaluate(() => ['Chicken thigh', 'Marinated chicken'].map(name => S.ing.find(i => i.name === name)));
      if (source.amt !== 0.5 || result.purchaseDate !== source.purchaseDate || result.foodType !== source.foodType) {
        throw new Error('raw input amount or its original clock was lost');
      }
      await closeSheet();
    });

    await job('33 Made it Undo restores only its own writes in every path', 0, async () => {
      await reset(); await openPrepAheads();
      const stock = () => page.evaluate(() => JSON.stringify([S.ing, S.ready, S.prepped]));
      const before = await stock();
      const undoMade = async () => {
        if (await stock() === before) throw new Error('Made it did not change stock');
        await page.locator('#toast-undo').click();
        if (await stock() !== before) throw new Error('Made it Undo failed to restore the original stock');
      };
      for (const [label, save] of [
        ['Made a batch of Chili-Garlic Oil', 'Save to Kitchen'],
        ['Replace batch of Soy-Calamansi', 'Replace batch'],
        ['Made Boiled eggs', 'Save to Kitchen'],
        ['Replace batch of Cooked rice', 'Replace batch']
      ]) {
        await btn(label).click(); await btn(save).click(); await undoMade();
      }
      await openMarinatedChicken(); await btn('Save to Kitchen').click();
      if (await page.evaluate(() => S.ing.some(i => i.name === 'Chicken thigh'))) throw new Error('used-up raw lot was not removed');
      await undoMade();
      for (const [name, preparation, destination] of [
        ['Diced peppers', 'Prepped, still raw', 'Prepped'],
        ['Roast potatoes', 'Cooked, ready to eat', 'Ready']
      ]) {
        await btn('Made another prep-ahead').click();
        await page.getByLabel('What did you make?').fill(name);
        await btn('Continue').click();
        await snap('classify-prep-ahead');
        await btn(new RegExp('^' + preparation), false).click();
        if (destination === 'Prepped') await btn(/Not from kitchen stock/, false).click();
        await btn('Save to Kitchen').click();
        await expectText(page.locator('#toast-msg'), new RegExp(name + ' saved to Kitchen › ' + destination));
        await btn('Made another prep-ahead').click();
        await page.getByLabel('What did you make?').fill(name);
        await btn('Continue').click();
        if (destination === 'Prepped') {
          await expectText(sheet, /Raw input for Diced peppers/);
          await btn(/Not from kitchen stock/, false).click();
        }
        await expectText(sheet, new RegExp('Kitchen › ' + destination));
        await closeSheet();
        await undoMade();
      }
    });

    await job('34 Cooked prep-aheads use cooked dates and Ready storage limits', 0, async () => {
      await reset();
      for (const [storage, useBy, age, left, label] of [
        ['Fridge', 10, 0, 3, 'Made Boiled eggs'],
        ['Freezer', null, 0, 90, 'Replace batch of Boiled eggs'],
        ['Fridge', null, -2, 1, 'Replace batch of Boiled eggs'],
        ['Fridge', 0, 0, 0, 'Replace batch of Boiled eggs']
      ]) {
        await openPrepAheads();
        await btn(label).click();
        await page.getByLabel('Where is it?').selectOption(storage);
        if (age) await page.getByLabel('Cooked on').fill(await localDate(age));
        if (useBy != null) await page.getByLabel('Use by (optional)').fill(await localDate(useBy));
        await btn(label.startsWith('Made') ? 'Save to Kitchen' : 'Replace batch').click();
        await nav('Kitchen').click(); await btn(/^Ready/, false).click();
        await expectText(kitchenRow('Boiled eggs'), new RegExp(left ? '\\b' + left + 'd left' : 'Today'));
        const cookedDate = await page.evaluate(() => S.ready.find(m => m.name === 'Boiled eggs').cookedDate);
        if (cookedDate !== await localDate(age)) throw new Error('Ready record lost the cooked date');
        await snap('ready-cooked-date-' + storage + '-' + left);
      }
    });

    await job('35 Prepared-raw lots inherit stock clocks and deduct their sources with Undo', 0, async () => {
      await reset();
      const bought = await localDate(-3);
      await page.evaluate(date => {
        commit(() => kitchenRecord('Onion', { id: 'onion-lot', amt: 4, unit: 'pcs', storage: 'Fridge', purchaseDate: date, estimatedBy: localISO(1) }));
      }, bought);
      await openPrepAheads();
      await btn('Made Chopped onions').click();
      await btn(/^Onion.*Bought/, false).click();
      await page.getByLabel('How much? (pcs)').fill('2');
      await snap('prepared-raw-source-clock');
      await btn('Save to Kitchen').click();
      const onions = () => page.evaluate(() => S.ing.filter(i => i.id === 'onion-lot' || i.name === 'Chopped onions'));
      const [source, result] = await onions();
      if (source.amt !== 2 || result?.purchaseDate !== bought || result.estimatedBy !== source.estimatedBy) {
        throw new Error('the blank use-by lost the source clock or skipped deduction');
      }
      await btn('Undo').click();
      const restored = await onions();
      if (restored.length !== 1 || restored[0].amt !== 4) throw new Error('Undo did not restore the raw source');
      await page.evaluate(date => {
        commit(() => kitchenRecord('Onion', { id: 'second-onion', amt: 3, unit: 'pcs', storage: 'Fridge', purchaseDate: date, useBy: localISO(), printed: true }));
      }, await localDate(-1));
      const combinedStock = () => page.evaluate(() => JSON.stringify(S.ing));
      const before = await combinedStock();
      await btn('Made Chopped onions').click();
      for (const checkbox of await sheet.getByRole('checkbox', { name: /^Onion.*Bought/ }).all()) await checkbox.check();
      await snap('prepared-raw-source-selection');
      await btn('Use selected lots').click();
      await page.getByLabel(new RegExp('Amount from Onion bought ' + bought)).fill('1');
      await page.getByLabel('Use by (optional)').fill(await localDate(10));
      await btn('Save to Kitchen').click();
      const [partlyUsed, mixed] = await onions();
      if (partlyUsed.amt !== 3 || mixed?.purchaseDate !== bought || mixed.useBy !== await localDate(0) || !mixed.printed
          || await page.evaluate(() => S.ing.some(i => i.id === 'second-onion'))) {
        throw new Error('combined batch lost the oldest purchase date or earliest deadline, or skipped a deduction');
      }
      await btn('Undo').click();
      if (await combinedStock() !== before) throw new Error('Undo did not restore both raw sources');
      await page.evaluate(() => commit(() => {
        S.ing.splice(S.ing.findIndex(i => i.id === 'second-onion'), 1);
        Object.assign(S.ing.find(i => i.id === 'onion-lot'), { useBy: localISO(-1), printed: true });
      }));
      await btn('Made Chopped onions').click();
      if (await btn(/^Onion.*Bought/, false).isEnabled()) throw new Error('an expired source was selectable');
      await btn(/Not from kitchen stock/, false).click();
      await expectText(sheet, /new lot bought today/i);
      await btn('Save to Kitchen').click();
      const [expired, external] = await onions();
      if (expired.amt !== 4 || external?.purchaseDate !== await localDate(0)) throw new Error('the external lot touched stock or lost today’s date');
    });

    await job('36 Eating the last cooked rice refreshes the planned Shop list', 0, async () => {
      await reset();
      await page.evaluate(() => {
        S.ing.find(i => i.id === 'i20').level = 'Out';
        S.ready.find(m => m.name === 'Cooked rice').portions = 1;
        render();
      });
      await nav('Cook').click();
      await btn(/^Garlic Fried Rice/, false).click();
      await btn('Add to meal prep').click();
      await closeSheet();
      await nav('Shop').click();
      if (!(await btn('Bought Rice').count())) throw new Error('the raw Rice fixture was not on Shop');
      if (await btn('Bought Cooked rice').count()) throw new Error('Cooked rice was on Shop even with a portion left');
      await nav('Kitchen').click(); await btn(/^Ready/, false).click();
      await kitchenRow('Cooked rice').getByRole('button', { name: 'Eat some' }).click();
      await sheet.getByRole('button', { name: 'Used it up' }).click();
      await nav('Shop').click();
      await expectText(page.locator('main .row', { has: btn('Bought Cooked rice') }), /Garlic Fried Rice/);
      await snap('shop-last-cooked-rice');
      await btn('Undo').click();
      if (await btn('Bought Cooked rice').count()) throw new Error('Undo left Cooked rice on Shop');
    });

    await job('37 Inherited printed use-by expires across midnight', 0, async () => {
      await reset();
      const today = await localDate(0);
      await page.evaluate(useBy => {
        commit(() => kitchenRecord('Onion', { id: 'printed-onion', amt: 2, unit: 'pcs', storage: 'Fridge',
          purchaseDate: localISO(-1), useBy, printed: true }));
      }, today);
      await openPrepAheads();
      await btn('Made Chopped onions').click();
      await btn(/^Onion.*Bought/, false).click();
      await btn('Save to Kitchen').click();
      await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
      await expectText(kitchenRow('Chopped onions'), /Today/);
      try {
        await advanceClock(864e5);
        const { available, useBy } = await page.evaluate(() => ({
          available: haveLot('Chopped onions')?.name === 'Chopped onions',
          useBy: S.ing.find(i => i.name === 'Chopped onions').useBy
        }));
        if (available || useBy !== today) throw new Error('expired onions still count or lost their printed date');
        await expectText(kitchenRow('Chopped onions'), /Expired/);
        await snap('inherited-use-by-next-day');
      } finally {
        await restoreClock();
      }
    });

    await job('38 External marinated chicken keeps its fridge safety class', 0, async () => {
      await reset();
      for (const [offset, badge] of [[10, /2d left/], [0, /Today/]]) {
        await openPrepAheads();
        await btn('Made Marinated chicken').click();
        await btn(/Not from kitchen stock/, false).click();
        await page.getByLabel('Use by (optional)').fill(await localDate(offset));
        await btn('Save to Kitchen').click();
        await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
        await expectText(kitchenRow('Marinated chicken'), badge);
        const lot = await page.evaluate(() => S.ing.find(i => i.name === 'Marinated chicken'));
        if (lot.foodType !== 'poultry' || lot.purchaseDate !== await localDate(0)) {
          throw new Error('external chicken lost its class or bought date');
        }
        await btn('Undo').click();
      }
      for (const [name, foodType, limit] of [['Snapper', 'seafood', 2], ['Pork chops', 'whole-cut', 3], ['Ground beef', 'ground', 2]]) {
        await page.evaluate(({ name, foodType }) => {
          commit(() => kitchenRecord(name, { foodType, amt: 500, unit: 'g', storage: 'Fridge' }));
        }, { name, foodType });
        const prepared = 'Seasoned ' + name;
        await openPrepAheads();
        await btn('Made another prep-ahead').click();
        await page.getByLabel('What did you make?').fill(prepared);
        await btn('Continue').click();
        await btn(/^Prepped, still raw/, false).click();
        await sheet.getByRole('checkbox', { name: new RegExp('^' + name + '.*Bought') }).check();
        await btn('Use selected lots').click();
        await page.getByLabel('Use by (optional)').fill(await localDate(10));
        await btn('Save to Kitchen').click();
        await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
        await expectText(kitchenRow(prepared), new RegExp(limit + 'd left'));
      }
    });

    const addKitchen = async (line, { storage, expiry } = {}) => {
      await nav('Kitchen').click();
      await btn('+ Add').click();
      await page.getByLabel('One item per line. Amount and date are optional.').fill(line);
      if (storage || expiry) {
        await sheet.getByText('Storage and shared use-by', { exact: true }).click();
        if (storage) await sheet.getByLabel('Storage for all lines').selectOption(storage);
        if (expiry) await sheet.getByLabel('Printed use-by for lines without a date').fill(expiry);
      }
      await btn('Add to Kitchen').click();
    };
    await job('39 Source picker includes Chicken thigh added through Kitchen', 0, async () => {
      await reset();
      await addKitchen('Chicken thigh 500 g');
      await openPrepAheads();
      await btn('Made Marinated chicken').click();
      const added = sheet.getByRole('checkbox', { name: /^Chicken thigh.*500 g.*Bought/ });
      if (!(await added.count())) throw new Error('the lot added through Kitchen is missing from the picker');
      await added.check();
      await btn('Use selected lots').click();
      await page.getByLabel('How much? (g)').fill('200');
      await btn('Save to Kitchen').click();
      await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
      await expectText(kitchenRow('Marinated chicken'), /200 g.*2d left/s);
      const amounts = await page.evaluate(() => S.ing.filter(i => i.name === 'Chicken thigh').map(i => i.amt));
      if (String(amounts) !== '1,300') throw new Error('the wrong source lot was deducted');
    });

    const planRiceOrTofu = async (fixture, recipeName = /^Garlic Fried Rice/) => {
      await reset();
      await page.evaluate(fixture);
      await nav('Cook').click(); await btn('Quick cook').click();
      await btn(recipeName, false).click();
      await btn('Add to meal prep').click(); await closeSheet();
    };
    const riceStock = () => { S.ing.find(i => i.name === 'Rice').level = 'Out'; };
    const noRice = () => {
      S.ing.find(i => i.name === 'Rice').level = 'Out';
      S.ready.splice(S.ready.findIndex(m => m.name === 'Cooked rice'), 1);
    };
    const openReadyRice = async () => {
      await nav('Kitchen').click(); await btn(/^Ready/, false).click();
      await kitchenRow('Cooked rice').locator('.row-main').click();
    };
    await job('40 Stock actions and Undo immediately refresh planned Shop rows', 0, async () => {
      const cases = [
        ['Toss', riceStock, 'Cooked rice', true, async () => {
          await openReadyRice(); await btn('Toss it').click();
        }],
        ['Used it up', () => {
          S.ing.find(i => i.name === 'Rice').level = 'Out';
          S.ready.find(m => m.name === 'Cooked rice').portions = 1;
        }, 'Cooked rice', true, async () => {
          await openReadyRice();
          await sheet.getByRole('button', { name: 'Eat some' }).click();
          await sheet.getByRole('button', { name: 'Used it up' }).click();
        }],
        ['Kitchen Add', noRice, 'Cooked rice', false, async () => addKitchen('Rice 1 kg')],
        ['Bought', noRice, 'Cooked rice', false, async () => {
          await nav('Shop').click(); await btn('Bought Rice').click();
        }],
        ['Mark out', () => { S.ing.find(i => i.name === 'Garlic').level = 'Out'; }, 'Garlic', true, async () => {
          await nav('Kitchen').click(); await btn("We're out of…").click();
          await sheet.getByRole('button', { name: /^Minced garlic/ }).click();
        }],
        ['Use 1 sauce', () => {
          S.ing.find(i => i.name === 'Soy sauce').level = 'Out';
          S.prepped.find(p => p.ref === 'f1').qty = 1;
        }, 'Soy-Calamansi sauce', true, async () => {
          await nav('Kitchen').click(); await btn(/^Prepped/, false).click();
          await btn('Use 1 portion of Soy-Calamansi').click();
        }, /^Crispy Tofu, Soy-Calamansi/],
        ['Made it', noRice, 'Cooked rice', false, async () => {
          await openPrepAheads(); await btn('Made Cooked rice').click(); await btn('Save to Kitchen').click();
        }]
      ];
      const failures = [];
      for (const [label, fixture, item, appears, action, recipeName] of cases) {
        try {
          await planRiceOrTofu(fixture, recipeName);
          const row = btn('Bought ' + item);
          await nav('Shop').click();
          if (Boolean(await row.count()) === appears) throw new Error('unexpected starting Shop row for ' + item);
          await action();
          await nav('Shop').click();
          const updated = Boolean(await row.count()) === appears;
          await btn('Undo').click();
          if (Boolean(await row.count()) === appears) throw new Error('Undo did not restore Shop row for ' + item);
          if (!updated) throw new Error('stale Shop row for ' + item);
        } catch (e) {
          failures.push(label + ' — ' + String(e).split('\n')[0]);
          await closeSheet();
        }
      }
      if (failures.length) throw new Error(failures.join(' | '));
    });

    await job('41 Buying Cooked rice adds Ready food and leaves raw Rice Out', 0, async () => {
      await planRiceOrTofu(noRice);
      await nav('Shop').click(); await btn('Bought Cooked rice').click();
      const verify = () => page.evaluate(() => {
        const rice = S.ready.find(m => m.name === 'Cooked rice');
        return S.ing.find(i => i.name === 'Rice').level === 'Out'
          && rice?.cookedDate === localISO() && rice.portions === 2;
      });
      if (!(await verify())) throw new Error('Cooked rice check-off did not create its own Ready record');
      if (!(await btn('Bought Rice').count())) throw new Error('the raw Rice row was removed');
      await page.getByText(/^Bought today \(1\)$/).click();
      await btn('Untick Cooked rice').click();
      if (await verify() || !(await btn('Bought Cooked rice').count())) throw new Error('unticking did not reverse the Ready receipt');
      await btn('Bought Cooked rice').click();
      await nav('Kitchen').click(); await btn(/^Ready/, false).click();
      await expectText(kitchenRow('Cooked rice'), /2 cups · Fridge.*3d left/s);
      await btn('Undo').click();
      if (await kitchenRow('Cooked rice').count()) throw new Error('Undo left the purchase in Ready');
      await reset();
      await nav('Shop').click();
      await page.getByRole('textbox', { name: 'Add an item to the list' }).fill('Cooked rice');
      await btn('Add').click(); await btn('Bought Cooked rice').click();
      await btn('Save to Kitchen').click();
      await expectText(sheet.getByRole('alert'), /amount greater than zero/);
      await btn('More').click(); await btn('Save to Kitchen').click();
      const portions = await page.evaluate(() => S.ready.filter(m => m.name === 'Cooked rice').map(m => m.portions));
      if (String(portions) !== '3,1') throw new Error('the unknown purchase replaced the existing batch or invented a quantity');
    });

    await job('42 A typed fridge use-by can only shorten the cooked default', 0, async () => {
      await reset();
      for (const [offset, badge, label, save] of [
        [10, /3d left/, 'Made Boiled eggs', 'Save to Kitchen'],
        [1, /1d left/, 'Replace batch of Boiled eggs', 'Replace batch']
      ]) {
        await openPrepAheads(); await btn(label).click();
        await page.getByLabel('Use by (optional)').fill(await localDate(offset));
        await btn(save).click();
        await nav('Kitchen').click(); await btn(/^Ready/, false).click();
        await expectText(kitchenRow('Boiled eggs'), badge);
      }
    });

    // Extra screens for measurement only.
    await nav('Home').click(); await snap('home-final');
    if (cfg.name === '360x780 light') await shot('proto-12-home-360-light');
    await btn('We\'re out of…').click(); await snap('out-sheet-full'); await closeSheet();
    await nav('Cook').click(); await btn('Instant').click(); await snap('cook-instant');
    await nav('Kitchen').click(); await btn(/^Ready/, false).click(); await snap('kitchen-ready');
    // Class-level checks use the real handlers with small fixtures so each entry point can be audited.
    const relativeDateFields = state => {
      const found = [];
      const walk = (value, path) => {
        if (!value || typeof value !== 'object') return;
        for (const [key, child] of Object.entries(value)) {
          const field = path + '.' + key;
          // Bulk Add stores the catalog's fixed duration alongside its bought day.
          if (key === 'shelfLifeDays' && /^S\.(ing|ready)\.\d+$/.test(path) && Number.isInteger(child)) continue;
          if (/days|^(ago|kept|fridgeLife|freezerLife)$/i.test(key)) found.push(field);
          walk(child, field);
        }
      };
      walk(state, 'S');
      return found;
    };

    await job('43 Absolute clocks advance across midnight and Keep expires', 0, async () => {
      await page.clock.install({ time: testTime });
      await reload();
      const fields = relativeDateFields(await page.evaluate(() => S));
      if (fields.length) throw new Error('relative date fields on load: ' + fields.join(', '));
      await page.evaluate(() => {
        A.keep({ kind: 'ing', id: 'i2' });
        A.keep({ kind: 'ing', id: 'i13' });
        A.move({ id: 'm1' });
      });
      const freezer = await page.evaluate(() => {
        const m = S.ready.find(m => m.id === 'm1');
        return [m.cookedDate, dateSignal(m, 'ready').remaining];
      });
      if (freezer[0] !== await localDate(-2) || freezer[1] !== 88) throw new Error('move reset the cooked date or freezer clock');
      await page.evaluate(() => { A.move({ id: 'm1' }); go('kitchen'); });
      await expectText(kitchenRow('Leftover fried rice'), /1d left/);
      const clocks = () => page.evaluate(() => Object.fromEntries(['ing', 'ready', 'prepped'].flatMap(kind => S[kind].map(lot => {
        const { date, remaining } = dateSignal(lot, kind);
        return [lot.id, { date, remaining }];
      }))));
      const before = await clocks();
      await page.evaluate(() => readySheet('m1'));
      await expectText(sheet, /1d left/);
      const kept = () => page.evaluate(() => ({
        dates: ['i2', 'i13'].map(id => S.ing.find(i => i.id === id).keptOn),
        visible: attention().filter(x => ['i2', 'i13'].includes(x.id)).length
      }));
      const today = await localDate(0);
      const hidden = await kept();
      if (hidden.visible !== 0 || hidden.dates.some(date => date !== today)) throw new Error('Keep did not save today and hide both tiers');
      try {
        await advanceClock(2 * 864e5);
        const after = await clocks();
        for (const [id, clock] of Object.entries(before)) {
          const expected = clock.remaining == null ? null : clock.remaining - 2;
          if (after[id].date !== clock.date || after[id].remaining !== expected) throw new Error(id + ' did not age by two days');
        }
        if ((await kept()).visible !== 2) throw new Error('kept Expired and Check rows did not return');
        if (await kitchenRow('Leftover fried rice').count()) throw new Error('open Ready view still shows expired fried rice');
        await expectText(kitchenRow('Cooked rice'), /Today/);
        await expectText(sheet, /Expired/);
        if (await sheet.locator('[data-act="eat"]').count()) throw new Error('open Ready sheet still offers Eat 1');
        await closeSheet();
      } finally {
        await restoreClock();
      }
    });

    await job('44 Every stock, Shop and plan mutation refreshes Shop, including Undo', 0, async () => {
      const results = await page.evaluate(async names => {
        const input = (id, value) => { $(id).value = value; };
        const add = text => { A['add-sheet'](); input('add-lines', text); A['save-add'](); };
        const bought = id => A.bought({ id });
        const actions = {
          reset: () => { S.plan = []; A.reset(); },
          'flavor-save (new)': () => { A['flavor-edit']({}); input('fl-name', 'Test sauce'); A['flavor-save']({}); },
          'flavor-save (edit)': () => { A['flavor-edit']({ id: 'f1' }); input('fl-name', 'Test sauce'); A['flavor-save']({ id: 'f1' }); },
          'flavor-delete': () => A['flavor-delete']({ id: 'f1' }),
          'add-starters': () => A['add-starters'](),
          eat: () => A.eat({ id: 'm1' }),
          'save-ready-amount': () => {
            A['ready-amount']({ id: 'm4' }); input('ready-remaining', '2'); A['save-ready-amount']({ id: 'm4' });
          },
          move: () => A.move({ id: 'm1' }),
          toss: () => A.toss({ kind: 'ing', id: 'i1' }),
          keep: () => A.keep({ kind: 'ing', id: 'i2' }),
          'use-prepped': () => A['use-prepped']({ id: 'x1' }),
          level: () => A.level({ id: 'i24' }),
          'mark-out': () => A['mark-out']({ kind: 'ing', id: 'i1' }),
          'not-anymore-confirm': () => A['not-anymore-confirm']({ kind: 'ing', id: 'i1', name: 'Chicken thigh' }),
          'remove-expired-confirm': () => A['remove-expired-confirm']({ ids: 'ing:i2' }),
          'save-add': () => add('Pechay 2 bunches'),
          'save-leftover': () => { A['leftover-sheet'](); input('lo-name', 'Takeout'); A['save-leftover'](); },
          'save-cooked': () => { A['cooked-sheet']({ id: 'r5' }); $('left').textContent = '2'; A['save-cooked']({ id: 'r5' }); },
          'add-missing': () => A['add-missing']({ id: 'r14' }),
          'add-shop': () => A['add-shop']({ name: 'Test item' }),
          'plan-add': () => A['plan-add']({ id: 'r14' }),
          'pick (add)': () => { A.picker(); $('[unused]'); document.querySelector('#pick-list [data-act="pick"][data-id="r14"]').click(); },
          'pick (remove)': () => { A.picker(); document.querySelector('#pick-list [data-act="pick"][data-id="r4"]').click(); },
          serv: () => A.serv({ id: 'b1', d: '1' }),
          unplan: () => A.unplan({ id: 'b1' }),
          'prep-step': () => { A.prepday(); document.querySelector('[data-act="prep-step"]').click(); },
          'save-batch': () => { A['batch-done']({ id: 'b2' }); A['save-batch']({ id: 'b2' }); },
          'save-made (sauce)': () => { A['made-sheet']({ kind: 'sauce', id: 'f1' }); A['save-made'](); },
          'save-made (raw)': () => { A['made-sheet']({ id: 'p6' }); A['made-source']({ id: 'i1' }); A['save-made'](); },
          'save-made (cooked)': () => { A['made-sheet']({ id: 'p1' }); A['save-made'](); },
          bought: () => bought('s1'),
          'bought (plan)': () => bought(S.shop.find(s => s.name === 'Pechay').id),
          unbuy: () => { bought('s1'); A.unbuy({ id: S.bought[0].id }); },
          'unshop (manual)': () => A.unshop({ id: 's1' }),
          'unshop (plan)': () => A.unshop({ id: S.shop.find(s => s.src === 'plan').id }),
          restock: () => { S.ing.find(i => i.id === 'i24').level = 'Out'; A.restock(); },
          'clear-shop': () => A['clear-shop'](),
          submit: () => { go('shop'); input('shop-add', 'Test item'); document.querySelector('[data-form="add-item"]').requestSubmit(); }
        };
        const viewActions = {
          go: () => A.go({ tab: 'shop' }),
          mode: () => A.mode({ mode: 'all' }),
          'all-favs': () => A['all-favs'](),
          kseg: () => A.kseg({ seg: 'ready' }),
          kfilter: () => A.kfilter({ v: 'soon' }),
          ffilter: () => A.ffilter({ v: 'Chicken' }),
          sfilter: () => A.sfilter({ v: 'Fridge batch' }),
          'flavor-filters-clear': () => A['flavor-filters-clear'](),
          method: () => A.method({ v: 'oven' }),
          'fav-only': () => A['fav-only'](),
          rf: () => A.rf({ k: 'cat', v: 'Snack' }),
          'rf-clear': () => A['rf-clear']({ k: 'cat' }),
          'rf-reset': () => A['rf-reset'](),
          'rf-reset-sheet': () => A['rf-reset-sheet'](),
          'hide-starters': () => A['hide-starters'](),
          fav: () => A.fav({ id: 'r1' }),
          'cook-with': () => A['cook-with']({ name: 'Tofu' }),
          'show-picks': () => A['show-picks'](),
          ...(A['cook-query'] && { 'cook-query': () => A['cook-query']({}, { value: 'Tofu' }) }),
          ...(A['kitchen-query'] && { 'kitchen-query': () => A['kitchen-query']({}, { value: 'Tofu' }) }),
          ...(A.undo && { undo: () => { A['add-shop']({ name: 'Test item' }); $('toast-undo').click(); } })
        };
        const fixtures = { ...actions, ...viewActions };
        const covered = Object.keys(fixtures).filter(name => name !== 'submit').map(name => name.split(' (')[0]);
        if (A['shop-submit']) covered.push('shop-submit');
        for (const name of names) {
          if (!covered.includes(name)) throw new Error('Missing mutation fixture for ' + name);
        }
        const snapshot = rows => JSON.stringify(rows.map(({ id, ...row }) => row));
        const report = [];
        const check = action => {
          const shop = snapshot(S.shop);
          const expected = planShopRows();
          report.push({ action, equal: shop === snapshot(expected), state: clone(S) });
        };
        for (const [name, action] of Object.entries(fixtures)) {
          try {
            closeSheet();
            S = freshState();
            undoFn = null;
            commit();
            action();
            await window.settleInvariantChecks();
            check(name);
            if (undoFn) {
              $('toast-undo').click();
              await window.settleInvariantChecks();
              check(name + ' / Undo');
            }
          } catch (error) {
            report.push({ action: name, error: error.message });
          }
        }
        return report;
      }, commitHandlers());
      const stale = results.filter(x => !x.equal).map(x => x.action + (x.error ? ': ' + x.error : ''));
      if (stale.length) throw new Error('Shop differs from fresh recompute after: ' + stale.join(', '));
      const invalid = results.flatMap(x => relativeDateFields(x.state).map(field => x.action + ': ' + field));
      if (invalid.length) throw new Error('relative dates after mutation: ' + invalid.slice(0, 8).join(', '));
    });

    await job('45 Every entry point preserves preparation class, safety class and clock', 0, async () => {
      const failures = await page.evaluate(async () => {
        const errors = [];
        const resetSample = () => { closeSheet(); S = freshState(); commit(); };
        const must = (condition, text) => { if (!condition) throw new Error(text); };
        const run = async (label, test) => {
          try { resetSample(); test(); }
          catch (e) { errors.push(label + ': ' + e.message); }
          await window.settleInvariantChecks();
        };
        const check = (name, kind, preparation, foodType, remaining, options) => {
          const item = S[kind].filter(lot => lot.name === name).at(-1);
          must(item, name + ' missing from ' + kind);
          must(item.foodType === foodType, name + ' stored as ' + item.foodType + ', expected ' + foodType);
          if (kind === 'ready') must(item.cookedDate === localISO(), 'missing cookedDate');
          else if (kind === 'ing') {
            must(Boolean(item.prepared) === (preparation === 'prepared-raw'), 'wrong raw preparation state');
            must(item.purchaseDate === (options?.sourceAge ? localISO(options.sourceAge) : localISO()), 'wrong bought date');
          }
          if (typeof classifyFood === 'function') {
            const type = classifyFood(name, options);
            must(type.kind === kind && type.preparation === preparation && type.foodType === item.foodType, 'record differs from classifier');
            must(dateSignal(item, kind).remaining === remaining, 'wrong date limit');
          }
        };
        const purchases = [
          ['Chicken thigh', 'ing', 'raw', 'poultry', 2, 'g'],
          ['Pechay', 'ing', 'raw', undefined, 3, 'bunches'],
          ['Pork chops', 'ing', 'raw', 'whole-cut', 3, ''],
          ['Ground pork', 'ing', 'raw', 'ground', 2, ''],
          ['Marinated chicken', 'ing', 'prepared-raw', 'poultry', 2, 'g'],
          ['Cooked rice', 'ready', 'cooked', undefined, 3, 'cups']
        ];
        for (const entry of ['add-sheet', 'bought-other', 'bought']) {
          for (const [name, kind, prep, foodType, remaining, unit] of purchases) await run(entry + ' / ' + name, () => {
            // Force creation so a fresh clock can be checked independently of the merge rule.
            commit(() => {
              S[kind] = S[kind].filter(lot => lot.name !== name);
              if (entry === 'bought') S.shop.push({ id: 'test-purchase', name, src: 'manual', amt: 2, unit });
            });
            if (entry === 'bought') {
              A.bought({ id: 'test-purchase' });
            } else {
              A[entry]();
              $('add-lines').value = name + (unit ? ' 2 ' + unit : '');
              A['save-add']();
            }
            check(name, kind, prep, foodType, remaining);
          });
        }
        const made = id => A['made-sheet']({ id });
        await run('Made it / known prepared-raw', () => {
          made('p6'); A['made-source']({ id: 'i1' }); A['save-made']();
          check('Marinated chicken', 'ing', 'prepared-raw', 'poultry', 1, { sourceAge: -1 });
        });
        await run('Made it / known cooked', () => {
          made('p4'); A['save-made']();
          check('Boiled eggs', 'ready', 'cooked', undefined, 3);
        });
        await run('Made it / sauce', () => {
          A['made-sheet']({ kind: 'sauce', id: 'f1' }); $('muse').value = localISO(1); A['save-made']();
          check('Soy-Calamansi', 'prepped', 'prepared-raw', undefined, 1, { sauce: true });
        });
        const custom = (name, preparation) => {
          A['custom-prep'](); $('prep-name').value = name; A['prep-name'](); A['classify-prep']({ v: preparation });
        };
        for (const [source, type] of [['Chicken thigh', 'poultry'], ['Pechay', undefined], ['Tilapia', 'seafood'], ['Ground pork', 'ground'],
          ['Fresh sausage', 'raw-sausage'], ['Liver', 'variety'], ['Pork chops', 'whole-cut']]) {
          await run('Made another prep-ahead / ' + source, () => {
            commit(() => kitchenRecord(source, { id: 'source', amt: 4, unit: 'g', storage: 'Fridge', purchaseDate: localISO(-1) }));
            const name = 'Prepped ' + source;
            custom(name, 'prepared-raw'); A['made-source']({ id: 'source' }); A['save-made']();
            check(name, 'ing', 'prepared-raw', type, source === 'Liver' ? 0 : type === 'whole-cut' ? 2 : type ? 1 : null,
              { preparation: 'prepared-raw', foodType: type, sourceAge: -1 });
          });
          await run('Made another prep-ahead / expired ' + source, () => {
            commit(() => kitchenRecord(source, { id: 'source', amt: 4, unit: 'g', storage: 'Fridge', purchaseDate: localISO(-5),
              useBy: type ? undefined : localISO(-2) }));
            custom('Seasoned ' + source, 'prepared-raw');
            must(document.querySelector('.prep-source[value="source"]').disabled, 'expired source was selectable');
            A['made-source']({ id: 'source' });
            must(!$('mq-input-0'), 'expired source reached save form');
          });
        }
        await run('Made another prep-ahead / cooked', () => {
          custom('Test cooked batch', 'cooked'); A['save-made']();
          check('Test cooked batch', 'ready', 'cooked', undefined, 3, { preparation: 'cooked' });
        });
        for (const [rid, left] of [['r2', 2], ['r4', 4], ['r5', 3]]) {
          const r = recipe(rid);
          const checkCooked = () => check(r.name, 'ready', 'cooked', undefined, left, { preparation: 'cooked' });
          await run('I cooked this / ' + r.name, () => { A['cooked-sheet']({ id: rid }); $('left').textContent = '2'; A['save-cooked']({ id: rid }); checkCooked(); });
          await run('prep-day Done / ' + r.name, () => {
            commit(() => { S.plan.push({ id: 'test-batch', rid, servings: 2 }); });
            A['batch-done']({ id: 'test-batch' }); A['save-batch']({ id: 'test-batch' }); checkCooked();
          });
        }
        await run('Leftovers / freezer', () => {
          A['leftover-sheet'](); $('lo-name').value = 'Takeout'; $('lo-s').value = 'Freezer'; A['save-leftover']();
          check('Takeout', 'ready', 'cooked', undefined, 90, { preparation: 'cooked' });
        });
        return errors;
      });
      if (failures.length) throw new Error(failures.join(' | '));
    });

    await job('46 Expired ready food appears only in Review across suggestion surfaces', 0, async () => {
      const failures = await page.evaluate(() => {
        const errors = [];
        for (const storage of ['Fridge', 'Freezer']) {
          closeSheet();
          S = freshState();
          const expired = S.ready.find(m => m.id === 'm4');
          Object.assign(expired, { cookedDate: localISO(-100), storage, protein: 'Egg' });
          const fresh = S.ready.find(m => m.id === 'm2');
          const id = '[data-id="' + expired.id + '"]';
          const deny = (surface, scope, positive) => {
            if (!scope || scope.querySelector(id) || (positive && !scope.querySelector('[data-id="' + fresh.id + '"]'))) errors.push(storage + ' / ' + surface);
          };
          go('home'); deny('Home Ready to eat', $('eat-now'), true);
          go('cook', { mode: 'instant' });
          deny('Cook Heat & eat', [...document.querySelectorAll('main .card')].find(el => el.querySelector('h3')?.textContent === 'Heat & eat'), true);
          go('kitchen', { seg: 'ready' }); deny('Kitchen Ready', document.querySelector('main'), true);
          S.kq = 'Cooked rice'; render(); deny('Kitchen search', document.querySelector('main'));
          flavorSheet('f1');
          const pairing = $('sheet').querySelector('.status-box');
          if (!pairing || !pairing.textContent.includes(fresh.name) || pairing.textContent.includes(expired.name)) errors.push(storage + ' / flavor pairing');
          closeSheet();
          go('cook', { mode: 'flavors' });
          const prep = [...document.querySelectorAll('#prep-aheads .row')].find(el => el.textContent.includes('Cooked rice'));
          if (!prep || prep.textContent.includes('Ready:')) errors.push(storage + ' / prep-ahead stock hint');
          S.cq = 'Cooked rice'; render();
          const searchHint = [...document.querySelectorAll('main .row')].find(el => el.querySelector('.row-title')?.textContent === 'Cooked rice');
          if (!searchHint || searchHint.textContent.includes('Ready:')) errors.push(storage + ' / Cook search prep-ahead hint');
          if (haveLot('Cooked rice') === expired || cookPlan(recipe('r2'), 1).some(row => row.lot === expired)) errors.push(storage + ' / recipe stock and deduction');
          go('kitchen', { filter: 'soon' });
          if (!document.querySelector('main ' + id) || document.querySelector('main [data-act="eat"]' + id)) errors.push(storage + ' / Review row');
          readySheet(expired.id);
          if ($('sheet').querySelector('[data-act="eat"]')) errors.push(storage + ' / Review details');
        }
        return errors;
      });
      if (failures.length) throw new Error(failures.join(' | '));
    });

    await job('47 State writes must run inside commit', 0, async () => {
      const bypasses = mutationBypasses();
      if (bypasses.length) throw new Error(bypasses.length + ' bypasses: ' + bypasses.slice(0, 5).join(' | '));
    });

    await job('48 Ready list surfaces must use the availability helpers', 0, async () => {
      const bypasses = readyBypasses();
      if (bypasses.length) throw new Error(bypasses.join(' | '));
    });

    await job('49 Open take-out sheets and raw source picker refresh across midnight', 0, async () => {
      await page.clock.setSystemTime(testTime);
      await reload();
      const errors = [];
      for (const surface of ['I cooked this', 'Prep-day Done', 'Raw source picker', 'Single raw source']) {
        const control = await page.evaluate(surface => {
          closeSheet(); S = freshState();
          const main = S.ing.find(i => i.id === 'i1');
          main.useBy = localISO();
          main.printed = true;
          if (surface === 'Raw source picker') {
            S.ing.push({ ...main, id: 'still-good', useBy: localISO(2), purchaseDate: localISO() });
          }
          commit();
          if (surface === 'I cooked this') A['cooked-sheet']({ id: 'r5' });
          else if (surface === 'Prep-day Done') A['batch-done']({ id: 'b2' });
          else A['made-sheet']({ id: 'p6' });
          return surface === 'Single raw source' ? '[data-act="made-source"][data-id="i1"]'
            : surface === 'Raw source picker' ? '.prep-source[value="i1"]' : '.used[value="i1"]';
        }, surface);
        const before = await sheet.locator(control).evaluate(el => {
          if (el.type === 'checkbox') el.checked = true;
          return !el.disabled;
        });
        await advanceClock(864e5);
        const expired = await sheet.locator(control).evaluate(el => {
          const row = el.type === 'checkbox' ? el.closest('label') : el;
          return el.disabled && !el.checked && /Expired/.test(row.textContent);
        });
        if (!before || !expired) errors.push(surface + ' did not disable, untick and label the expired lot');
        if (surface === 'Raw source picker' && await sheet.locator('.prep-source[value="still-good"]').isDisabled()) {
          errors.push('still-available lot was disabled');
        }
      }
      if (errors.length) throw new Error(errors.join(' | '));
    });

    await job('50 Shop dismissals follow batches and We’re out writes before publication', 0, async () => {
      const errors = await page.evaluate(async () => {
        const errors = [];
        const must = (ok, message) => { if (!ok) errors.push(message); };
        const pechay = () => S.shop.find(row => row.src === 'plan' && row.name === 'Pechay');
        const reset = () => { closeSheet(); S = freshState(); undoFn = null; commit(); };
        reset();
        A.unshop({ id: pechay().id });
        must(!pechay(), 'dismiss did not cover both current batches');
        A.unplan({ id: 'b1' });
        must(S.skippedPlan.length === 1 && !pechay(), 'removing one batch did not clear only its dismissal');
        $('toast-undo').click();
        must(S.skippedPlan.length === 2 && !pechay(), 'undo did not restore that batch and its dismissal');
        A.unplan({ id: 'b1' });
        A['plan-add']({ id: 'r4' });
        must(pechay()?.amt === 1 && pechay()?.for.join() === 'Mung Bean Stew', 'new batch inherited old dismissal');
        A.unplan({ id: 'b2' });
        must(S.skippedPlan.length === 0, 'deleted batch left dismissals behind');
        await window.settleInvariantChecks();

        reset();
        const shop = S.shop;
        const arrayPush = shop.push;
        const arraySplice = shop.splice;
        let published = false;
        let lateWrite = false;
        shop.splice = function (...args) {
          if (args.length > 2) published = true;
          return arraySplice.apply(this, args);
        };
        shop.push = function (...args) {
          lateWrite ||= published;
          return arrayPush.apply(this, args);
        };
        A['mark-out']({ kind: 'ing', id: 'i10' }); // canned tuna has no plan row
        must(published && !lateWrite && shop.some(row => row.src === 'out' && row.name === 'Canned tuna'),
          'We’re out wrote the Shop row after publication');
        delete shop.push;
        delete shop.splice;
        $('toast-undo').click();
        must(S.ing.some(i => i.id === 'i10') && !S.shop.some(row => row.name === 'Canned tuna'), 'undo failed to restore stock and Shop');
        return errors;
      });
      if (errors.length) throw new Error(errors.join(' | '));
    });

    await job('51 Made it replaces expired batches in place', 0, async () => {
      const errors = await page.evaluate(async () => {
        const errors = [];
        const run = async (id, name, open) => {
          closeSheet(); S = freshState();
          const old = S.ready.find(m => m.id === id);
          old.useBy = localISO(-1);
          commit();
          open();
          if ($('sheet-title').textContent !== 'Replace ' + name + ' batch?') errors.push(name + ' did not offer Replace');
          A['save-made']();
          const records = S.ready.filter(m => m.name === name);
          if (records.length !== 1 || records[0].id !== id || !readyAvailable(records[0])) {
            errors.push(name + ' was not replaced in place');
          }
          await window.settleInvariantChecks();
        };
        await run('m4', 'Cooked rice', () => A['made-sheet']({ id: 'p1' }));
        await run('m3', 'Chicken Adobo', () => {
          A['custom-prep'](); $('prep-name').value = 'Chicken Adobo'; A['prep-name']();
        });
        return errors;
      });
      if (errors.length) throw new Error(errors.join(' | '));
    });

    await job('52 Chicken Adobo freezer life is 90 days', 0, async () => {
      const days = await page.evaluate(() => {
        closeSheet(); S = freshState(); commit();
        const before = dateSignal(S.ready.find(m => m.id === 'm3'), 'ready').remaining;
        A['cooked-sheet']({ id: 'r1' }); A['save-cooked']({ id: 'r1' });
        const cooked = S.ready.find(m => m.rid === 'r1' && m.id !== 'm3');
        A.move({ id: cooked.id });
        return [before, dateSignal(cooked, 'ready').remaining];
      });
      if (days.join() !== '80,90') throw new Error('expected sample/new batch to have 80/90 days left, got ' + days.join('/'));
    });

    await job('53 Manual leftovers record today and freezer use-by gets the right wording', 0, async () => {
      const observed = await page.evaluate(() => {
        closeSheet(); S = freshState(); commit();
        A['leftover-sheet']();
        const hasManualDates = Boolean(document.querySelector('#sheet input[type=date]'));
        $('lo-name').value = 'Test takeout'; A['save-leftover']();
        const loggedToday = S.ready.find(m => m.name === 'Test takeout').cookedDate === localISO();
        A['made-sheet']({ id: 'p1' });
        const hasMadeDates = Boolean($('mcooked') && $('muse'));
        closeSheet();
        S.ready.find(m => m.id === 'm3').useBy = localISO(-1);
        go('kitchen', { filter: 'soon' });
        const wording = [...document.querySelectorAll('#app .row')].find(row => row.textContent.includes('Chicken Adobo'))?.textContent;
        return { hasManualDates, loggedToday, hasMadeDates, wording };
      });
      const audit = fs.readFileSync(path.join(path.dirname(FILE), 'AUDIT.md'), 'utf8');
      const docs = /All \d+ jobs pass/.test(audit)
        && /Kitchen → Add leftovers\/takeout has no date inputs and records today/.test(audit);
      if (observed.hasManualDates || !observed.loggedToday || !observed.hasMadeDates ||
        !/past its use-by/.test(observed.wording) || !docs) {
        throw new Error('manual form, Review wording or AUDIT differs: ' + JSON.stringify({ ...observed, docs }));
      }
    });

    await job('54 Purchased ingredients use app shelf life and storage', 0, async () => {
      const failures = await page.evaluate(async () => {
        const failures = [];
        for (const entry of ['add-sheet', 'bought-other', 'bought']) {
          const expected = [['Pechay', 'Fridge', 3], ['Bacon', 'Fridge', 7], ['Mixed Berries', 'Freezer', 365]];
          closeSheet(); S = freshState();
          // These checks exercise creation. An existing Pechay lot would make the bare line a skip.
          S.ing = S.ing.filter(lot => !expected.some(([name]) => sameStockName(lot.name, name)));
          commit();
          if (entry === 'bought') {
            for (const [name] of expected) {
              S.shop.push({ id: 'test-purchase', name, src: 'manual', amt: 1, unit: 'g' });
              A.bought({ id: 'test-purchase' });
            }
          } else {
            A[entry]();
            $('add-lines').value = expected.map(([name]) => name).join('\n');
            A['save-add']();
          }
          for (const [name, storage, days] of expected) {
            const lot = S.ing.filter(lot => lot.name === name).at(-1);
            if (lot?.storage !== storage || lot.estimatedBy !== localISO(days) ||
                dateSignal(lot, 'ing').remaining !== days) {
              failures.push(entry + ' / ' + name + ': expected ' + storage + ' ' + days + ' days');
            }
          }
          await window.settleInvariantChecks();
        }
        return failures;
      });
      if (failures.length) throw new Error(failures.join(' | '));
    });

    await job('55 Cooked names use Ready clocks at every entry point', 0, async () => {
      const failures = await page.evaluate(async () => {
        const failures = [];
        const name = 'Chicken stew';
        const purchase = amt => {
          commit(() => { S.shop.push({ id: 'test-purchase', name, src: 'manual', amt, unit: '' }); });
          A.bought({ id: 'test-purchase' });
        };
        const actions = {
          'Kitchen Add': () => { A['add-sheet'](); $('add-lines').value = name; A['save-add'](); },
          'Bought something else': () => { A['bought-other'](); $('add-lines').value = name; A['save-add'](); },
          'Shop tick (measured)': () => purchase(2),
          'Shop tick (untracked)': () => { purchase(null); $('mq').textContent = '2'; A['save-made'](); },
          'Manual leftovers': () => { A['leftover-sheet'](); $('lo-name').value = name; A['save-leftover'](); },
          'Made another prep-ahead': () => {
            A['custom-prep'](); $('prep-name').value = name; A['prep-name']();
            A['classify-prep']({ v: 'cooked' }); A['save-made']();
          },
          'I cooked this': () => { A['cooked-sheet']({ id: 'r1' }); A['save-cooked']({ id: 'r1' }); },
          'Prep day Done': () => {
            commit(() => { S.plan.push({ id: 'test-batch', rid: 'r1', servings: 2 }); });
            A['batch-done']({ id: 'test-batch' }); A['save-batch']({ id: 'test-batch' });
          }
        };
        for (const [entry, action] of Object.entries(actions)) {
          try {
            closeSheet(); S = freshState(); commit();
            action();
            const recipeBatch = ['I cooked this', 'Prep day Done'].includes(entry);
            const dish = recipeBatch ? 'Chicken Adobo' : name;
            const ready = S.ready.filter(lot => lot.name === dish).at(-1);
            if (!ready || S.ing.some(lot => lot.name === dish)) throw new Error('missing Ready record or duplicated in Ingredients');
            const days = recipeBatch ? 4 : 3;
            if (ready.cookedDate !== localISO() || dateSignal(ready, 'ready').remaining !== days) {
              throw new Error('expected cooked today with a ' + days + '-day fridge window');
            }
          } catch (error) { failures.push(entry + ': ' + error.message); }
          await window.settleInvariantChecks();
        }
        const oldLot = { name, storage: 'Fridge', purchaseDate: localISO(-4) };
        if (!lotAvailable(oldLot) || lotAvailable({ ...oldLot, purchaseDate: localISO(-5) })) {
          failures.push('existing cooked pantry lot did not enforce its four-day limit');
        }
        return failures;
      });
      if (failures.length) throw new Error(failures.join(' | '));
    });

    await job('56 Only the stock factory creates pantry, Ready and sauce records', 0, async () => {
      const writes = stockFactoryBypasses();
      if (writes.length) throw new Error(writes.join(' | '));
    });

    await job('57 Made it replacement shows the actual recipe clock and expiry reason', 0, async () => {
      const visible = await page.evaluate(() => {
        closeSheet(); S = freshState();
        const old = S.ready.find(m => m.id === 'm3');
        old.storage = 'Fridge';
        old.cookedDate = localISO(-5);
        commit();
        A['custom-prep'](); $('prep-name').value = 'Chicken Adobo'; A['prep-name']();
        return { previous: $('replace-clock').textContent, replacement: $('muse-note').textContent };
      });
      if (!/past its fridge window/.test(visible.previous) || !/Fridge defaults to 4 days/.test(visible.replacement)) {
        throw new Error(JSON.stringify(visible));
      }
    });

    await job('58 Legacy cooked pantry lots with invalid bought dates are expired and unavailable', 0, async () => {
      const observed = await page.evaluate(() => [
        { purchaseDate: 'unknown' }, { purchaseDate: '2026-11-31' }, { purchaseDate: '' }, {}
      ].map(fields => {
        const lot = { name: 'Chicken stew', storage: 'Fridge', ...fields };
        const { signal, safety, remaining } = dateSignal(lot, 'ing');
        return { signal, safety, remaining, available: lotAvailable(lot) };
      }));
      if (observed.some(x => x.signal !== 'expired' || x.safety !== 'unknown-date' || x.remaining !== null || x.available)) {
        throw new Error(JSON.stringify(observed));
      }
    });

    await job('59 Free-typed Chicken wings get the poultry fridge limit', 0, async () => {
      await closeSheet(); await reset();
      await addKitchen('Chicken wings');
      await btn(/^Ingredients/, false).click();
      await expectText(kitchenRow('Chicken wings'), /2d left/);
      const observed = await page.evaluate(() => {
        const lot = S.ing.find(i => i.name === 'Chicken wings');
        if (!lot) return null;
        const clock = dateSignal(lot, 'ing');
        const aged = { ...lot, purchaseDate: localISO(-3) };
        return { foodType: lot.foodType, fridgeLimit: lot.fridgeLimit, remaining: clock.remaining,
          available: lotAvailable(lot), agedSafety: dateSignal(aged, 'ing').safety, agedAvailable: lotAvailable(aged) };
      });
      if (!observed || observed.foodType !== 'poultry' || observed.fridgeLimit !== 2 || observed.remaining !== 2 ||
          !observed.available || observed.agedSafety !== 'past-limit' || observed.agedAvailable) {
        throw new Error(JSON.stringify(observed));
      }
    });

    await job('60 An overdue condiment stays out of Review while a perishable gets checked', 0, async () => {
      await page.clock.install({ time: testTime });
      await reload();
      await addKitchen('Mayonnaise\nCucumber 1 pc');
      const cucumberId = await page.evaluate(() => S.ing.at(-1).id);
      await btn(/^Ingredients/, false).click();
      await advanceClock(181 * 864e5, 'runFor');
      await expectText(kitchenRow('Mayonnaise'), /Past its estimate/);
      await btn(/Review ›/, false).click();
      if (await kitchenRow('Mayonnaise').count()) throw new Error('Mayonnaise entered Review on an overdue estimate');
      const control = page.locator(`[data-review-row][data-lot-id="${cucumberId}"]`);
      await expectText(control, /Check it/);
      if (!(await control.getByRole('button', { name: 'Cucumber is still good' }).count()) ||
          !(await control.getByRole('button', { name: 'Toss Cucumber' }).count())) throw new Error('Perishable has no Still good or Toss action');
    });

    await job('61 Kitchen Add stores a valid exp date and quantity', 0, async () => {
      await reset();
      const useBy = await localDate(1);
      await addKitchen('Chicken thigh 1 kg exp:' + useBy);
      const added = await page.evaluate(() => S.ing.at(-1));
      if (added.name !== 'Chicken thigh' || added.amt !== 1 || added.unit !== 'kg' ||
          added.useBy !== useBy || !added.printed) throw new Error('Explicit use-by or quantity was lost');
      await btn(/^Ingredients/, false).click();
      await expectText(page.locator(`[data-lot-id="${added.id}"]`), /1d left/);
    });

    await job('62 Kitchen Add shows a past exp date as Expired in Review', 0, async () => {
      await reset();
      await addKitchen('Chicken thigh 1 kg exp:2020-01-01');
      const added = await page.evaluate(() => S.ing.at(-1));
      if (added.name !== 'Chicken thigh' || added.useBy !== '2020-01-01' || !added.printed) {
        throw new Error('Past use-by was not stored on the Chicken thigh lot');
      }
      await btn(/Review ›/, false).click();
      const row = page.locator(`[data-review-row][data-lot-id="${added.id}"]`);
      await expectText(row, /past its printed use-by.*Expired/s);
    });

    await job('63 Kitchen Add keeps rejected dates editable and adds valid lines', 0, async () => {
      await reset();
      const bad = 'Pechay exp:2026-02-31\nTofu 8/8/2026\nMilk May 5 12';
      const count = await page.evaluate(() => S.ing.length);
      await addKitchen(bad + '\nCucumber 1 pc');
      const error = sheet.getByRole('alert');
      await expectText(error, /invalid expiry date, not added.*is ambiguous.*outside the expected food-expiry range/s);
      if (await sheet.locator('#add-lines').inputValue() !== bad) throw new Error('Rejected lines are missing from the correction form');
      const after = await page.evaluate(() => [S.ing.length, S.ing.at(-1).name]);
      if (after[0] !== count + 1 || after[1] !== 'Cucumber') throw new Error('Bulk Add did not isolate the valid line');
    });

    await job('64 Kitchen Add accepts trailing Bulk Add dates and gives exp precedence', 0, async () => {
      await closeSheet(); await reset();
      const year = Number((await localDate(0)).slice(0, 4));
      await addKitchen([
        `Cucumber 1 pc August 8th, ${year}`,
        `Pechay 1 bunch 9 Aug ${String(year).slice(-2)}`,
        `Bacon, 1, kg, ${year}-08-10`,
        `Tofu 1 pc Aug 11 ${year} EXP:${year}-08-12`
      ].join('\n'));
      const dated = await page.evaluate(() => S.ing.slice(-4).map(lot => [lot.name, lot.useBy, lot.printed, lot.amt]));
      const expected = [['Cucumber', '08-08'], ['Pechay', '08-09'], ['Bacon', '08-10'], ['Tofu', '08-12']]
        .map(([name, date]) => [name, year + '-' + date, true, 1]);
      if (JSON.stringify(dated) !== JSON.stringify(expected)) throw new Error('Trailing expiry parsing differs: ' + JSON.stringify(dated));
    });

    await job('65 Kitchen Add follows Bulk Add names, quantities and expiry syntax', 0, async () => {
      await reset();
      await page.evaluate(() => commit(() => { S.ing = []; }));
      const lines = ['Formula 26 exp:2026-12-15', 'Chicken thigh 1 kg exp:2026-12-15', 'cucumber', 'Bacon exp:tomorrow'];
      const expected = await page.evaluate(lines => parseKitchenAddLines(lines).map(item =>
        [item.status, item.name, item.qty, item.unit || '', item.expiry || null]), lines);
      const pinned = [
        ['parsed', 'Formula 26', null, '', '2026-12-15'],
        ['parsed', 'Chicken thigh', 1, 'kg', '2026-12-15'],
        ['parsed', 'cucumber', null, '', null],
        ['parsed', 'Bacon exp:tomorrow', null, '', null]
      ];
      if (JSON.stringify(expected) !== JSON.stringify(pinned)) throw new Error('Bulk Add parser changed: ' + JSON.stringify(expected));
      const count = await page.evaluate(() => S.ing.length);
      await addKitchen(lines.join('\n'));
      const added = await page.evaluate(count => S.ing.slice(count).map(lot =>
        [lot.name, lot.amt, lot.unit, lot.useBy || null, lot.printed]), count);
      const want = expected.map(([, name, qty, unit, expiry]) =>
        [name, qty, name === 'cucumber' ? 'pieces' : unit, expiry, Boolean(expiry)]);
      if (JSON.stringify(added) !== JSON.stringify(want)) throw new Error('Kitchen Add differs from Bulk Add parsing: ' + JSON.stringify(added));
    });

    await job('66 Chicken Review leads with fridge safety and detail shows the printed use-by', 0, async () => {
      await page.clock.setFixedTime(new Date(2026, 10, 29, 12));
      try {
        await reload();
        await addKitchen('Chicken thigh 1 kg exp:2026-12-15');
        const id = await page.evaluate(() => S.ing.at(-1).id);
        await btn(/Review ›/, false).click();
        const row = page.locator(`[data-review-row][data-lot-id="${id}"]`);
        await expectText(row, /2d left/);
        await row.getByRole('button', { name: /^Chicken thigh/ }).click();
        await expectText(sheet, /Fridge safety window ends 1 Dec 2026\./);
        await expectText(sheet, /Printed use-by: 15 Dec 2026\./);
      } finally {
        await closeSheet();
        await restoreClock();
      }
    });

    await job('67 Kitchen Add save outcomes match app Bulk Add', 0, async () => {
      // Harvested from origin/main confirmBulkAdd() at f8fe25ad; see AUDIT §8.
      // Each step expects the entire ordered pantry snapshot, including untouched lots.
      const stock = (name, qty, unit, { storage = 'fridge', category = '', day = 29, shelf = 7,
        expiry = null, staple = null, level = null } = {}) => [
        name, qty, unit, storage, category, '2026-11-' + day, shelf, expiry, expiry ? 'expiry' : null, staple, level
      ];
      const zucchini = (qty, unit = 'pcs', opts) => stock('Zucchini', qty, unit, opts);
      const eggs = (qty, expiry = null) => stock('Eggs', qty, 'pcs', { category: 'Protein', shelf: 35, expiry, staple: false });
      const egg = (qty, expiry = null) => stock('Egg', qty, 'pc', { category: 'Protein', shelf: 3, expiry, staple: false });
      const pechay = (qty, opts) => stock('Pechay', qty, 'bunch', { category: 'Vegetable', shelf: 3, staple: false, ...opts });
      const pork = stock('Pork chops', 2, 'kg', { category: 'Protein', shelf: 3, staple: false });
      const itlog = stock('itlog', 3, 'pieces', { category: 'Protein', shelf: 3, staple: false });
      const garlic = level => stock('Garlic', null, 'g', { storage: 'counter', category: 'Vegetable', staple: true, level });
      const added = '1 item added.';
      const merged = '1 stock item updated.';
      const skipped = '1 already in pantry.';
      const dec3 = eggs(2, '2026-12-03'), dec5 = eggs(3, '2026-12-05');
      const inFreezer = { storage: 'freezer' };
      const cases = [
        ['repeat measured and quantity-less', [
          ['Zucchini 2 pcs', added, [zucchini(2)]],
          [{ text: 'Zucchini 3 pcs', day: 30 }, merged, [zucchini(5)]],
          ['Zucchini', skipped, [zucchini(5)]]
        ]],
        ['incompatible units and finding the right lot', [
          ['Zucchini 500 g', added, [zucchini(500, 'g')]],
          ['Zucchini 1 kg', added, [zucchini(500, 'g'), zucchini(1, 'kg')]],
          ['Zucchini 250 G', merged, [zucchini(750, 'g'), zucchini(1, 'kg')]]
        ]],
        ['different printed dates and finding an undated lot', [
          ['Eggs 2 pcs exp:2026-12-03', added, [dec3]],
          ['Eggs 3 pcs Dec 5 2026', added, [dec3, dec5]],
          ['Eggs 4 pcs', added, [dec3, dec5, eggs(4)]],
          ['Eggs 1 pcs', merged, [dec3, dec5, eggs(5)]],
          ['Eggs 6 pcs exp:2026-12-10', added, [dec3, dec5, eggs(5), eggs(6, '2026-12-10')]]
        ]],
        ['explicit storage differs but automatic storage can top up', [
          [{ text: 'Zucchini 2 pcs', ...inFreezer }, added, [zucchini(2, 'pcs', inFreezer)]],
          ['Zucchini 3 pcs', merged, [zucchini(5, 'pcs', inFreezer)]],
          [{ text: 'Zucchini 4 pcs', storage: 'fridge' }, added, [zucchini(5, 'pcs', inFreezer), zucchini(4)]],
          [{ text: 'Zucchini 1 pcs', storage: 'fridge' }, merged, [zucchini(5, 'pcs', inFreezer), zucchini(5)]]
        ]],
        ['case matches but a plural alias stays separate', [
          ['Eggs 2 pcs', added, [eggs(2)]],
          ['eGGS 3 pcs', merged, [eggs(5)]],
          ['Egg 1 pc', added, [eggs(5), egg(1)]]
        ]],
        ['untracked existing amount stays untracked', [
          ['Zucchini', added, [zucchini(null, '')]],
          ['Zucchini 2 pcs', added, [zucchini(null, ''), zucchini(2)]],
          ['Zucchini, 0, pcs', skipped, [zucchini(null, ''), zucchini(2)]]
        ]],
        ['blank unit adopts unit and rounds the sum', [
          // Re-review 11: the prototype applies two-decimal precision on creation too.
          ['Zucchini, 1.115', added, [zucchini(1.11, '')]],
          ['Zucchini 2.444 g', merged, [zucchini(3.55, 'g')]]
        ]],
        ['old estimate remains attached to the old row', [
          [{ text: 'Pechay 1 bunch', day: 20 }, added, [pechay(1, { day: 20 })]],
          ['Pechay 2 bunch', added, [pechay(1, { day: 20 }), pechay(2)]]
        ]],
        ['shared expiry is the weakest source', [
          [{ text: 'Pechay 1 bunch\nEggs 2 pcs Dec 5 2026\nEgg 1 pc Dec 5 2026 exp:2026-12-06', expiry: '2026-12-04' },
            '3 items added.', [pechay(1, { expiry: '2026-12-04' }), eggs(2, '2026-12-05'), egg(1, '2026-12-06')]]
        ]],
        ['catalog alias sets category, unit and staple', [
          ['Pork chops, 2', added, [pork]],
          ['itlog, 3', added, [pork, itlog]],
          ['Garlic', added, [pork, itlog, garlic(null)]],
          // AUDIT §10: the app tops up Out garlic in place. The prototype adds a Full lot.
          ['Garlic', added, [pork, itlog, garlic(null), garlic('full')]]
        ]],
        ['earlier lines in one submission participate in merges', [
          ['Zucchini 2 pcs\nZucchini 3 pcs\nZucchini', '1 item added · 1 stock item updated · 1 already in pantry.', [zucchini(5)]]
        ]]
      ];
      const snapshot = () => page.evaluate(() => S.ing.map(lot => [
        lot.name, lot.amt, lot.unit, { Fridge: 'fridge', Freezer: 'freezer', Pantry: 'counter' }[lot.storage],
        lot.category, lot.purchaseDate, lot.shelfLifeDays, lot.useBy, lot.printed ? 'expiry' : null,
        lot.staple, lot.level === 'Full' ? 'full' : null
      ]));
      const records = () => page.evaluate(() => S.ing);
      const setDay = day => setCalendarTime(new Date(2026, 10, day, 12));
      try {
        for (const [label, steps] of cases) {
          await setDay(29);
          await reset();
          await page.evaluate(() => commit(() => { S.ing = []; }));
          for (const [i, [step, expectedMessage, expectedRows]] of steps.entries()) {
            const context = label + ', submission ' + (i + 1);
            const { text, day = 29, ...options } = typeof step === 'string' ? { text: step } : step;
            await setDay(day);
            const before = await records();
            await addKitchen(text, options);
            if (await sheet.evaluate(el => el.classList.contains('open'))) throw new Error(context + ': valid line remained open');
            const message = await toastText();
            if (message !== expectedMessage) throw new Error(context + ': unexpected summary ' + message);
            const actualRows = await snapshot();
            if (JSON.stringify(actualRows) !== JSON.stringify(expectedRows)) {
              throw new Error(context + ': pantry was ' + JSON.stringify(actualRows) + ', expected ' + JSON.stringify(expectedRows));
            }
            const after = await records();
            if (message === skipped && JSON.stringify(after) !== JSON.stringify(before)) {
              throw new Error(context + ': skip changed a record');
            }
            if (message === merged && (after.length !== before.length || after.some((row, j) => row.id !== before[j].id))) {
              throw new Error(context + ': top-up changed row identity');
            }
            if (i === steps.length - 1 && message === merged) {
              await btn('Undo').click();
              if (JSON.stringify(await records()) !== JSON.stringify(before)) throw new Error(context + ': Undo did not restore the row');
            }
          }
        }
      } finally {
        await closeSheet();
        await reset();
        await restoreClock();
      }
    });

    await job('68 Repeat purchases obey their own clocks and preserve shown amounts', 0, async () => {
      await page.evaluate(async () => {
        const food = [
          { name: 'Cooked rice', kind: 'ready', storage: 'fridge', age: 4 },
          { name: 'Zucchini', kind: 'ing', storage: 'counter', age: 8 },
          { name: 'Chicken wings', kind: 'ing', storage: 'fridge', age: 3 }
        ];
        for (const { name, kind, storage, age } of food) {
          for (const expired of [false, true]) {
            for (const [unit, tracked] of [['servings', true], ['g', true], ['', true], ['', false]]) {
              const context = [name, expired ? 'past window' : 'fresh', unit || (tracked ? 'unitless' : 'untracked')].join(' / ');
              closeSheet();
              S = freshState();
              S.ing = [];
              S.ready = [];
              go('kitchen', { seg: kind });
              const add = qty => {
                A['add-sheet']();
                // Comma syntax supports both freeform units and quantities without a unit.
                $('add-lines').value = tracked ? [name, qty, unit].join(', ') : name;
                $('add-storage').value = storage;
                A['save-add']();
              };
              const verify = async (quantities, previousId) => {
                const lots = S[kind];
                if (lots.length !== quantities.length || lots[0].id !== previousId ||
                    lots.some((lot, i) => lot[amountKey(kind)] !== quantities[i] ||
                      (kind === 'ready' ? lot.portionUnit : lot.unit) !== unit)) {
                  throw new Error(context + ': unexpected lots ' + JSON.stringify(lots));
                }
                for (const [i, lot] of lots.entries()) {
                  const hiddenReady = kind === 'ready' && !readyAvailable(lot);
                  if (hiddenReady) go('kitchen', { filter: 'soon' });
                  const row = document.querySelector('main [data-lot-id="' + lot.id + '"]');
                  const amount = quantities[i];
                  const expected = amount == null ? (kind === 'ready' ? 'Amount untracked' : 'Amount not tracked')
                    : amount + (unit ? ' ' + unit : '');
                  const shown = row?.querySelector('[data-lot-amount]')?.textContent;
                  if (shown !== expected) throw new Error(context + ': shows "' + shown + '", expected "' + expected + '"');
                  if (hiddenReady) go('kitchen', { seg: kind });
                }
                await window.settleInvariantChecks();
              };
              add(2);
              const first = S[kind][0].id;
              await verify([tracked ? 2 : null], first);
              if (expired) {
                const lot = S[kind][0];
                lot[kind === 'ready' ? 'cookedDate' : 'purchaseDate'] = localISO(-age);
                if (lot.estimatedBy) lot.estimatedBy = shiftDate(lot.estimatedBy, -age);
                commit();
              }
              add(3);
              await verify(tracked ? (expired ? [2, 3] : [5]) : (expired ? [null, null] : [null]), first);
              const before = clone(S[kind]);
              add(4);
              await verify(tracked ? (expired ? [2, 7] : [9]) : (expired ? [null, null] : [null]), first);
              if (tracked) {
                A.undo();
                if (JSON.stringify(S[kind]) !== JSON.stringify(before)) throw new Error(context + ': Undo changed a lot');
              }
            }
          }
        }
      });
      await reset();
    });

    await job('69 Ready actions preserve measured, portion and untracked amounts through Undo', 0, async () => {
      await reset();
      await addKitchen('Cooked rice 500 g\nChicken stew, 2, servings\nLeftover curry, 1.25\nLeftover soup');
      await btn(/^Ready/, false).click();
      const rice = kitchenRow('Cooked rice').filter({ hasText: '500 g' });
      await rice.locator('.row-main').click();
      await expectText(sheet.locator('[data-lot-amount]'), /^500 g$/);
      await sheet.getByRole('button', { name: 'Eat some' }).click();
      const remaining = sheet.getByLabel('Amount left (g)');
      await snap('ready-amount');
      await btn('Save amount').click();
      await expectText(sheet.getByRole('alert'), /Enter an amount/);
      await remaining.fill('501');
      await btn('Save amount').click();
      await expectText(sheet.getByRole('alert'), /less than 500 g/);
      await remaining.fill('375.125');
      await btn('Save amount').click();
      await expectText(kitchenRow('Cooked rice').filter({ hasText: '375.13 g' }), /375\.13 g/);
      await expectText(page.locator('#toast-msg'), /375\.13 g left/);
      await btn('Undo').click();
      await expectText(rice, /500 g/);
      await rice.getByRole('button', { name: 'Eat some' }).click();
      await sheet.getByRole('button', { name: 'Used it up' }).click();
      if (await rice.count()) throw new Error('Used it up left the measured lot in Ready');
      await btn('Undo').click();
      await expectText(rice, /500 g/);

      const stew = kitchenRow('Chicken stew');
      await stew.getByRole('button', { name: 'Eat 1 portion of Chicken stew' }).click();
      await expectText(stew.locator('[data-lot-amount]'), /^1 servings$/);
      await btn('Undo').click();
      await expectText(stew.locator('[data-lot-amount]'), /^2 servings$/);
      const curry = kitchenRow('Leftover curry');
      await expectText(curry.locator('[data-lot-amount]'), /^1\.25$/);
      await curry.getByRole('button', { name: 'Eat some' }).click();
      await sheet.getByLabel('Amount left', { exact: true }).fill('0.25');
      await btn('Save amount').click();
      await expectText(curry.locator('[data-lot-amount]'), /^0\.25$/);
      const soup = kitchenRow('Leftover soup');
      await expectText(soup.locator('[data-lot-amount]'), /^Amount untracked$/);
      await soup.getByRole('button', { name: 'Used it up' }).click();
      await sheet.getByRole('button', { name: 'Used it up' }).click();
      if (await soup.count()) throw new Error('Used it up left the untracked lot in Ready');
      await btn('Undo').click();
      await expectText(soup.locator('[data-lot-amount]'), /^Amount untracked$/);
      await reset();
    });

    await job('70 A new purchase leaves past-use-by and unavailable lots intact', 0, async () => {
      const start = new Date(2026, 10, 29, 12);
      await setCalendarTime(start);
      await reset();
      try {
        await page.evaluate(() => commit(() => { S.ready = []; }));
        await addKitchen('Cooked rice 2 cups', { storage: 'fridge' });
        const riceLots = () => page.evaluate(() => S.ready.filter(lot => lot.name === 'Cooked rice'));
        const [oldRice] = await riceLots();
        await setCalendarTime(new Date(2026, 11, 3, 12));
        await checkAfterClock('four days after first rice purchase');
        await addKitchen('Cooked rice 3 cups', { storage: 'fridge' });
        const [past, fresh, extra] = await riceLots();
        if (JSON.stringify(past) !== JSON.stringify(oldRice) || fresh?.portions !== 3 ||
            fresh.portionUnit !== 'cups' || fresh.cookedDate !== '2026-12-03' || extra) {
          throw new Error('the day-four rice purchase did not get its own lot');
        }

        await page.evaluate(() => {
          closeSheet();
          S = freshState();
          S.ing = []; S.ready = []; S.shop = [];
          go('kitchen', { seg: 'ing' });
          const lots = commit(() => [
            kitchenRecord('Cooked rice', { amt: 2, unit: 'cups', storage: 'Freezer', useBy: localISO(-1), printed: true, shelfLifeDays: 7 }),
            kitchenRecord('Zucchini', { amt: 0, unit: 'g', storage: 'Fridge', purchase: true }),
            kitchenRecord('Chicken wings', { amt: 1, unit: 'kg', storage: 'Fridge', purchaseDate: localISO(-3) }),
            kitchenRecord('Garlic', { staple: true, level: 'Out' })
          ]);
          const original = JSON.stringify(lots);
          A['add-sheet']();
          $('add-lines').value = 'Cooked rice 1 cup\nZucchini 500 g';
          A['save-add']();
          if (S.ready.length !== 2 || S.ing.length !== 4 ||
              !S.ready.some(lot => lot !== lots[0] && lot.portions === 1) ||
              !S.ing.some(lot => lot !== lots[1] && lot.amt === 500)) {
            throw new Error('a past use-by or zero-amount lot absorbed a new purchase');
          }
          const buy = (name, amt, unit) => {
            commit(() => S.shop.push({ id: 'clock-check', name, src: 'manual', amt, unit }));
            A.bought({ id: 'clock-check' });
            if (S.bought.at(-1)?.receipt.mode !== 'created') throw new Error(name + ' purchase was merged from Shop');
          };
          buy('Chicken wings', 2, 'kg');
          buy('Garlic', null, '');
          if (!S.ing.some(lot => lot.name === 'Garlic' && lot.level === 'Full')) throw new Error('the new Garlic lot is unavailable');
          if (JSON.stringify(lots) !== original) throw new Error('a new purchase changed an unavailable lot');
        });
      } finally {
        await closeSheet();
        await reset();
        await restoreClock();
      }
    });

    await job('71 Storage clocks and actions agree across food classes and places', 0, async () => {
      await reset();
      await addKitchen('Cooked rice 500 g', { storage: 'counter' });
      const rice = await page.evaluate(() => S.ready.find(lot => lot.portions === 500));
      await page.evaluate(() => go('kitchen', { filter: 'soon' }));
      await page.locator(`[data-review-row][data-lot-id="${rice.id}"] .row-main`).click();
      await expectText(sheet, /Expired[\s\S]*Unsafe storage/);
      await closeSheet();
      await page.evaluate(async () => {
        const cases = [
          // Food class, place, clock, detail actions, age in days.
          ['ready', 'Fridge', '3d left', ['ready-amount', 'move:Freezer']],
          ['ready', 'Freezer', '90d left', ['ready-amount', 'move:Fridge']],
          ['ready', 'Pantry', 'Expired', []],
          ['ready', 'counter', 'Expired', []],
          ['ready', 'Fridge', 'Expired', [], 4],
          ['ready', 'Freezer', '86d left', ['ready-amount'], 4],
          ['ready', 'Freezer', 'Check it', [], 91],
          ['pantry', 'Fridge', '14d left', ['cook-with']],
          ['pantry', 'Freezer', '14d left', ['cook-with']],
          ['pantry', 'Pantry', '14d left', ['cook-with']],
          ['pantry', 'counter', '14d left', ['cook-with']],
          ['safety', 'Fridge', '2d left', ['cook-with']],
          ['safety', 'Freezer', '14d left', ['cook-with']],
          ['safety', 'Pantry', 'Expired', []],
          ['safety', 'counter', 'Expired', []]
        ];
        for (const [group, storage, badge, actions, age = 0] of cases) {
          const kind = group === 'ready' ? 'ready' : 'ing';
          const name = { ready: 'Cooked rice', pantry: 'Zucchini', safety: 'Chicken wings' }[group];
          S = freshState(); S.ready = []; S.ing = [];
          const lot = commit(() => kitchenRecord(name, {
            storage, amt: 500, unit: 'g', cookedDate: localISO(-age), purchaseDate: localISO(-age),
            ...(kind === 'ing' && { estimatedBy: localISO(14) })
          }));
          const unavailable = ['Expired', 'Check it'].includes(badge);
          const review = unavailable && (kind === 'ready' || badge === 'Expired');
          go('kitchen', review ? { filter: 'soon' } : { seg: kind });
          const row = document.querySelector(`main [data-lot-id="${lot.id}"]`);
          const clockText = el => el?.querySelector('[data-date-id]')?.textContent.trim();
          const context = `${group}/${storage} at day ${age}`;
          if (clockText(row) !== badge) {
            throw new Error(`${context}: card clock is ${clockText(row)}, expected ${badge}; rendered ${row?.textContent ?? $('app').textContent.slice(0, 300)}`);
          }
          row.querySelector('.row-main').click();
          if (clockText($('sheet')) !== badge) throw new Error(`${context}: detail clock disagrees with card`);
          const buttons = [...$('sheet').querySelectorAll('[data-act="eat"], [data-act="ready-amount"], [data-act="move"], [data-act="cook-with"]')];
          const shown = buttons.map(b => b.dataset.act === 'move'
            ? (b.textContent.includes('Thaw') ? 'move:Fridge' : 'move:Freezer') : b.dataset.act);
          if (shown.join() !== actions.join()) throw new Error(`${context}: actions ${shown}, expected ${actions}`);
          if (kind === 'ready' && !actions.some(action => action.startsWith('move'))) {
            A.move({ id: lot.id });
            if (lot.storage !== storage) throw new Error(`${context}: a direct move changed storage`);
          }
          await window.settleInvariantChecks();
          closeSheet();
        }
      });
      await reset();
    });

    await job('72 Restock follows all lots of the item after purchase and Undo', 0, async () => {
      await reset();
      await nav('Kitchen').click();
      await btn(/^Ingredients/, false).click();
      await btn('Garlic stock: Full. Tap to change').click();
      await btn('Garlic stock: Low. Tap to change').click();
      await nav('Shop').click();
      await btn('Bought Garlic').click();
      if (await btn('Bought Garlic').count() || await page.locator('[data-act="restock"]', { hasText: 'Garlic' }).count()) {
        throw new Error('Bought Garlic appeared as still needing restock');
      }
      await btn('Undo').click();
      if (!(await btn('Bought Garlic').count())) throw new Error('Undo did not restore Garlic’s restock row');

      await page.evaluate(async () => {
        for (const [staple, name, lots] of [
          [true, 'Garlic', [[{ level: 'Out' }, false], [{ level: 'Low' }, true], [{ level: 'Full' }, true],
            [{ amt: 2, staple: false }, true], [{ level: 'Full', foodType: 'poultry', purchaseDate: localISO(-3), storage: 'Fridge' }, false]]],
          [false, 'Zucchini', [[{ amt: 0 }, false], [{ amt: 0.1 }, true], [{ amt: null }, true],
            [{ amt: 2, useBy: localISO(-1), printed: true }, false]]]
        ]) {
          for (const [options, available] of lots) {
            closeSheet(); S = freshState(); S.ing = []; S.plan = []; S.shop = [];
            const primary = commit(() => kitchenRecord(name, { staple, level: 'Full', amt: 1 }));
            go('shop');
            A['mark-out']({ kind: 'ing', id: primary.id });
            const pending = () => S.shop.filter(row => sameStockName(row.name, name) && ['low', 'out'].includes(row.src));
            if (pending().length !== 1) throw new Error(name + ': no restock after marking the last lot Out');
            commit(() => kitchenRecord(name.toUpperCase(), { staple, ...options }));
            if (pending().length !== Number(!available)) throw new Error(name + ': restock row disagrees with ' + JSON.stringify(options));
            if (available && staple && primary.level !== 'Out') throw new Error(name + ': the old Out lot was overwritten');
            if (pending().length) A.unshop({ id: pending()[0].id });
            const banner = document.querySelector('main [data-act="restock"] b');
            if (Boolean(banner && sameStockName(banner.textContent, name)) !== (staple && !available)) {
              throw new Error(name + ': restock banner disagrees with ' + JSON.stringify(options));
            }
            A.restock();
            if (pending().length !== Number(staple && !available)) throw new Error(name + ': restock action disagrees with banner');
            await window.settleInvariantChecks();
          }
        }
      });
      await reset();
    });

    await job('73 Fractional writes and consumes display the saved quantity', 0, async () => {
      await reset();
      await addKitchen('Chicken stew, 1.1, servings\nLeftover curry, 2.02, servings\nLeftover soup, 1.555, servings\nZucchini 0.1 kg\nZucchini 0.2 kg\nZucchini 0.001 kg\nCabbage 1.234 kg');
      for (const [name, before, after] of [
        ['Chicken stew', '1.1', '0.1'], ['Leftover curry', '2.02', '1.02'], ['Leftover soup', '1.55', '0.55']
      ]) {
        const row = kitchenRow(name);
        const check = async quantity => {
          if (await row.locator('[data-lot-amount]').textContent() !== `${quantity} servings` ||
              await page.evaluate(name => S.ready.find(lot => lot.name === name).portions, name) !== Number(quantity)) {
            throw new Error(`${name}: expected ${quantity} servings in storage and on the card`);
          }
        };
        await check(before);
        await row.getByRole('button', { name: `Eat 1 portion of ${name}` }).click();
        await check(after);
        await btn('Undo').click();
        await check(before);
      }
      await btn(/^Ingredients/, false).click();
      await expectText(kitchenRow('Zucchini').locator('[data-lot-amount]'), /^0\.3 kg$/);
      await expectText(kitchenRow('Cabbage').locator('[data-lot-amount]'), /^1\.23 kg$/);
      await reset();
    });

    await job('74 Ready move previews effective destination deadline with printed caps and Undo', 0, async () => {
      await reset();
      await page.evaluate(async () => {
        for (const storage of ['Fridge', 'Freezer']) for (const cap of [null, -1, 0, 1, 3, 10, 100]) {
          closeSheet(); S = freshState(); S.ready = []; S.ing = [];
          const lot = commit(() => kitchenRecord('Cooked rice', { amt: 2, unit: 'servings', storage,
            cookedDate: localISO(), ...(cap != null && { useBy: localISO(cap), printed: true }) }));
          go('kitchen'); readySheet(lot.id);
          const before = JSON.stringify(lot), clock = dateSignal(lot, 'ready');
          const move = $('sheet').querySelector('[data-act="move"]');
          if (cap === -1) { if (move) throw new Error('expired cap offered move'); closeSheet(); continue; }
          if (!move) throw new Error('missing valid move');
          const expected = earliestDate([lot.useBy, shiftDate(lot.cookedDate, readyStorageLimit(lot, clock.moveTo))]);
          const copy = move.querySelector('small').textContent;
          if (!copy.includes(formatDate(expected))) throw new Error(storage + '/' + cap + ': copy omits effective deadline: ' + copy);
          if (expected <= clock.date && /longer|extra|more time/i.test(copy)) throw new Error('move promises added time');
          A.move({ id: lot.id });
          if (lot.storage !== clock.moveTo || dateSignal(lot, 'ready').date !== expected) throw new Error('move disagrees with preview');
          A.undo(); if (JSON.stringify(lot) !== before) throw new Error('move Undo lost clock');
          closeSheet(); await window.settleInvariantChecks();
        }
      });
      await reset();
    });

    await job('75 Staple hard dates gate stock restock and purchase with advisory siblings and Undo', 0, async () => {
      await reset();
      await page.evaluate(async () => {
        for (const name of ['Garlic', 'Cooking oil']) for (const level of ['Full', 'Low', 'Out'])
          for (const dateType of ['useBy', 'bestBefore', 'estimatedBy']) for (const offset of [-1, 0, 1]) {
            closeSheet(); S = freshState(); S.ing = []; S.ready = []; S.prepped = []; S.shop = []; S.plan = [];
            const lot = commit(() => kitchenRecord(name, { staple: true, level, amt: 1, unit: 'kg',
              [dateType]: localISO(offset), printed: dateType !== 'estimatedBy' }));
            const available = level !== 'Out' && !(dateType === 'useBy' && offset < 0), before = JSON.stringify(lot);
            if (lotAvailable(lot) !== available || hasStock(name) !== available) throw new Error(name + '/' + level + '/' + dateType + '/' + offset + ': wrong availability');
            if (restockNames().includes(name) === available) throw new Error('restock disagrees with availability');
            tx(); commit(() => stockPurchased({ name, amt: 1, unit: 'kg' }, {}, true)); done('Purchase saved');
            if (!available && (JSON.stringify(lot) !== before || S.ing.length !== 2)) throw new Error('purchase merged into unavailable staple');
            A.undo(); if (S.ing.length !== 1 || JSON.stringify(S.ing[0]) !== before) throw new Error('purchase Undo lost staple');
            if (!available) {
              commit(() => kitchenRecord(name, { staple: true, level: 'Full', amt: 1, useBy: localISO(1) }));
              if (!hasStock(name) || restockNames().includes(name)) throw new Error('expired staple hid good sibling');
            }
            go('shop'); await window.settleInvariantChecks();
          }
      });
      await reset();
    });

    await job('76 Prepared transfers normalize once across fractions units sources and Undo', 0, async () => {
      await reset();
      await page.evaluate(async () => {
        for (const unit of ['kg', 'g', 'cups', 'pcs']) for (const values of [[0.125], [0.124], [0.115], [0.135], [0.335], [0.995], [0.999], [1], [0.125, 0.135], [0.001], [0.125, 0.001]]) {
          closeSheet(); S = freshState(); S.ing = []; S.ready = []; S.plan = []; S.shop = [];
          const inputs = values.map((_, index) => commit(() => kitchenRecord('Onion', { id: 'fraction-' + index, amt: 1, unit: index ? (unit === 'kg' ? 'g' : 'kg') : unit, purchaseDate: localISO(), storage: 'Fridge' })));
          const before = JSON.stringify(S.ing), src = PREP_AHEADS.find(p => p.name === 'Chopped onions');
          madeSheet('prep-ahead', src, inputs);
          values.forEach((value, index) => { $('mq-input-' + index).value = value; });
          A['save-made']();
          const normalized = values.map(normalizeQty);
          if (normalized.some(value => value <= 0)) {
            if ($('made-error').hidden || JSON.stringify(S.ing) !== before) throw new Error('zero-rounded transfer changed stock');
          } else {
            inputs.forEach((lot, index) => {
              const remaining = S.ing.find(i => i.id === lot.id)?.amt || 0;
              if (normalizeQty(remaining + normalized[index]) !== 1) throw new Error(unit + '/' + values + ': source stock created or lost');
            });
            const produced = S.ing.find(i => i.name === src.name);
            if (produced?.amt !== (values.length === 1 ? normalized[0] : 6)) throw new Error('produced amount differs from transfer or declared yield');
            A.undo(); if (JSON.stringify(S.ing) !== before) throw new Error('transfer Undo lost sources');
          }
          closeSheet(); go('kitchen'); await window.settleInvariantChecks();
        }
      });
      await reset();
    });

    if (cfg.scheme === 'dark' && cfg.w === 390 && SHOTS) {
      await page.screenshot({ path: path.join(SHOTS, 'proto-13-kitchen-dark.png') });
    }
    if (cfg.scheme === 'dark' && cfg.w === 360 && SHOTS) { await nav('Home').click(); await page.screenshot({ path: path.join(SHOTS, 'proto-12-home-360-dark.png') }); }

    const minText = m.text.reduce((a, b) => (b.ratio < a.ratio ? b : a), { ratio: 99 });
    const minUi = m.ui.reduce((a, b) => (b.ratio < a.ratio ? b : a), { ratio: 99 });
    const uiByKind = {};
    m.ui.forEach(u => { const k = uiByKind[u.kind] = uiByKind[u.kind] || { samples: 0, min: { ratio: 99 } }; k.samples++; if (u.ratio < k.min.ratio) k.min = u; });
    const minTap = m.taps.reduce((a, b) => (Math.min(b.w, b.h) < Math.min(a.w, a.h) ? b : a), { w: 999, h: 999 });
    const uniq = arr => [...new Map(arr.map(x => [x.el, x])).values()];
    summary.push({
      config: cfg.name,
      jobs: jobs.map(j => (j.ok ? 'PASS ' : 'FAIL ') + j.name + (j.taps && j.ok ? ` (${j.taps} taps)` : '') + (j.err ? ' — ' + j.err : '')),
      consoleErrors: errors, networkRequests: requests, horizontalOverflow: overflow,
      textSamples: m.text.length, textBelow45: uniq(m.text.filter(t => t.ratio < 4.5)), minTextContrast: minText,
      uiSamples: m.ui.length, uiBelow3: uniq(m.ui.filter(t => t.ratio < 3)), minUiContrast: minUi, uiByKind,
      tapSamples: m.taps.length, tapsBelow44: uniq(m.taps.filter(t => t.h < 44 || t.w < 44)), minTap
    });
    await ctx.close();
  }
  await browser.close();
  console.log(JSON.stringify(summary, null, 2));
  if (summary.some(result => result.jobs.some(job => job.startsWith('FAIL ')))) process.exitCode = 1;
})();
