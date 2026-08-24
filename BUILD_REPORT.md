# Model Passport console — frontend build report

Built at `/home/user/workspace/mp/web/`. Static bundle, no build step, no npm. Git repo initialised in that
directory, 7 commits (`git -C /home/user/workspace/mp/web log --oneline`).

## Files created

```
mp/web/
  index.html            shell: inline SVG logo (hex ring + inscribed seal), nav, #topmeta, #ticker, <main id="app">, footer
  favicon.svg           simplified 32px mark
  css/app.css           dark forensic tokens + all component styles (~360 lines, no framework)
  js/api.js             API base: LOCAL ? "http://localhost:8000" : "__PORT_8000__"   (literal placeholder shipped)
  js/util.js            formatters; every null renders the italic "not measured" — never a zero
  js/charts.js          hand-rolled SVG: barWhisker, groupChart, groupLine, waterfall, psiBars
  js/app.js             hash router, shell counters, reset-demo control, error boundary
  js/views/inventory.js
  js/views/model.js     model passport
  js/views/audit.js     live audit console (centrepiece: 600ms polling, probe rail, trace replay)
  js/views/evidence.js  evidence + integrity, tamper -> verify -> restore
  js/views/compare.js   biased vs remediated
  js/views/incidents.js incident drafts
  js/views/runs.js      audit register
  BUILD_REPORT.md       this file
  qa/                   36 screenshots (see below)
mp/qa_server.py         no-cache static server on :3001, used only for QA (not part of the bundle)
```

Constraints honoured: no `localStorage`/`sessionStorage` anywhere; polling only (`GET /api/audits/{rid}` at
600ms, stopped the moment `status !== "running"`); no SSE; ES modules from relative paths, IBM Plex from the
Google Fonts CDN; every number rendered comes from an API field.

## Views verified interactively (Playwright, 1280x900 and 375x780)

All seven routes were loaded with a hard reload, screenshotted full-page at both widths, and
`document.documentElement.scrollWidth` asserted equal to the viewport width — no horizontal overflow anywhere
in the final pass.

1. **Inventory** — 14 models, coverage 14%, 5 overdue, 4 third-party, 12-of-14 coverage finding; per-row
   "run audit" buttons.
2. **Model passport (m-001)** — identity grid, declared vs actual features with `pin_code_cluster` flagged as
   undeclared, tier scoring, threshold table, audit history.
3. **Live audit console** — three full runs driven from the UI end to end:
   `m-001 -> R-3B2E2CA3`, `m-002 -> R-73D980C2`, plus the final handoff pair. Verified mid-run state
   (`stage fairness · progress 14%`, Registry PASS / Fairness RUNNING / rest QUEUED, elapsed clock, type-on
   trace replay) and the completed state (verdict NOT FIT FOR AUTOMATED DEPLOYMENT, CRITICAL 9 / HIGH 6 /
   MEDIUM 4, 19 findings, seal `66e3ec7957ac8f4…`, counterfactual exhibit 26.01% vs 67.71% = 41.7 pp swing,
   flip-rate bar/whisker against the 2% rule, group charts incl. the 54-level age line, SHAP waterfall,
   bilingual reason code with the guardrail-rejected generation struck through, 19-row findings table, LLM
   hypotheses vs rejected, drift PSI 0.2968, robustness/missingness/gaming/surrogate cards, plain-language
   summary).
   Findings table interactions verified: column sort (clicked "measured"), row expand into the detail panel
   (CI 21.18%–23.62%, n 5,000, seed 1,729, sutra, owner, SLA, population basis), "copy command" button
   flipping to COPIED, and hash/prev_hash copy.
4. **Evidence & integrity** — full cycle reverified on the fresh run `R-B0735158`:
   Verify seal -> `VALID · 19 blocks`; Tamper with F-2026-0001 -> verify panel resets to "not checked in this
   session" plus the red tamper banner; Verify -> `BROKEN AT F-2026-0001`, expected `d794ae461f76f359ce657da7…`
   vs found `4b0a94c8035db2b3f0220972…`, "every block after this one is unverifiable"; Restore -> Verify ->
   `VALID · 19 blocks`. Hash-chain blocks show LINKED / CHAIN BROKEN HERE.
5. **Compare** — two sealed runs side by side (m-001 biased vs m-002 remediated), aligned A/B panels.
6. **Incidents** — auto-drafted notices with containment, root cause and remediation, awaiting human sign-off.
7. **Audit register** — all runs with verdict, severity chips, duration, seal, evidence link.

Also verified: **Reset demo** (wipes runs, reseeds the 14-model inventory, zeroes the ticker, routes to
inventory), the **empty states** that reset produces (`runs/compare/incidents-1280-empty.jpg` — compare says
"two sealed audits are needed to compare. 0 available"), and the **API-unreachable error card** (renders
"No numbers are shown when the backend cannot be reached" with a retry button — no fabricated values).

## Screenshots — `/home/user/workspace/mp/qa/`

- Final full-page pass: `{inventory,model,audit,evidence,compare,incidents,runs}-1280-full.jpg` and `-375-full.jpg`
- Live run: `audit-running-1280.jpg`, `audit-complete-1280-full.jpg`, `audit-m002-complete-1280-full.jpg`,
  `audit-block-0.jpg` … `audit-block-9.jpg` (sectional detail of the console)
- Findings detail: `audit-1280-finding-detail.jpg`
- Integrity cycle: `evidence-1280-{initial,verified,tampered,broken,restored}.jpg`
- Empty states: `{runs,compare,incidents}-1280-empty.jpg`

## Defects found and fixed during QA

Chart scaling (each chart function now takes a viewBox width; `.chart { width:100%; height:auto }`), invisible
against-limit mini bars (`.bar-inline { display:block }`), bars coloured green where no limit existed,
misaligned A/B compare panels, grid children overflowing (`min-width:0`), wrapping run/model IDs and dates,
ticker wrap, mobile guards (responsive table cells, full-width selects, single-column detail lists), wide
tables in a scroll container, `pre.repro` wrapping, sealed runs showing the backend's capped `progress: 97`
(now a complete bar and `stage sealed · run complete` — the 97 is the API's real value, so it is not
displayed as a percentage), trace pace note claiming "awaiting engine output" after a run finished, and
findings whose `reproduce` is genuinely null showing an empty command box (now an explicit note).

## Backend issue found — not fixed (backend is read-only)

`GET /api/*` leaks one SQLite connection per database read: `api/store.py:conn()` never closes. Measured
+30 file descriptors per `GET /api/models` call. At the default `ulimit -n 1024` the process dies with
`sqlite3.OperationalError: unable to open database file` and every route then returns 500 — this happened
once mid-QA after roughly 35 minutes of use, and the frontend correctly showed its API-unreachable card.

Mitigations applied on the frontend side: `/api/meta` and the model list are cached in memory and only
re-fetched when something changed (a finished run, a reset) instead of on every navigation, and polling stops
immediately when a run leaves `running`.

**Action for the deploying agent:** restart the API before the demo and expect to restart it again after
heavy use, or raise its fd limit. The backend was restarted as the last step of this build via
`pplx-tool start_server` (pid 7403, port 8000, log `/tmp/mp-api-final.log`) and is healthy
(`{"ok":true,"models":14}`).

## State handed over

Two completed runs seeded for the demo: `R-B0735158` (m-001, 19 findings, CRITICAL 9 / HIGH 6 / MEDIUM 4) and
`R-D26EAEC3` (m-002 remediated, 7 findings, CRITICAL 2 / HIGH 3 / MEDIUM 2). Compare and Incidents both have
data. Nothing is left broken or unfinished on the frontend.

## Known cosmetic residue

- On the evidence view at 375px the block-picker `<select>` scrolls its own text internally (native control,
  contained — no page overflow).
- On a 1280 viewport the inventory and register tables use a horizontal scroll container; the last column can
  need a nudge of scroll on exactly-1280 windows. Wider viewports show everything.
- QA was performed against `http://localhost:3001`; the shipped API base is the literal `__PORT_8000__` with a
  localhost fallback, so the deploy-time rewrite is untested by definition until the parent deploys.
