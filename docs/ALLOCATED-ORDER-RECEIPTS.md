# Work receipts for allocated Sales leads

Use the same Sale ID and signed revision after a failed handoff. Check for a receipt first. A received order never needs a second upload. A missing declaration and receipt after a rolled-back attempt can be retried through the assigned rep’s Sales Submission page.

Install [allocated-origin.sql](../database/review/allocated-origin.sql) in shared test after the staff-origin, supporting document, staff assessment and Sales allocation migrations. It preserves the authenticated rep and separate reviewer rules in the signed intake. The original allocator must match the profile creator and creation event. The first recipient must be the current assigned rep, qualifying rep, signed rep and contract assignee. Keep the original request, numbering, timestamp, source and exact document checks. Self-entry stays limited to referral and self-generated leads. No customer record, permission or approval is created by the migration.

Pause submissions before [restoring the original trigger](../database/review/restore-allocated-origin.sql). Restoring it blocks new allocator-created receipts. Preserve prior receipts and never replay sent orders. A disposable database reproduced the old refusal, rejected a changed recipient and produced a single declaration, order, receipt and correction origin after two sends. No Projects release.

For the separately approved [Accounts reader](ACCOUNTS-BOOKING-INTAKE.md), the [execution migration](../database/review/accounts-intake/enable.sql) checks the owner-only baseline and grants only the private server function. Run it before any new assignment. Never place a staff assignment in the migration.
