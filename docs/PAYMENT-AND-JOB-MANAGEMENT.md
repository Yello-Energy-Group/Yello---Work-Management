# Payment and Job Management · developer handoff · 30 November 2026

## Payment Management

Each approved sale creates one payment record. Route that record through these mutually exclusive registers.

| Register | Membership |
| --- | --- |
| New Clients | Approved order awaiting an installation date. |
| Client Ready | Installation date entered or installation completed. Invoiced jobs, escalations and debt collection stay here while payment is due. |
| Completed Clients | Payment confirmed complete and recorded balance zero or in credit. |
| Previous Years | Earlier register year, including outstanding balances. |

Use the Sydney calendar year. Month defaults to All Months. For register dating use invoice sent date, then the latest installation date, booking date, payment date or creation date as available. Undated items stay visible in the current-year All Months view.

Keep Client Name first, with contact icons and Client ID. Show status, install and invoice dates, payment needed, pay mode, total, paid, balance and days overdue from invoice sent. Show a recorded Cash + Bank split. Keep unknown allocations visible. Open Balance shows Bank, Finance, Cash, unallocated funds and total. Escalated Payments is a subset of outstanding work. STC, Extra and OFP each show total, paid and balance.

In a payment record, keep contact icons in the header and Payment Details beneath the left-hand steps. The selected step opens on the right. Preserve step identifiers so saved notes stay with their original step.

1. Send Documents
2. Contact Client
3. Escalation Request
4. Debt Collection
5. Payment Complete
6. Net Meter Request
7. Payment Work

Payment Work shows OFP, STC and Extra separately. Authorised CRM users can revise a final amount with a reason. Preserve verified receipts, the original issued invoice and adjustment history. Withdraw a prepared unsent package when its amounts change. Recalculate the outstanding balance and settlement eligibility. Grid uses the verified client settlement date shown under Net Meter Request.

## Sales, Installation and Grid ownership

Sales supplies the approved order. Installation supplies the booking and completion dates, and supports both partial and full completion. Record the actual installation date at full completion. Accounts owns receipt verification. Grid Admin owns acknowledgement and meter submission under the [Grid Management rules](GRID-MANAGEMENT.md).

## Job Management

Current Jobs has three views with shared search, stage, rep and response filters. Register shows one row per job. Kanban groups active jobs by their next outstanding milestone. Client Journey shows one column per open job with its current stage, applicable milestone count, status and recorded dates. Open the job from its client name. Signed-off jobs move to Closed Jobs.

## Preview and verification

The Monday payment preview stores amount adjustments and notes in the current browser. CRM payment work uses the server. Keep Monday customer snapshots, local review records and credentials outside Git.

To add the three fictional job examples locally, initialise the local preview once, stop it, run `node scripts/seed-local-job-preview.mjs` and restart it. The script targets `output/client-review/clients.json` and skips existing demo IDs.

Run the package check suite, `node scripts/check-client-api.mjs` and `node scripts/check-grid-completion.mjs`. For a UI check, open Job Management → Client Journey, then open a payment record → Payment Work and Net Meter Request.
