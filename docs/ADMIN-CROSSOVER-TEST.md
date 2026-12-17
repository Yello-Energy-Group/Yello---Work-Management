# Admin review and crossover rollout

This is review code for the protected test project. The hosted image excludes these files. No endpoint, release permission or new staff assignment is enabled by this commit.

1. Check the existing time-limited Systems designation table against `database/review/cross-bridge-authority.sql`. Do not recreate it or extend an existing window.
2. The independent `database/review/admin-order-events.sql` migration adds a private view for the original signed upload and supporting file digests, plus append-only order assignments, revocations and review events. Require an empty initial state, no browser or preview grants, and rollback on any mismatch. Preserve audit history once used.
3. The trusted service must verify the original session, actor and exact order assignment for each Admin action. Supply the shared Admin order model and checklist to `scripts/review/admin-order-store.mjs`. Never give the web role direct access to these tables or return the internal record. Store the review, six checks and explicit decision individually. Keep later operational files out of the original signed checklist.
4. Keep `database/review/cross-bridge-release.sql` offline until the owning workflows save and verify Grid, STC, inventory, Accounts, corrections, outstanding resolutions, Systems checks and the final call. Call the evidence writer inside the same root-locked transaction as each source change. Only the initial accepted revision is supported. A changed source must invalidate readiness before scheduling.
5. Only after those bindings are verified, connect the protected same-origin confirmation action to the server session and the scoped database function. Require an explicit YES. Retry the original challenge after a lost acknowledgement. Confirm exactly one release in Projects. No historical pilot or simulated event qualifies.

Offline verification used an in-memory PostgreSQL-compatible database, fictional uploads and simulated authentication. It covered saved checks and approval replay, file changes, revocation, mismatched sessions, expired confirmation and retry. A real eligible order and staff sign-off remain required.
