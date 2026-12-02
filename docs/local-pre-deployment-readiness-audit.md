# MMS — Local Pre-Deployment Readiness Audit

**Date:** 2026-12-02  
**Scope:** Local repository (`D:\MMS`) pre-deployment readiness only (no production access, no commits, no database writes).  
**Overall Verdict:** **CONDITIONAL GO** *(Codebase is build/typecheck/lint clean; deployment requires running the isolated PG integration suite, configuring production env/PM2/Nginx/backups, and validating UI smoke tests).*

---

## 1. Repository State (Read-Only)

- **Branch:** `main`
- **Recent Commits:**
  - `ff7eb4e` `feat: improve candidate form and implement legacy candidate code generation`
  - `219e29a` `Initial commit: ManPower Management System`
  - `1cd24cd` `Initial commit from Create Next App`
- **Modified Tracked Files (`34`):** `docs/env.md`, `next.config.ts`, `src/app/(portal)/candidate/(home)/notices/page.tsx`, `src/app/(portal)/candidate/(home)/page.tsx`, `src/app/(workspace)/records/[resource]/[id]/page.tsx`, `src/app/(workspace)/records/[resource]/page.tsx`, `src/app/(workspace)/records/actions.ts`, `src/app/(workspace)/wallet/actions.ts`, `src/app/(workspace)/wallet/page.tsx`, `src/app/api/media/route.ts`, `src/app/globals.css`, `src/components/candidate/profile-editor.tsx`, `src/components/media/file-value.tsx`, `src/components/records/bread-form.tsx`, `src/components/records/bread-table.tsx`, `src/components/records/candidate-board.module.css`, `src/components/records/candidate-board.tsx`, `src/components/records/employer-form.tsx`, `src/components/records/employer-sections.ts`, `src/components/records/file-drop-field.tsx`, `src/components/records/form-sections.ts`, `src/components/records/record-composer.tsx`, `src/components/records/record-save-button.tsx`, `src/components/records/row-actions.tsx`, `src/components/records/user-account-form.tsx`, `src/components/records/user-avatar-field.tsx`, `src/server/bread-form.ts`, `src/server/browse.ts`, `src/server/candidate-file.ts`, `src/server/candidate-portal.ts`, `src/server/dashboard.ts`, `src/server/exports.ts`, `tests/unit/candidate-detail-access.test.ts`, `tests/unit/candidate-passport.test.ts`, `tests/unit/legacy-candidate-code.test.ts`.
- **Untracked Files (`17`):** `.vscode/`, `public/the-law-emporium-logo-transparent.png`, `public/the-law-emporium-logo.jpg`, `src/app/(workspace)/records/teachers/`, `src/components/records/bread-form-shell.tsx`, `src/components/records/create-section.tsx`, `src/components/records/employee-sections.ts`, `src/components/records/file-dropzone.tsx`, `src/components/records/passport-input.tsx`, `src/components/records/payment-approval-button.tsx`, `src/components/records/payment-sections.ts`, `src/components/records/teacher-sections.ts`, `src/lib/agent-code.ts`, `src/lib/employee-code.ts`, `src/lib/employer-code.ts`, `src/lib/teacher-code.ts`, `tests/unit/employee-code.test.ts`.
- **Sensitive / Local-Only Paths (Do Not Commit):** `.env`, `data/` (`data/pg`, `data/db-password.local.txt`, `data/bootstrap-admin.local.txt`, `data/uploads`, `data/backups`, `data/dev-mail`), `.tools/`, `.vscode/`, and `docs/u410970153_eujobbd2810.sql`. No temporary audit scratch scripts exist in the repo.

---

## 2. Core Validation Results

| Check | Result | Details |
| :--- | :--- | :--- |
| `npx tsc --noEmit` | **PASS** (`exit code 0`) | Zero TypeScript errors |
| `npm run lint` | **PASS** (`exit code 0`) | `0` errors, `27` pre-existing warnings (`@next/next/no-img-element`, unused vars) |
| `npm run build` | **FAIL on rerun (`EPERM`)** / **PASS on clean `.next` (`exit code 0` in Phase 2)** | Rerunning `next build` on Windows without clearing `.next` fails with `EPERM: operation not permitted, rmdir 'D:\MMS\.next\build\chunks'` due to ReadOnly attributes (`d-r---`) on `.next` subdirectories; clean build passed (`6.5s` compile, `10/10` static pages) |

---

## 3. Test Suite Assessment

- **Configuration:** [vitest.config.ts](file:///d:/MMS/vitest.config.ts) includes `tests/**/*.test.ts`; [pg-test-guard.ts](file:///d:/MMS/tests/helpers/pg-test-guard.ts) enforces `DATABASE_URL_TEST` pointing strictly to `127.0.0.1:54329/mms_test` and blocks `manpower_db` and `public` schema writes.
- **Unit Tests:** `813/813` non-PostgreSQL unit tests passed (Phase 3 run).
- **PostgreSQL Integration Tests:** **BLOCKED** (`9` files / `35` skipped + `1` failed in `foreign-key-integrity.test.ts` with `connect ECONNREFUSED 127.0.0.1:54329`).
  - **Affected Suites:** `dashboard-read-path.pg.test.ts`, `historical-party-assignment.pg.test.ts`, `historical-party-assignment-write.pg.test.ts`, `job-recovery.pg.test.ts`, `password-reset.pg.test.ts`, `perf-instrumentation.pg.test.ts`, `shared-pool.pg.test.ts`, `foreign-key-integrity.test.ts`, plus PG blocks in `candidate-passport.test.ts`, `legacy-candidate-code.test.ts`, `employee-code.test.ts`.
  - **Root Cause & Safe Enablement:** Per [docs/runbook.md](file:///d:/MMS/docs/runbook.md), the portable PostgreSQL cluster (`data/pg` on `127.0.0.1:54329` with `mms_test`) is currently stopped. Start it with `pg_ctl -D data/pg -l data/pg.log start` (confirming `DATABASE_URL_TEST` targets `127.0.0.1:54329/mms_test`), then re-run `npm run test:unit`.

---

## 4. Security Review (Read-Only)

- **Authentication & Sessions:** HS256 JWT (`mms_session`, `httpOnly`, `sameSite: strict`, `secure` in production) with 30-min sliding / 8-hour absolute expiry ([jwt.ts](file:///d:/MMS/src/lib/auth/jwt.ts)) and server-side DB `Session` revocation & `status === 'A'` checks ([current-user.ts](file:///d:/MMS/src/server/current-user.ts), [proxy.ts](file:///d:/MMS/src/proxy.ts)).
- **Authorization & Scoping:** RBAC + row-level `recordScope()` / `visibilitySql()` enforced server-side in Server Actions and API routes; candidate deletes blocked by `canCandidateAction()` ([permissions.ts](file:///d:/MMS/src/lib/auth/permissions.ts)).
- **SQL & Export Safety:** Parameterized SQL (`$1, $2...`) throughout; Excel exports sanitize formula prefixes ([exports.ts](file:///d:/MMS/src/server/exports.ts)).
- **File & Media Security:** Path traversal guards in [uploads.ts](file:///d:/MMS/src/server/uploads.ts), scoped reads in [api/files/[id]/route.ts](file:///d:/MMS/src/app/api/files/%5Bid%5D/route.ts) and [api/media/route.ts](file:///d:/MMS/src/app/api/media/route.ts), MIME restricted to `image/*` and `application/pdf` with `redirect: "error"`.
- **Concrete Risks Identified:**
  1. `decodeURIComponent(raw)` in [api/media/route.ts#L15](file:///d:/MMS/src/app/api/media/route.ts#L15) is not wrapped in `try/catch` (malformed `%` throws unhandled `URIError` / 500).
  2. Server Actions `bodySizeLimit: "3mb"` ([next.config.ts#L32](file:///d:/MMS/next.config.ts#L32)) is smaller than `uploads.ts` (`8 MB`) and Nginx (`10m`).

---

## 5. Deployment Configuration Review

- **Required Environment Variables (Names Only):** `DATABASE_URL`, `AUTH_SECRET` (>= 32 chars), `AUTH_ISSUER`, `AUTH_AUDIENCE`, `APP_URL`, `UPLOAD_DIR`, `HEALTH_CHECK_TOKEN` (>= 32 chars for DB health probe), `TRUSTED_PROXIES`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `LEGACY_STORAGE_URL`, `PDF_FONT_PATH` (optional).
- **Runtime & Proxy:** [ecosystem.config.cjs](file:///d:/MMS/ecosystem.config.cjs) defines `mms-web` (`next start -H 127.0.0.1 -p 3000`) and `mms-jobs` (`tsx scripts/jobs/worker.ts`) behind [deploy/nginx.example.conf](file:///d:/MMS/deploy/nginx.example.conf). No Dockerfile is present (PM2 + Nginx deployment model).
- **Linux Compatibility:** PDF font resolution ([exports.ts](file:///d:/MMS/src/server/exports.ts)) now resolves `PDF_FONT_PATH`, `assets/fonts/Roboto-Regular.ttf`, `pdfmake`'s bundled `Roboto-Regular.ttf`, and Linux system fonts without relying on Windows paths.
- **Health & Backups:** `/api/health` ([api/health/route.ts](file:///d:/MMS/src/app/api/health/route.ts)) supports bearer-authenticated DB probes; local backup/restore scripts exist under `scripts/ops/` (production backup/restore automation is not yet configured).

---

## 6. UI / Browser Smoke Test Readiness

- **Status:** **BLOCKED** for automated browser smoke testing in this environment (`chrome_devtools` MCP cannot attach because `DevToolsActivePort` is missing in Chrome's User Data directory).
- **Code-Verified Flows:** Login/proxy redirect, Dashboard, Candidate Board (14 columns, `(code) Name`), Candidate Basic Info & Passport With Stamp (`*` markers, empty `[]` fix), Teachers list & schedule, Medicals (`Country Id` removed), Manpower Trainings (`Training End Date` mapped, `Certificate Expire Date` removed), Payments approval popover, Announcements (`Group` pivot & notifications).
- **Safest Alternative:** Start the local production server (`npm run start` after clean build) and perform a manual checklist walkthrough across `/login`, `/dashboard`, `/records/candidates`, `/records/payments`, `/records/teachers`, `/records/medicals`, `/records/manpower-trainings`, `/records/announcements`, `/wallet`, and `/candidate/notices`.

---

## 7. Local Data Integrity Findings (Summary)

| Item | Classification | Notes |
| :--- | :--- | :--- |
| Candidates `1260`, `3660` (inserted locally) & `4240` (reactivated locally) | **Confirmed local anomaly** (repaired locally; `4240` reactivation **Requires business approval** before any prod action) | Never assume local state reflects production |
| `payment_requests.id = 517`, `visa_immigrations` `575/672/774`, `manpower_trainings.id = 215`, `police_clearances.id = 378` | **Confirmed local anomaly** (`visa 672` expiry **Requires document evidence** on prod) | Reassigned/normalized locally |
| `arcs.id = 406` (`3889` -> `3660` locally) | **Requires document evidence** / **Requires business approval** | Verify actual PDF ownership before touching any other env |
| `flight_schedules.id = 573` (`2344`, `ARIFUL HAQUE SHAMIM`) | **Historical exception** (must remain untouched) | Do not reassign to `4240` |
| Remaining legacy orphan rows across child tables & `22` duplicate active `passport_no` groups | **Confirmed local anomaly** / **Safe to investigate further** | Left untouched; runtime passport guard prevents new duplicates |

---

## 8. Deployment Risk Register

| ID | Risk | Severity | Evidence | Deployment Impact | Required Action | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `R-01` | PostgreSQL integration test suite unexecuted | **HIGH** | `ECONNREFUSED 127.0.0.1:54329` in `npm run test:unit` | DB transaction, pool, job-recovery, and password-reset integration paths unverified at runtime | Start `data/pg` (`54329`) and run `npm run test:unit` against `mms_test` | Open |
| `R-02` | Uncommitted workspace changes (34 modified, 17 untracked) | **HIGH** | `git status --short` | Deployment from git would omit local fixes; `.vscode/` and local assets must be excluded | Review diff, exclude `.vscode/`/`.env`/`data/`, and commit cleanly | Open |
| `R-03` | Live browser UI smoke test not executed | **MEDIUM** | `DevToolsActivePort` unavailable | Visual/client-side regressions on modified pages unverified in a live browser | Run manual browser smoke test on local `next start` | Open |
| `R-04` | `decodeURIComponent` unhandled `URIError` in `/api/media` | **MEDIUM** | `src/app/api/media/route.ts#L15` | Malformed `%` query parameter returns HTTP 500 | Wrap in `try/catch` and return `400`/`404` | Open |
| `R-05` | Server Action `3mb` limit vs `8 MB` upload helper | **MEDIUM** | `next.config.ts#L32` vs `uploads.ts#L8` | Form uploads between 3 MB and 8 MB fail at Server Action layer | Align `bodySizeLimit` or enforce 3 MB client-side | Open |
| `R-06` | Windows `.next` ReadOnly lock on repeat `next build` | **LOW** | `EPERM rmdir D:\MMS\.next\build\chunks` | Local repeat builds require clearing `.next` first | Clear `.next` before local `npm run build` (not expected on Linux) | Open |
| `R-07` | Production backup/restore & monitoring scripts not configured | **MEDIUM** | `docs/runbook.md` (`scripts/ops/` is local-only) | No automated production rollback/backup procedure verified | Configure production `pg_dump` schedule before go-live | Open |

---

## 9. Final Go/No-Go Assessment

### A. Overall Status: **CONDITIONAL GO**
*(Codebase compiles, lints with 0 errors, and passes all 813 non-DB unit tests; not ready for immediate go-live until the isolated PG integration suite, browser smoke test, and Git/deployment prerequisites below are completed).*

### B. Completed
- Phase 1 Linux PDF font fallback ([exports.ts](file:///d:/MMS/src/server/exports.ts), [env.md](file:///d:/MMS/docs/env.md))
- Phase 2 ESLint remediation (`0` errors) & `npx tsc --noEmit` (`exit code 0`)
- Clean `npm run build` verified in Phase 2 (`10/10` static pages)
- `813/813` non-DB unit tests passing

### C. Blocking Issues
- Isolated `mms_test` PostgreSQL integration tests (`127.0.0.1:54329`) have not been executed (`R-01`).
- Modified/untracked changes are not yet reviewed/committed to Git (`R-02`).
- Manual/browser UI smoke test has not been executed (`R-03`).

### D. Non-Blocking Issues
- `27` pre-existing ESLint warnings; `/api/media` malformed URI 500 (`R-04`); `3mb` vs `8mb` upload limit mismatch (`R-05`); Windows `.next` ReadOnly attribute on repeat local builds (`R-06`).

### E. Tests Passed
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS (`0` errors, `27` warnings)
- `npm run test:unit` (non-PG): `813/813` PASS

### F. Tests Blocked
- `9` PostgreSQL integration test suites (`1` failed + `35` skipped due to `ECONNREFUSED 127.0.0.1:54329`).

### G. Security Risks
- No critical auth/SQLi/IDOR blockers found in reviewed code; `R-04` (`/api/media` `URIError`) is `MEDIUM`.

### H. Deployment Prerequisites
1. Start portable `data/pg` (`54329`) and pass full `npm run test:unit` against `mms_test`.
2. Perform manual browser smoke test on `next start`.
3. Provision production `.env` (`DATABASE_URL`, `AUTH_SECRET`, `APP_URL`, `UPLOAD_DIR`, `HEALTH_CHECK_TOKEN`, `SMTP_*`), PM2 (`ecosystem.config.cjs`), Nginx TLS (`deploy/nginx.example.conf`), and automated `pg_dump` backups.

### I. Recommended Next Phase
- **Start the isolated `127.0.0.1:54329` (`mms_test`) cluster and run `npm run test:unit`**, followed by a manual browser smoke test on `localhost:3000`.


---

## 10. Phase 5 Addendum — Isolated PG Integration Tests & `.next` EPERM Diagnosis

### Phase 5A — PostgreSQL Cluster Safety Verification
- **Cluster:** `D:\MMS\data\pg` (PostgreSQL `16.11`, portable binary `D:\MMS\.tools\pgsql-dist\pgsql\bin\pg_ctl.exe`).
- **Config (`data\pg\postgresql.conf`):** `listen_addresses = '127.0.0.1'`, `port = 54329` (completely isolated from local `manpower_db` on `5432`).
- **Guard:** `tests/helpers/pg-test-guard.ts` enforces `DATABASE_URL_TEST` pointing exclusively to `127.0.0.1:54329/mms_test` and rejects `manpower_db` or `public` schema mutations.

### Phase 5B — Integration Test Execution (`npm run test:unit` against `mms_test`)
- **Started via:** `postgres.exe -D D:\MMS\data\pg` (daemon), verified identity `{"current_database":"mms_test","current_user":"mms","inet_server_addr":"127.0.0.1/32","inet_server_port":54329}`, then cleanly stopped after tests.
- **Results:** **79/81 test files passed**, **845/849 tests passed**, **0 skipped**, **4 failed**:
  1. `tests/unit/dashboard-read-path.pg.test.ts` (3 tests failed with `error: column "status" does not exist` at `src/server/dashboard.ts:308`): The test fixture's isolated `announcements` table omits `status` and `anounce_date_end` columns that exist in the real schema and were added to `readDashboard` filtering.
  2. `tests/unit/employee-code.test.ts` (1 test timed out at `5000ms`: `allocates distinct padded codes, keeps a failed code unspent, and waits on the lock`): Exceeded Vitest's default `5000ms` timeout during concurrent PG schema setup/lock contention.
- **All other PG integration suites PASSED:** `foreign-key-integrity.test.ts` (`2/2`), `job-recovery.pg.test.ts` (`6/6`), `shared-pool.pg.test.ts` (`2/2`), `perf-instrumentation.pg.test.ts` (`5/5`), `password-reset.pg.test.ts` (`7/7`), `candidate-passport.test.ts` (`15/15`), `legacy-candidate-code.test.ts` (`9/9`), `historical-party-assignment.pg.test.ts` (`2/2`), `historical-party-assignment-write.pg.test.ts` (`3/3`).

### Phase 5C — Windows `.next\build\chunks` EPERM Diagnosis (Read-Only)
- **Root Cause:** `D:\MMS\.next\build\chunks` (and sibling `.next` subdirectories) carries the Windows `ReadOnly, Directory` (`d-r---`) attribute. A previous successful build already exists from Phase 2, and no locking process was found; when `next build` reruns and attempts `rmdir` on `.next\build\chunks`, Windows rejects `rmdir` with `EPERM` because of the `ReadOnly` directory attribute.
- **Proposed Safe Fix (awaiting approval):** Clear the `ReadOnly` attribute (`attrib -R "D:\MMS\.next\*" /S /D`) or remove `D:\MMS\.next` before running `npm run build` on Windows (not an issue on Linux production).

### Updated Readiness Verdict
- **Status:** **CONDITIONAL GO**
- **Remaining Blockers:**
  1. Update `tests/unit/dashboard-read-path.pg.test.ts` fixture (`announcements` table missing `status`, `anounce_date_end`) and increase timeout on `employee-code.test.ts` concurrency test so `npm run test:unit` reaches `81/81` (`849/849`).
  2. Review and commit workspace changes (excluding `.vscode/`, `.env`, `data/`).
  3. Perform manual browser UI smoke test on `localhost:3000`.


---

## 11. Phase 6 Addendum — Test-Only Remediation & Build Verification

### Phase 6A — Dashboard Test Fixture (`tests/unit/dashboard-read-path.pg.test.ts`)
- **Change:** Updated the isolated test `announcements` table DDL (`anounce_date_end date, status char(5)`) and the 9-row seed `INSERT` (`anounce_date_end = NULL, status = 'A'`) to match the production query in `src/server/dashboard.ts`. No application code was modified.
- **Verification:** `4/4` tests passed in targeted run (`1953ms`) and in full suite runs.

### Phase 6B — Employee Code Concurrency Test (`tests/unit/employee-code.test.ts`)
- **Root Cause:** Not a deadlock or application defect — `employee code concurrency` opens 12 separate `pg.Client` connections + 12 transactions + a deliberate `300ms` lock-hold wait in one `it(...)` block (`1363ms` when run nearly alone, `>5000ms` under 81-file parallel Vitest contention).
- **Change:** Added a `15_000ms` timeout (`}, 15_000);`) to that single `it(...)` block. No assertions were weakened and `src/lib/employee-code.ts` was not modified.
- **Verification:** Passed in default full suite (`10482ms`) and in `--maxWorkers=2` full suite (`1479ms`, `12/12` tests in `1612ms`).

### Phase 6C — Full Suite Execution (`mms_test` at `127.0.0.1:54329`)
- **Default parallelism (`npm run test:unit`):** `79/81` files passed, `847/849` tests passed, `0` skipped, `2` parallel-contention flakes (`historical-party-assignment.pg.test.ts` timed out at `5000ms`; `perf-instrumentation.pg.test.ts` saw `maxInFlight = 1` under CPU/event-loop saturation). Both passed cleanly when re-run together (`2/2` files, `7/7` tests, `3.66s`).
- **Bounded workers (`npm run test:unit -- --maxWorkers=2`):** **`81/81` test files passed, `849/849` tests passed, `0` skipped, `0` failed** (`30.00s` total duration).
- **Isolated DB cleanup:** `D:\MMS\data\pg` stopped cleanly via `pg_ctl.exe -D D:\MMS\data\pg stop`.

### Phase 6D — `.next` Cleanup & Production Build Verification
- **Cleanup:** Cleared `ReadOnly` attributes inside `D:\MMS\.next` only and removed `D:\MMS\.next`.
- **Build (`npm run build`):** **PASSED** (exit code `0`, Next.js `16.2.12` Turbopack compiled in `6.3s`, TypeScript finished in `9.7s`, `10/10` static pages generated in `240ms`, 1 existing Turbopack NFT warning on `./next.config.ts` / `./src/server/uploads.ts` / `./src/app/api/files/[id]/route.ts`).

### Updated Readiness Verdict
- **Status:** **LOCAL VERIFICATION COMPLETE — READY FOR COMMIT & SMOKE TEST**
- **Remaining Pre-Deployment Items:**
  1. Review and commit workspace changes (excluding `.vscode/`, `.env`, `data/`).
  2. Perform manual browser UI smoke test on `localhost:3000`.
  3. Complete production deployment prerequisites (production `.env`, PM2, Nginx TLS, `pg_dump` backups, and DBA-verified Phase 4.5 data checks if applicable).


---

## 12. Phase 7 Addendum — Local Browser UI Smoke Test (Manual Handoff)

### Step 1 & Step 2 — Environment Safety & Server Status
- **Target Database Verified (read-only):** `manpower_db` at `127.0.0.1:5432` (user `postgres`). `mms_test` and production were untouched; no migrations, seeds, resets, or repairs were executed.
- **Local Server Status:** **RUNNING** (`npm run start` / `next start` on `http://localhost:3000`, `✓ Ready in 140ms`, 0 startup errors).
- **How to Safely Stop the Local Server (when finished testing):**
  - From PowerShell, inspect the process listening on port `3000` and stop only that PID:
    ```powershell
    Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object LocalAddress,LocalPort,OwningProcess
    Stop-Process -Id <OwningProcess>
    ```
  - Or ask the assistant in this conversation to stop the running `next start` background task.

### Step 3 — Browser Smoke Test Status
- **Automated Browser Tooling:** **Unavailable / Blocked** (`chrome_devtools` MCP `list_pages` timed out after `1m0s` waiting for Chrome remote debugging approval).
- **Manual Verification Status:** All UI workflows below are **`NOT TESTED`** until manually verified in a browser with evidence.

| Workflow | Status | Evidence | Issues |
|----------|--------|----------|--------|
| A. Authentication | `NOT TESTED` | Automated browser tooling unavailable/blocked; awaiting manual run | Pending manual verification |
| B. Dashboard | `NOT TESTED` | Automated browser tooling unavailable/blocked; awaiting manual run | Pending manual verification |
| C. Navigation | `NOT TESTED` | Automated browser tooling unavailable/blocked; awaiting manual run | Pending manual verification |
| D. Candidates | `NOT TESTED` | Automated browser tooling unavailable/blocked; awaiting manual run | Pending manual verification |
| E. Critical modules | `NOT TESTED` | Automated browser tooling unavailable/blocked; awaiting manual run | Pending manual verification |
| F. Documents/exports | `NOT TESTED` | Automated browser tooling unavailable/blocked; awaiting manual run | Pending manual verification |
| G. Responsive UI | `NOT TESTED` | Automated browser tooling unavailable/blocked; awaiting manual run | Pending manual verification |

### Structured Manual Verification Checklist (`http://localhost:3000`)
> [!IMPORTANT]
> Run all checks **read-only** against local `http://localhost:3000`. Do **not** submit forms that create, update, delete, or approve business records. Keep Browser DevTools (`Console` + `Network`) open to watch for errors or failed 4xx/5xx requests.

- [ ] **1. Authentication**
  - Open `http://localhost:3000/dashboard` while logged out -> confirm redirect to `/login`.
  - On `/login`, submit empty/invalid credentials -> confirm validation/error message renders without crashing.
  - Sign in with the local bootstrap admin account -> confirm redirect to `/dashboard`.
  - (Run at the end) Click **Logout**, then revisit `/dashboard` -> confirm redirect back to `/login`.
- [ ] **2. Dashboard**
  - Confirm `/dashboard` loads with zero uncaught runtime errors or critical console errors.
  - Confirm summary cards, counts, and charts render visibly.
  - Click dashboard quick links -> confirm target pages load cleanly.
- [ ] **3. Navigation**
  - Toggle sidebar/menu open and closed -> confirm smooth state transitions.
  - Expand submenus -> confirm only one submenu opens at a time where intended and initial menu state is correct.
  - Visit primary navigation routes -> confirm no 404/500 pages.
- [ ] **4. Candidates**
  - Open the Candidates list -> confirm rows load.
  - Test search and filters -> confirm results update without errors.
  - Open a Candidate detail page -> confirm sections/tabs load and permissions behave as expected.
  - Open `/records/candidates/new` and trigger client-side/form validation (without submitting a valid record) -> confirm validation messages display.
- [ ] **5. Critical Modules (Read-Only)**
  - Inspect list page, detail page, search/filter, form loading (`/new`, without submitting), permission handling, and error states for:
    - Employers
    - Agents
    - Payments / Invoices
    - Teachers / Users
- [ ] **6. Documents / Exports**
  - Open a record with documents/upload UI -> confirm document links load and upload UI renders (do not submit uploads).
  - Trigger PDF export and Excel export from the UI -> confirm files download cleanly (HTTP 200) with no missing-font or runtime errors.
  - After logging out, confirm protected document/export endpoints reject unauthenticated requests.
- [ ] **7. Responsive UI**
  - Inspect `/dashboard` and `/records/candidates` at **Desktop** (`~1440×900`), **Tablet** (`~768×1024`), and **Mobile** (`~390×844`).
  - Confirm no horizontal overflow, broken navigation, overlapping controls, or unreadable text.

### Updated Readiness Verdict
- **Status:** **CONDITIONAL GO — Pending Manual Browser Smoke Test**
- **Exact Remaining Tasks Before Deployment:**
  1. Execute the manual browser smoke-test checklist above on `http://localhost:3000` and record any findings/PASS evidence, then safely stop the local `next start` server.
  2. Review and commit verified workspace changes (excluding `.vscode/`, `.env`, `data/`).
  3. Provision production environment prerequisites: production `.env`, PM2 (`ecosystem.config.cjs`), Nginx TLS (`deploy/nginx.example.conf`), automated `pg_dump` backups, and any DBA-verified Phase 4.5 data checks.
