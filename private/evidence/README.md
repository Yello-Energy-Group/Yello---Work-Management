# Private Work evidence process

The [database lookup](../../database/review/evidence-task.sql) was installed and read back in yello-crm-test on 21 December 2026. It runs with the caller's rights. Only its owner had execution at installation. Do not replay that migration. No login, new staff rights, timer or eligible order is created by publishing this package.

On 21 December the isolated Windows rehearsal used a loopback PostgreSQL 17.12 cluster, a temporary SCRAM login and one fictional order. The runner used the same transaction code and scoped views below. Readback confirmed the role was disabled before shutdown. This did not run the Linux timer, test a hosted TLS connection or enable shared staff access.

## Before starting

1. Use one approved non-trial direct order with its original signed event, current Admin approval and independent departmental evidence. Both pilot ranges and historical QA approvals remain excluded. Accounts must enter a verified count and confirm the matching reservation through the separate original-session [stock workflow](../../scripts/review/systems-capture.mjs). The runner cannot do this for Accounts.
2. On an approved private Linux host, stage a read-only copy of the reviewed Work revision at /opt/wm-evidence with Node 22 or later. Install the locked dependency with `npm ci --omit=dev --ignore-scripts` before supplying secrets. Ensure direct TLS access to the test database. Never put the process or its connection in Vercel, browser code, a shared runner or the sign-out worker.
3. As the private database owner, generate and review `evidenceScope(key,until)` from [scope.mjs](scope.mjs). Supply the exact root, eventId, sourceId, sourceVersion and orderVersion from the approved intake and the UTC cutoff below. Run the complete output once in one transaction. It reserves the non-login role wm_evidence_runner and one private wm_evidence schema. Existing role or schema, a trial order, unknown source, incorrect cluster or wider schema access must abort the transaction. Never replace an existing binding to make installation pass.

   Inspect effective privileges before setting a short-lived password and enabling LOGIN through private secret management. The role may read only the filtered workflow views and use the scoped helpers. It may insert evidence projections and withdraw the scoped stamp. The lock_only columns are non-writable expressions for row locking. Demand for other orders sharing an SKU is aggregated without other job identifiers. Verify denial of unrelated work, direct base reads, stock writes, decision changes and release operations. Never give the login base schema access, employee permissions or web credentials. The scoped views and helpers are test-only. A subsequent job requires a separately reviewed binding.
4. Supply /etc/wm-evidence/job.env from private secret storage, root-only (0600). Set WM_EVIDENCE_ROOT and WM_EVIDENCE_EVENT to the two exact UUIDs from the approved workflow, WM_EVIDENCE_UNTIL to an absolute UTC ISO instant including milliseconds no more than 24 hours ahead, WM_EVIDENCE_PASSWORD to the dedicated secret and WM_EVIDENCE_CA only if required. Login validity must end by that cutoff. Enable with WM_EVIDENCE_TEST=enabled. Never log the environment.
5. Verify the two units with systemd-analyze verify. Install one timer only after a controlled run of wm-evidence.service succeeds. Enable with `systemctl enable --now wm-evidence.timer`. Check the next invocation and alert on failure. An idle run does not prove a release.

## What to verify

The service locks one order. It refreshes changed evidence or synchronises the current saved Final Rep Voice. It emits only disabled, idle, capture, sync or a generic failure. A retry rereads the same records. An authorised Systems reviewer must still save eight checks and confirm the call. Reopen and independently confirm YES for one release. A withdrawal must block dispatch and return the order to review.

## Stop and retain history

Stop the timer before the cutoff with `systemctl disable --now wm-evidence.timer`, allow the active transaction to finish, disable the dedicated login and retire its exact scope and secret. Existing source evidence, approvals, withdrawals and releases remain intact. The owner-only lookup can remain dormant. Do not roll back stock or replay notices to stop the runner.
