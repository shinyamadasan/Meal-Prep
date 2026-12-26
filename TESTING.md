# Testing Cheat Sheet 🧪

Quick reference for the automated button tests. (Tool: [Playwright](https://playwright.dev).)

---

## Run the tests

```bash
npm test                 # the pre-merge gate -- same as test:local
npm run test:local       # this checkout, offline, deterministic
npm run test:prod        # the DEPLOYED site (only meaningful after a deploy)
npm run test:all         # both, in one run
npm run test:smoke       # DEPLOYED site: just the crash check (fast, broad)
npm run test:functional  # DEPLOYED site: just the "did it actually work" checks
```

**The split matters (D-065).** `test:local` serves your checkout from `http://127.0.0.1`
(`tests/static-server.js`), so it tests your unmerged code and does not depend on the internet.
It is the gate to pass before merging: a merge into `main` deploys.
`test:smoke`, `test:functional` and `test:prod` fetch the live GitHub Pages site, so they can
only tell you about what is already deployed -- they cannot validate a branch, and they go red
when the network hiccups. Mixing them into one number is why several "failures" turned out to
be neither.

**First time on a new computer only:**
```bash
npm install
npx playwright install
```

See a nice visual report after a run:
```bash
npx playwright show-report
```

---

## Evidence screenshots

A normal run does not touch the committed screenshots under `feature-evidence/`. Specs that
take screenshots write them to the ignored `test-results/` folder. To regenerate the committed
copies, set `UPDATE_EVIDENCE=1` and run the specs you mean to update:

```bash
# bash
UPDATE_EVIDENCE=1 npx playwright test --project=local tests/ffs-stock-health.spec.js
```

```powershell
# PowerShell
$env:UPDATE_EVIDENCE='1'; npx playwright test --project=local tests/ffs-stock-health.spec.js; Remove-Item Env:UPDATE_EVIDENCE
```

Review `git status` afterwards and commit only the images you intended to change. New specs
get their screenshot path from `evidencePath()` in `tests/support/evidence-path.js`.

---

## After changing an app file: refresh the shell manifest

```bash
npm run manifest         # rewrites the file hashes in sw.js
```

Run it after any change to a file in the shell manifest (the `assets` list in
`tools/update-shell-manifest.mjs`: `index.html`, `app.js`, `style.css`, `manifest.json`,
`icon.svg`, `chart.min.js` and three `shared/*.js` files), and commit `sw.js` with the change.

Run it again **after merging branches that both changed shell assets**, even if Git reported no
conflict. Otherwise `sw.js` holds stale hashes and `tests/app-shell-update.spec.js` fails.

---

## The two test types (this is the important bit)

| | Smoke test | Functional test |
|---|---|---|
| **File** | `tests/button-smoke.spec.js` | `tests/buttons-functional.spec.js` |
| **Runs against** | The deployed site | The deployed site |
| **Asks** | "Does clicking anything **crash**?" | "Did the button **actually do its job**?" |
| **Catches** | Errors, broken/dead buttons, crashed tabs | "It ran but did nothing" bugs |
| **Misses** | Silent no-ops (e.g. Print that prints nothing) | Buttons it doesn't have a test for |
| **Coverage** | Every visible button (~200 clicks) | Key flows, asserted one by one |

> 🔑 **Why you need both:** a smoke test is a *smoke detector* — it screams when something's on fire (a crash). A functional test is a *taste test* — it checks the result is actually right. The Print bug slipped past smoke because nothing crashed; only a functional test ("did the printable page get built?") catches that.

---

## What the functional tests check

These run against the deployed site, after a merge.

- **Tabs** — every nav tab opens its panel
- **Modals** — Help, Add Recipe, Paste Recipe, Nutrition Goals open *and* close
- **Data menu** — opens; Export actually downloads a `.json`
- **Pantry** — add item to a section · staple Low/OK/Full pill cycles · bought↔expires toggle · **staple set to Low appears on grocery list**
- **Grocery** — add custom item · **Print builds the printable page** · Copy · Clear (with confirm)

---

## When to run them

- **After changing `app.js`, `index.html`, or `style.css`** — especially anything with buttons.
- **Before you merge:** run `npm test`. It tests your checkout, so nothing has to be pushed or deployed first.
- **After a merge has deployed** (GitHub Pages takes ~1 min): `npm run test:prod` checks the live site
  (`shinyamadasan.github.io/Meal-Prep`). `test:smoke` and `test:functional` each run one part of it.

---

## Reading the result

```
15 passed (59.6s)        ✅ everything works
1 failed                 ❌ something broke — it prints which button + why
```

A failure shows the test name and what it expected vs. what happened. The button
that broke is named in the test (e.g. `Grocery list › Print builds...`).

---

## Adding a new functional test (copy–paste template)

To test a change before it merges, write a **local** spec: a new file such as
`tests/my-new-thing.spec.js`. Any spec not listed in `PROD_SPECS` in `playwright.config.js`
belongs to the `local` project.

```js
const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

test('My new thing works', async ({ page }) => {
  await page.route('**/firebasejs/**', r => r.abort());   // no Firebase: local data only
  await page.addInitScript(() => {                        // skip the first-run popups
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');                         // your checkout, not the live site
  await waitForAppReady(page);
  await page.locator('.tab-nav .tab-btn[data-tab="grocery"]').click();   // switch tab if needed

  await page.getByRole('button', { name: 'My Button' }).click();

  // Assert the OUTCOME you expect:
  await expect(page.locator('#some-element')).toBeVisible();
});
```

Then run it against your checkout:

```bash
npx playwright test --project=local tests/my-new-thing.spec.js
```

Tests added to `tests/buttons-functional.spec.js` are different: that file is in `PROD_SPECS`,
so it fetches the live site and can only check your change **after it is deployed**.

---

## Auto-run on pull requests and merges (GitHub Actions)

Tests run **automatically** on GitHub whenever a pull request into `main`, or a merge
into `main`, changes `app.js`, `index.html`, `style.css`, `sw.js`, `shared/**`,
`tools/update-shell-manifest.mjs`, `workers/**`, the tests, or the test config. You
don't have to do anything.

- **Where to watch it:** repo → **Actions** tab → "Button tests".
- ✅ green check = everything passed. ❌ red X = something broke (click in to
  see which test + why; the Playwright report is attached on failure).
- It runs `test:local` FIRST (fast, offline -- a real regression shows up in about a
  minute), then waits ~90s for GitHub Pages to redeploy the merge, then runs
  `test:prod` against the freshly deployed site.
- On a **pull request** it runs `test:local` only: the PR's code is not deployed yet,
  so the production smokes are skipped and run after the merge instead.
- It also runs the **Worker suites**, on pull requests and merges: `npm ci` in
  `workers/conversational-bridge`, then `npm run test:bridge` (conversational bridge)
  and `npm run test:worker` (recipe import). A failing Worker test fails the job. CI
  only tests the Workers; it never deploys them.
- CI uses **Node 22**: the bridge tests need `registerHooks`, which Node 20 lacks. To
  run the bridge suite yourself, use Node 22.15 or newer and run `npm ci` in
  `workers/conversational-bridge` first.
- **Cost:** free (public repo) — and **no AI tokens**, it's just GitHub running
  the tests on its own servers.
- You can also trigger it by hand: Actions tab → "Button tests" → "Run workflow".

---

## Files in this system

| File | What it is |
|---|---|
| `tests/button-smoke.spec.js` | Clicks every button, catches crashes (deployed site) |
| `tests/buttons-functional.spec.js` | Asserts buttons do their job (deployed site) |
| `package.json` → `scripts` | The `npm test` shortcuts |
| `playwright.config.js` | Defines the `local` and `prod` projects (which specs each gate runs) |
| `tests/suite-classification.spec.js` | Fails if a spec is filed in the wrong gate |
| `tests/app-ready.js` | Shared "app finished initialising" wait for the local specs |
| `.github/workflows/test.yml` | Auto-runs the tests on pull requests and merges to `main` |
| `.gitignore` | Keeps test junk (`test-results/`) out of git |
| `TESTING.md` | This cheat sheet |
