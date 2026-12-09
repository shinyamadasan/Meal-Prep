# Meal Prep performance baseline (TASK-121)

Baseline runtime: main `0679ca8` (V2.1 as deployed). Measured 2026-12-07 with
`tools/perf/profile.mjs` (synthetic household shaped like the real one: 77 recipes, 97 pantry lots,
54 grocery rows, 12 flavors, tombstones, ready food) and `tools/perf/live-thirdparty.mjs`
(public site, signed out, read-only). No production household data was read or written by the harness.

## Method

- Mobile profile: 390×844, 4× CPU throttle, 9 Mbps / 70 ms RTT on one shared shaped link. The link
  also throttles service-worker fetches. Desktop: 1280×800, no throttle, 50 Mbps / 30 ms.
- Firebase is an in-page fake with fixed auth restore (500 ms), and Firestore latency is modelled
  from the real wire size of the household document (×5 of plain JSON).
- Not modelled: SDK parse/compile, App Check/reCAPTCHA token fetch, and real auth refresh. The live
  probe covers those downloads.
- Launch types:
  - Cold: storage kept, with no service worker and no HTTP cache.
  - Warm: an ordinary reopen with the service worker installed.
- Each figure is the median of 5 runs, with min–max in brackets. Interactions are timed from the
  event to the following frame.
- Caveat: this run overlapped other CPU-heavy work on the same PC, which shows up as the bimodal
  mobile usable times (about 2.2 s or 7–8 s). The final before/after comparison is re-measured for
  both refs back to back on a quiet machine.

## Results (main 0679ca8)

| | mobile cold | mobile warm | desktop cold | desktop warm |
|---|---:|---:|---:|---:|
| Home usable (ms) | 7025 [2175–7773] | 7030 [2191–8041] | 1896 [1826–2595] | 2008 [1851–2660] |
| Startup long tasks (ms, largest) | 5363 (4864) | 5345 (4839) | 2099 (1168) | 2340 (1282) |
| Shaped-link transfer | 876 kB, 21 req | 517 kB, 12 req | 876 kB | 517 kB |

An earlier run with no contention measured mobile usable at about 2.25 s and desktop at about
0.93 s, with a 6.7 s and a 1.1 s startup long task respectively.

| interaction (median / max ms) | mobile | desktop |
|---|---:|---:|
| tab Home | 4533 / 9848 | 1039 / 1282 |
| tab Recipes | 2382 / 6774 | 483 / 624 |
| tab Cook | 1379 / 7445 | 344 / 1658 |
| tab Shop | 586 / 1004 | 128 / 213 |
| tab Kitchen | 453 / 936 | 88 / 222 |
| tab Flavors / Plan / Prep | 65 / 40 / 34 | 24 / 23 / 21 |
| recipe search keystroke | 1987 / 9449 | 372 / 563 |
| pantry search keystroke | 186 / 4900 | 31 / 83 |
| staple stock tap | 931 / 11685 | 196 / 1497 |

**Idle, 65 s with no input:** 2 full household writes (372 kB) on both profiles.
- Mobile: 18.2 s of long tasks.
- Desktop: 3.4 s of long tasks.
- This matches production, where an open client made about 2,000 identical saves overnight on
  2026-12-04.

**Live site, signed out, mobile:**
- DOMContentLoaded: 982 ms cold, 463 ms warm. It waits for the Firebase module download.
- Cold downloads from gstatic (SDK and reCAPTCHA): about 571 kB.
- The font comes from a third-party CDN (112 kB) with no `font-display` setting.

## Bottlenecks, measured

1. **CPU: ingredient-name matching.** About 80% of interaction time and most startup self time is in
   `shared/shoppingRead.js`: `normalizeIngredientName`, `ingredientMatchWords`,
   `ingredientNameSegments`, `ingredientNamesMatch` and their regexes.
   - These are pure string functions, recomputed for every recipe ingredient × pantry item pair.
   - Next costs: `foodSafety.js` `stockCalendarDay`/`stockIngredientEntry`, `formatShortDate`
     (`toLocaleDateString` on every call), `renderRecipes`, `renderPantry`.
2. **Unconditional autosave.** `setInterval(saveData, 30000)` runs a full transaction read and
   write of the household document whether or not anything changed.
   - It is also the only periodic food-safety freshness refresh, so it needs a write-free
     replacement.
   - The realtime echo of the device's own write re-saves local storage and re-renders Home.
3. **Startup order.**
   - `initApp` waits for the Firebase module download.
   - `chart.min.js` blocks parsing.
   - Signed-in launches render nothing household-specific until auth and the full cloud read
     complete, then render every tab.
   - The local cache is not tagged with its account.
4. **Service worker.** The app shell is network-first with `cache: 'no-store'`, so every launch
   re-downloads about 0.5 MB before the app runs.

Remediation contract: `TASKS.md` TASK-121.
