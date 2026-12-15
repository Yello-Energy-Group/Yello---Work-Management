# Protected data boundaries

The review modules are excluded from the web image. No import, permissions, new service or database migration is part of this change.

## Visits

Use the exact job, signed versions, release and readiness stamp with a distinct visit ID and revision. Only current heads may appear on a Sydney calendar. A proposal, booking or dispatch is insufficient to prove physical completion. A completion cannot predate the visit it verifies. A crew assignment alone does not verify attendance.

## Accounts

The existing assigned invoice reader determines membership. Issuance, delivery, lender payout, co-pay and completion require separate Accounts evidence. Validate each recorded day against its timestamp in Sydney. Never age from an invoice placeholder, lender-only balance or contradictory verified completion. Do not turn historical payment labels into receipts, notices or downstream clearances.

## Archives

Keep the hosted provider disabled for archive reads until the private original-user path, separately expiring board designations and server-only manifest storage are verified. Check complete list membership before filtering. Keep archive year separate from Sales Date. Show only the approved five historical fields per board alongside the exact board and item identity. Reject extra fields at the reader boundary. Recheck authority after reads and deny access on revocation. Keep raw records and manifests outside the repository.

Run the four offline checks under scripts/tests named check-schedule-visits, check-accounts-register, check-monday-history-reader and check-archive-labels with Node. These checks use fictional examples. They do not establish live data availability.
