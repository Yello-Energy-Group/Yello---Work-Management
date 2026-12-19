# Admin review and crossover rollout

## Staff Accounts check

Go to Documents → Project review → Price and extras on the assigned order. Compare the saved figures with the signed original before confirming. The check supports Work version 1 following direct delivery, including after a verified Sales return, with Cash, Bank or Bank + Cash, an explicit deposit term and no extras. Missing amounts, name-only extras and financing stay outside this workflow. A price confirmation records no receipt, settlement or Projects release.

Install [staff Accounts](../database/review/staff-accounts.sql) only after staff final approval, crossover withdrawal and the existing Accounts ledger. The migration gives no application access. Activation needs execution for the private server and a named, time-limited staff_accounts_scope matching the actor, event and exact approval. The reviewer must already have current assigned Admin access. Finance QA, a QA order and an Admin decision alone do not confer this authority.

The server computes the signed price digest. Confirmation and withdrawal append to accounts_event and invalidate any current handover for that version. The crossover reader checks the latest decision against its designation at the time of recording. A later withdrawal supersedes the earlier confirmation. Access revocation and withdrawal of a price decision are separate actions. For rollback, stop access through staff_accounts_revocation and retire server execution rights. Keep the decision history and withdrawal protections.

## STC evidence after Grid

Use the existing assigned Admin order. Both externally sent Grid notices must be recorded against the same approved version. The STC section also requires a separate active assignment for that approval. An Admin or Grid assignment alone cannot authorise the work.

1. After the staff Grid and crossover withdrawal migrations, install [staff STC](../database/review/staff-stc.sql) in the approved test environment. Check the exact function fingerprint, private table rights and withdrawal trigger before any separate server execution grant or staff designation. Installation grants no application access. The preview stays disabled without both.
2. Save the allocated electrician, then the BridgeSelect application reference and its supporting PDF, PNG or JPEG. The same private page viewer and 3 MiB limit apply. Reopen and check the record before explicitly locking the electrician. This records a staff decision. The CRM does not contact BridgeSelect or certify the application.
3. Changing an allocation after the reference or a prior correction requires fresh evidence of the change. It clears the current reference and lock. Replacing the application evidence also clears the lock. History is retained. The source edit withdraws any current crossover snapshot and cancels pending confirmation. A new snapshot must cite the latest lock, document ID and digest, renewed STC verification and final call.
4. To stop access record the exact scope in staff_stc_revocation and retire server execution rights as appropriate. Preserve the ledger, files and withdrawal protections. Accounts milestones, independent Systems decisions and Projects submission require their own workflows. No test order becomes eligible.

## Assigned staff approval and Grid evidence

Work order version 1 can start with a later Sales revision. The private `first_direct_intake` view requires a continuous Sales history on the same sale and rep. Each earlier submission must have outstanding items, a rep declaration, an independent assigned return before the next submission and no receipt. The corrected submission must qualify for direct delivery on its own. An existing Work order still requires the separate signed amendment process. Keep both version numbers in the register, detail and evidence checks. Register visibility requires its own record grant.

For staff intake install [the receipt trigger](../database/review/admin-staff-origin.sql) after Sales staff qualification and the signed price baseline, before admitting any staff. Both direct and Management-approved staff receipts must capture their correction origin in the same transaction. Missing creation, qualification, rep assignment, upload or verification evidence aborts the receipt. The trigger grants no access and backfills nothing. On rollback, pause staff intake first. Preserve the trigger and ledger until all accepted receipts are reconciled.

For an exception sale, the independent reviewer must have an exact assignment through receipt time. The original signed submission and its exceptions stay intact. Assigned Admin staff can raise and resolve clarifications. Closing a clarification never clears a Sales exception. Only the direct path qualifies for the staff final approval workflow below.

The protected Admin checklist contains a separate staff path. It stays hidden without authority. The signed-price baseline, active original-user session, current Admin assignment, verified correction history, six current document checks and a named final approver for that evidence are required. Only an initial direct signed order with no exceptions qualifies here. Reserved test identities, Monday trials and orders with any QA final designation remain ineligible after expiry or revocation.

1. Deploy the compatible reader first. For an authorised test installation, apply the staff receipt trigger and private view above, then [staff final](../database/review/staff-final.sql) and [staff Grid](../database/review/staff-grid.sql) after the signed-price and correction guards. They install no assignments or execution grants. Confirm the exact function fingerprints in the server exchange, private table permissions and row security. Any later execution grant must cover only the matching functions for the private preview server.
2. Before activation, establish the signed receipt and correction origin through authorised staff intake. The test lead trigger cannot establish this for staff. Bind the existing Admin assignment, order event, actor, evidence digest and bounded window in staff_final_scope. Once approved, staff_grid_scope requires the exact recorded approval action, order event and separately authorised current Admin actor. Never convert a QA designation.
3. Record the welcome email and SMS separately after staff send them externally. Upload the application and, for Complex work, the VRC, Site Legend and SLD together. Endeavour requires Australian lodgement confirmation. Save the approval number and letter before recording the two client notifications. The audit time records entry. It does not prove provider delivery. No action sends a message or opens Projects.
4. PDF, JPEG and PNG files must each be at least 100 bytes and total at most 3 MiB per save. Check that pages reopen under the current assignment. Roll back access by recording Grid and final revocations and withdrawing server execution rights as appropriate. Retain approvals, events and private files. Never replay external communications.

Disposable PostgreSQL-compatible checks covered the protected handler, replay, revocation, file rollback and QA separation. The renderer subprocess was simulated. Real staff assignment, hosted file handling, and downstream Systems verification still need acceptance.

## Signed price handoff in the test preview

Deploy the Work reader first. It recognises the original Admin function and the version in `database/review/signed-price-details.sql`. Apply that transaction after the Admin transcription, correction and final QA migrations. Verify the two function fingerprints, private row security and unchanged privileges before deploying the matching Sales form. The transaction does not backfill previous orders or grant access.

For assigned Admin review, show the original OFP price separately from the transcribed OFP balance. Keep historical evidence fingerprints unchanged. New submissions carry explicit amounts for discount, OFP balance, total extras, extras included or discounted, extra balance and final OFP balance. Payment notes are optional. Missing amounts or mismatched signed totals require Management review. A signed deposit is a contract term. No receipt or release follows.

If the release fails, stop new uploads and retain the private evidence and compatible Work reader. Earlier Sales forms lack the balance fields and must go to Management. Never replace an existing signed submission.

The protected test image includes assigned Admin review and separate staff and QA price controls. Staff activation and Systems release remain pending.

### Pre-release evidence

The [private staff reader](../scripts/review/bridge-staff.mjs) replays the current Admin decision and correction history and requires a completed Grid chain and the current electrician lock. Sales retains the original Site Legend. Complex Grid work uses Grid Site Legend from the exact application event. The [writer](../scripts/review/bridge-evidence.mjs) checks the private assignment registry, event IDs and file digests before accepting the projection. Install the staff final, Grid and STC schema before using this writer. Missing registries deny verification.

These modules stay outside the web image. The reader returns Admin's revision, the exact Grid and STC events and the latest Accounts decision. The owning transaction must still supply a shared revision at least as recent as that decision, inventory, independent Systems checks and Final Rep Voice. The reader grants no access and cannot release a job.

The private [resolution reader](../scripts/review/bridge-resolutions.mjs) is outside the web image. Under the same order lock, the [release writer](../scripts/review/bridge-evidence.mjs) checks the enrolled origin, recomputed signed source, current Admin revision and correction history. Each outstanding Sales item must have a current verification tied to its exact position, assigned actor, evidence, document, approval and version. A withdrawn decision, unknown item, competing version or unverified history blocks release. A QA final designation permanently excludes the order.

Before enabling release, bind the current operational record and confirm each source event with its owning workflow. These readers cannot supply missing Grid, electrician, inventory, Accounts or Systems decisions. Do not substitute a QA amount check or a signed deposit for settlement.

Both offline approval stores require the same independent correction check. While holding the order lock, call the correction owner with the exact root, event, source, source version, order version and current Admin revision. Require an exact match, verified status and zero unresolved corrections before approval and after saving or reopening it. Every correction writer must take the same lock. The local review array and the Sales exception list cannot establish that the correction history is complete. Keep approval disabled until all sources and staff permissions are verified.

### Final Admin decision for an isolated QA order

The [test decision function](../database/review/admin-final-qa.sql) starts without execution rights or approvers. Install after correction history on the matched test database. Allow only the private preview server to execute it. Independently designate the approved existing Admin assignment for the exact initial, direct test order, evidence digest and original expiry. Keep designation details outside Git. No history backfill.

Require a current original session, zero Sales exceptions, verified correction history, six current page confirmations by the assigned reviewer and explicit Yes. Recheck after saving under the order lock. Reopen after a lost response. The approval is terminal and separate from Accounts, Systems, messages, scheduling and release. Older, amended, historical and outstanding-item orders remain outside this trial.

To stop decisions, record a revocation against that final designation. Keep the reader and audit history intact. Before a first decision the previous web build can be restored. Once a decision is stored, retain a compatible reader and fix forward.

The test-schema [release migration](../database/review/cross-bridge-release.sql) requires the QA designation registry. Its order guard checks the entire root, including designations that have expired or been revoked. The [Accounts migration](../database/review/bridge-accounts.sql) checks the same exclusion and requires the approval to belong to the exact signed event. Run the release migration before Accounts, with both execution paths disabled. The guard denies new Accounts confirmations, bridge evidence, preparation and submission for the isolated order. Retain withdrawals and cancellations. A missing registry must block activation. Absence from the registry never establishes departmental authority or eligibility.

### Assigned Management clarifications

Install [the append-only store](../database/review/admin-correction-history.sql) on the matched test baseline before the web build. Only the private preview server needs execution on wm_access.wm_admin_corrections. No web role may read or write the tables. Establish an exact starting point only for a verified new order or independently reconciled history. Missing enrollment means unknown. Keep older orders and prior approvals intact.

The [optional direct-intake migration](../database/review/admin-direct-origin.sql) is a separate test-only change to the Sales receipt transaction. Verify the lead form, qualification, reservation, upload, rep verification, intake view and document reader against the tested versions before installing. It records provenance only for a new direct first revision with the original qualified lead, creation event, active rep and reservation, original uploaded document and verified details. Historical imports, missing links and Management exceptions stay outside this path. It supplies no staff assignment or operational clearance. [Rollback](../database/review/admin-direct-origin-rollback.sql) stops future capture and retains every saved receipt and correction.

In the assigned review, undo a saved check before raising a Revision. Confirm the notes explicitly. An open clarification blocks that check and approval. Resolving it with a reason preserves both events and requires fresh evidence. Every confirmation checks the correction sequence and the page proof. This path cannot apply signed changes, resolve Sales exceptions, respond for the rep, send a notice or release work. Rep conversations, amendments and general staff approval still need separate integration.

Roll back the web build before revoking execution of this function. Preserve history and the database check guard. A prior web build cannot display new clarifications and must not be used to approve orders.

### Client, site and instructions · 19 December

Pair the protected Sales upload with [the test-only upgrade](../database/review/admin-transcription.sql). Compare the current function fingerprints before installing. The transaction verifies both resulting functions. The web server accepts the exact upgraded Admin reader only. During a changeover, hold new uploads and Admin saves until both previews match. No account, table or role grants are part of this upgrade.

Only the assigned order review receives the 13 transcribed fields. Match the original upload, actor, session and digest through the accepted submission. Do not expose the transcription through general Management intake. The original snapshot and the evidence stamps of previous orders remain unchanged. Confirm the applicable details against the actual signed page and supporting documents. Unresolved differences still block handover.

If either preview fails, pause the affected flow. Before any new submission or review, restore the prior function definitions from the verified baseline and revert both preview builds together. Retain the nullable column, all originals, receipts and review events. Once a new transcription is in use, keep its reader and evidence intact and fix forward. Never replay an order to populate missing fields.

On the one-minute crossover refresh, discard the previous page and proof. For the same signed-in account, session generation, route and review revision, restore the selected check and request the same document page again through the protected reader. A denied read must leave no document visible. Never store a document in browser storage. Distinguish absent form fields from information available only in an attachment. A missing required fact stays open.

Admin, Accounts and Systems use the same signed field mapping. For direct orders the private reader must match the original submission, rep, upload session and contract digest before including a checked deposit. Preserve zero. An unknown deposit remains absent. A changed or missing amount relative to saved evidence must block verification. The contract deposit does not establish a payment. Require the Sales verification table and the authenticated original-upload view before enabling this reader. Do not grant the web role table access.

1. Check the existing time-limited Systems designation table against `database/review/cross-bridge-authority.sql`. Do not recreate it or extend an existing window.
2. The independent `database/review/admin-order-events.sql` migration adds a private view for the original signed upload and supporting file digests, plus append-only order assignments, revocations and review events. Require an empty initial state, no browser or preview grants, and rollback on any mismatch. Preserve audit history once used.
3. The trusted service must verify the original session, actor and exact order assignment for each Admin action. Supply the shared Admin order model and checklist to `scripts/review/admin-order-store.mjs`. Never give the web role direct access to these tables or return the internal record. Store the review, six checks and explicit decision individually. Keep later operational files out of the original signed checklist.
4. Keep `database/review/cross-bridge-release.sql` offline until the owning workflows save and verify Grid, STC, inventory, Accounts, corrections, outstanding resolutions, Systems checks and the final call. Call the evidence writer inside the same root-locked transaction as each source change. Only the initial accepted revision is supported. A changed source must invalidate readiness before scheduling.
5. Only after those bindings are verified, connect the protected same-origin confirmation action to the server session and the scoped database function. Require an explicit YES. Retry the original challenge after a lost acknowledgement. Confirm exactly one release in Projects. No historical pilot or simulated event qualifies.

Offline verification used an in-memory PostgreSQL-compatible database, fictional uploads and simulated authentication. It covered saved checks and approval replay, file changes, revocation, mismatched sessions, expired confirmation and retry. A real eligible order and staff sign-off remain required.

## Protected service dependencies

The [Grid test](../database/review/qa-grid.sql) uses an independent designation on an already isolated QA approval. Its four events represent simulated welcome email, SMS, Standard Grid application and approval. Each document action requires the exact one-page QA PDF rendered for this session and stage. The private operator preloads two reviewed files, locks their scope to the selected trial and allows only the server function. Revoke through `qa_grid_revocation` and retire the server execution permission after the trial. Keep this ledger separate from external delivery, genuine applications, STC, meter work, booking and release. Production still needs staff-supplied evidence and the approved provider-specific checks.

For isolated QA orders, `qa-accounts.sql` adds a separately assigned price comparison after final QA approval. The only eligible case is a complete direct first revision with a supported non-finance payment method and explicit zero extras. Use Documents → Project review → Price and extras. Compare the signed original before confirming. A withdrawal appends a decision and preserves the earlier evidence. Neither action changes the Admin decision, records payment nor releases a job.

The installer grants no access. Enable only the named private function for the preview server, with a separate expiring designation tied to the exact approval, existing Admin reviewer and revision. Revoke the designation through `qa_accounts_revocation` and remove execution permission when testing ends. Keep the isolated history out of operational Accounts and Systems.

The first two storage migrations are present in the test project. No eligible orders existed at the latest count. Do not extend the QA designation to manufacture access.

- After the Admin event tables, review `admin-order-rpc.sql` and `admin-document.sql` separately. Both deny application execution by default. Bind the private store to the validated native session and a trusted count of unresolved corrections under the same order lock. Use one read-committed transaction for replay, append and recheck. Do not expose its internal projection.
- For viewing, supply the selected digest from the server, render through the isolated hosted document renderer and recheck in a fresh read-only transaction. Use the document-specific reply size limit for base64 files. Deliver only a rendered page with private, no-store headers.
- The release function now depends on `bridge-accounts.sql`. Install both only as a reviewed set before any execution privileges. Accounts confirmation covers the exact signed price and extras. It does not establish payment or settlement. The owning service must verify the independent Accounts designation, persist the revision and run the writer in the same transaction. Withdrawal cancels pending confirmation and preserves history.
- The hosted process still needs narrow database operations and verified correction, operational evidence and staff bindings. Do not solve this by giving the web process direct table permissions. Disable the action routes and revoke their execution rights to roll back. Retain event history and receipts.
