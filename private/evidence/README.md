# Private Work evidence process

The [database lookup](../../database/review/evidence-task.sql) was installed and read back in yello-crm-test on 21 December 2026. It runs with the caller's rights. Only its owner had execution at installation. Do not replay that migration. No login, new staff rights, timer or eligible order is created by publishing this package.

## Before starting

1. Use one approved non-trial direct order with its original signed event, current Admin approval and independent departmental evidence. Both pilot ranges and historical QA approvals remain excluded. Accounts must enter a verified count and confirm the matching reservation through the separate original-session [stock workflow](../../scripts/review/systems-capture.mjs). The runner cannot do this for Accounts.
2. On an approved private Linux host, stage a read-only copy of the reviewed Work revision at /opt/wm-evidence with Node 22 or later. Install the locked dependency with `npm ci --omit=dev --ignore-scripts` before supplying secrets. Ensure direct TLS access to the test database. Never put the process or its connection in Vercel, browser code, a shared runner or the sign-out worker.
3. Provision a separate time-limited wm_evidence_runner login only after reviewing the exact job scope. Require database-enforced row restrictions on that root, signed event and matching allocations. The process needs the private source reads, transaction locks and invoker helpers used by systems-capture.mjs. Restrict inserts to staff_bridge_input, systems_packet, bridge_source, bridge_revision and bridge_evidence. Only existing bridge_evidence.withdrawn_at can change. Row locks may need column-level UPDATE on immutable IDs, with mutation blocked by policy and preservation triggers. No authority to modify stock, assignments, reviews, call events, confirmation or release. Verify both the allowed and unrelated order under that login before enabling. Environment pins and startup checks alone cannot enforce database scope. Never use postgres, service_role or a web login for the runner.
4. Supply /etc/wm-evidence/job.env from private secret storage, root-only (0600). Set WM_EVIDENCE_ROOT and WM_EVIDENCE_EVENT to the two exact UUIDs from the approved workflow, WM_EVIDENCE_UNTIL to an absolute UTC ISO instant including milliseconds no more than 24 hours ahead, WM_EVIDENCE_PASSWORD to the dedicated secret and WM_EVIDENCE_CA only if required. Login validity must end by that cutoff. Enable with WM_EVIDENCE_TEST=enabled. Never log the environment.
5. Verify the two units with systemd-analyze verify. Install one timer only after a controlled run of wm-evidence.service succeeds. Enable with `systemctl enable --now wm-evidence.timer`. Check the next invocation and alert on failure. An idle run does not prove a release.

## What to verify

The service locks one order. It refreshes changed evidence or synchronises the current saved Final Rep Voice. It emits only disabled, idle, capture, sync or a generic failure. A retry rereads the same records. An authorised Systems reviewer must still save eight checks and confirm the call. Reopen and independently confirm YES for one release. A withdrawal must block dispatch and return the order to review.

## Stop and retain history

Stop the timer before the cutoff with `systemctl disable --now wm-evidence.timer`, allow the active transaction to finish, disable the dedicated login and retire its exact scope and secret. Existing source evidence, approvals, withdrawals and releases remain intact. The owner-only lookup can remain dormant. Do not roll back stock or replay notices to stop the runner.
