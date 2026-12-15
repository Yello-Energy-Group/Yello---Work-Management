# Private test sign-out worker

These units require a separate private Linux host with systemd. Publishing this directory does not start a worker. The web image excludes this directory. Do not add a web route, install a second timer or run the local development server.

## Before enabling

1. Verify the approved handoff revision, the protected branch origin pinned in run.mjs and the yello-crm-test database. Confirm no other consumer is running. Check that wm_preview_worker can execute only pending and finish among wm_access operations. The app role must lack pending. Compare SHA-256 of the UTF-8 pg_proc.prosrc bodies to the reviewed test versions below. Stop on drift.

   - wm_access.wm_access_pending() — 9e95aea01e723fcb61161c1bfeb0345e45dcdd1119fe8d0645c0c5c81a42ff45
   - wm_access.wm_access_finish(text,boolean) — 6f3fefb05622cae2d300a7838af50ee42645044da38a910e315937526652abac

2. Stage the immutable release at /opt/wm-signout with Node 22 at /usr/bin/node. Run npm ci --omit=dev --ignore-scripts before injecting credentials. Keep code read-only to the service. Run node private/signout/check.mjs offline.
3. Use private secret management to supply /etc/wm-signout/worker.env readable only by root (0600). Supply WORK_CRM_WORKER_PASSWORD for wm_preview_worker and the same WORK_CRM_SESSION_KEY version as the preview. Match WORK_CRM_HOSTED_ORIGIN, WORK_CRM_SUPABASE_PROJECT_REF, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, WORK_CRM_DB_HOST and optional WORK_CRM_DB_TLS_CA to that release. Never copy the web password, service credentials or a database URL. Do not log the environment.
4. Install both unit files under /etc/systemd/system. Run systemd-analyze verify on both files and systemctl daemon-reload. The first start performs real test queue work, including cleanup of expired entries and retirement of invalid sessions. Start only after verifying the bindings. Use systemctl enable --now wm-signout.timer on one host. Each run handles up to eight leases. The same service cannot overlap itself.

## Acceptance and rollback

Verify at least two timer starts, advancing worker call counts and no accumulating overdue retirements. Confirm a controlled test sign-out denies the old cookie immediately. Use the offline check for outage simulation. Never induce a shared outage. An idle batch proves connectivity only. A confirmed count requires provider HTTP 204 and a database acknowledgement. Other outcomes exit nonzero, even when provider expiry may permit cleanup. Alert on missed runs, repeated failures and persistent full batches. Retain aggregate counts only.

Disable with systemctl disable --now wm-signout.timer and let any in-flight service finish. Preserve the queue and existing local retirement. Restore the last approved release and matching key before restarting. Never manually clear pending rows or reactivate a session.
