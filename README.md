# Yello Work Management CRM

Local, navigable shell for the post-approval job journey. Prepared on 2 November 2026.

Updated 9 November 2026 with Grid & Meter review workflows and a Management Sales Record backed by a shared local sample API.

The crossover front register was approved as the final layout baseline on 10 November 2026. Preserve the reviewed layout and behaviour; inside-page refinements remain a separate review. This is a local review baseline, with the integration limitations below still applicable.

Updated 12 November 2026: crossover client records now use one source-document review page with checklist, version-specific coaching scores, controlled correction proposals and existing operational controls embedded below. The source review is backend-enforced for signed orders; older sample approvals reopen until reviewed. See `docs/DOCUMENT-REVIEW.md`. PDF preview requires local Poppler (automatically detected in the bundled runtime). Replacement contract generation/e-signing and external sharing remain unconnected.

## Run

Node.js 22.13 or later; no package installation is required.

```sh
WORK_CRM_REVIEW_USER_ID=nivaa node scripts/serve.mjs
```

Open http://127.0.0.1:3114. Set `PORT` to select another port.

## Sections

Central shared workspaces: **Dashboards**, **Reports**, **Activity Logs**. These span the CRM and are not additional job stages. Their detailed contents and data connections are pending.

1. Sales Management — sales already approved by the Sales Manager and AI.
2. Grid Management — Apply Grid Application / Apply Net Meter.
3. Job Crossover Check — confirm Grid approval, Admin's STC completion in Bridgeselect and Inventory readiness; all three require checks and approval before release to Projects.
4. Job Management — allocate released jobs to installation teams; Book Jobs with Client / Book Job with Electricians and Roofing Team, including technicians.
5. Project Completion — Partial Completion / Full Completion.
6. Payment Management — STC Payment / OFP Payments.
7. Close Job — final handover and documents.

Standalone STC and Inventory sections are removed. Old STC, Inventory and Offload links redirect to Job Crossover Check. It has a signed-order register with Year/Status tabs and name/location/phone search; eight detail tabs; seven evidence checks including pricing; packing slips; and a backend Submission gate. All-green enables Submit; only a subsequent Yes confirmation releases the job into Job Management and queues draft Email/SMS. See `docs/JOB-CROSSOVER.md`. External delivery, Inventory source integration and production booking remain unconnected.

The register places boxed Status beside the client and shows source Sales Date separately from Date Sent Submission. Submit appears only after all checks pass. A persistent local worker queues one Email/SMS reminder after 24 hours of remaining fully checked but unsubmitted, cancels obsolete reminders and catches up after restart. No external message is sent until delivery services are connected.

Navigation, deep links, keyboard-accessible tabs and a mobile menu are functional. Empty states deliberately contain no invented records or totals. The journey indicates the selected workspace; it does not imply completed stages or enforce workflow gates.

## Grid & Meter review

Open `/#grid-management` for the searchable provider/status register. Open a client for Grid Approval, Net Meter Application and Payment Done. Details and attachment metadata now persist to the shared local client API; uploaded file contents remain in browser IndexedDB. Alerts refresh while the page is open. The 10-day grid target uses Sydney calendar days; the meter target uses 48 elapsed hours after confirmed payment proof, with escalation at 72 hours. These are the first-build assumptions awaiting the owner's combined review.

## Management Sales Record

Open `/#sales-management`. The eight record pages are Client Details, Project Details, Grid Details, Documents, Products, Price, Outcome and Activity Log. The register supports name/phone/address/suburb search, status and won-year filters and 20 records per page. Clients are seeded from sample leads and cannot be created from this page.

The server stores shared sample clients, immutable signed originals, approved versions, decision events and document bytes under ignored `output/client-review/`. Both `/api/clients` and the scoped read-only `/api/rep-clients` projection read those same records. Direct product/price writes, out-of-scope rep reads, stale revisions and edits to existing activity entries are rejected. A document is Uploaded only after its bytes and metadata save successfully.

The server's review context is configured with `WORK_CRM_REVIEW_ROLE`, `WORK_CRM_REVIEW_REP` and `WORK_CRM_REVIEW_ACTOR`; browser payloads cannot choose a role. This adapter is **not production authentication**. Production sign-in, the real Sales CRM shared database, live stock and external provider submissions/notifications remain unconnected. Never put real client data into the public repository or use review-role configuration as a production login system.

## Visual system

Mandatory year/date and crossover indicator rules are in `docs/CRM-STANDARDS.md`, implemented by the shared `public/crm-standards.js` helper. Current Sydney year comes first, historical years follow newest first, and future years are offered through 2030. Timestamp displays use `23 October 2026 9:30AM`. Approved crossover checks use solid bright green squares derived from saved inside-page verification.

Deep Plum `#291D38`, Petrol `#102F36`, Teal `#087B83`, light neutral content surfaces, Bahnschrift with Segoe UI and Arial fallbacks. Typography and component geometry follow the Sales CRM reference recorded in AGENTS.md.

## Scope

This dependency-free HTML/CSS/JavaScript review application uses a local Node API. The active Sales Management and Completed Sales views share `public/management.js` and the API. Confirming an installation date for an approved crossover creates a local payment record. Payment Management supports invoice drafts, verified receipt recording, follow-ups and the net-meter handoff. Production identity, live Sales CRM ingestion, inventory, team allocation, payment processing and external notification delivery remain pending.

### Local data and access

Task 9 uses a server-selected local staff identity. In PowerShell, run `$env:WORK_CRM_REVIEW_USER_ID = "nivaa"`, then `npm start`. Open `http://127.0.0.1:3114`. Restart with a different staff ID to switch reviewer. With no identity the app shows an access message. Use synthetic data on loopback. A named review instance represents one person for all requests to that process.

The initial Company dashboard and report are available to `vick`, `vinita`, `nivaa` and `nidhi`. Projects (`reginald`, `sam`) and Finance (`daniel`) have their own views. Each permitted dashboard or report lists jobs from its local workflow without filtering by rep. Dashboard access is independent of the underlying workspace actions. Rectification opens its existing Monday board, where Monday controls editing. Job Management access is deferred for named staff.

Vick initially has the Permissions sidebar entry. It saves grants and delegated Super Admin authority in a local SQLite database inside `WORK_CRM_REVIEW_DATA_DIR`. Confirmed full-access reviewers start with edit access to editable workflows. Other staff start with view access to their assigned workspaces. Separate receipt and escalation checks continue to apply. Local prototype configuration still supplies `WORK_CRM_PAYMENT_REVIEW_AUTHORITY` for those checks. Real sign-in and production identity provisioning are separate work.

The earlier workflow regression harness runs with `WORK_CRM_LEGACY_REVIEW=1` and an empty staff ID. Use `npm run check:permissions` for named Task 9 permissions.

The optional environment variables below point to authorised local JSON exports. Keep real exports, customer documents and local review state outside Git.

| Variable | Preview data |
| --- | --- |
| `WORK_CRM_COMPLETED_PROJECTS_SNAPSHOT` | Completed Projects records and source field values |
| `WORK_CRM_GRID_APPROVALS_SNAPSHOT` | Grid & Net Approvals records, including verified NMIs |
| `WORK_CRM_PAYMENT_EXAMPLES_PATH` | Read-only payment examples |
| `WORK_CRM_REVIEW_DATA_DIR` | Local working records and attachments, defaulting to `output/client-review/` |

Central Activity Logs shows locally recorded client, Grid & Meter, crossover and payment activity for Management. Production audit storage and retention are pending. See [AGENTS.md](AGENTS.md) for current workflow rules and production gaps.

## Checks

```sh
node --check public/app.js
node --check scripts/serve.mjs
node scripts/check-shell.mjs
node scripts/check-grid.mjs
node scripts/check-management.mjs
node scripts/check-crossover.mjs
node scripts/check-client-api.mjs
```
