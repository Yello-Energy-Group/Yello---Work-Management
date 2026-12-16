# New orders for crossover

Patrick authorised all active Work Management managers to receive newly approved sales for crossover review on 17 December 2026. Use Admin Management → Job Crossover Check in the protected test preview. Existing roles and assignments are unchanged. This queue is read-only. It cannot mark a check, issue an invoice or release scheduling.

## Source and privacy

Use the original Sales handoff receipt and matching signed order, declaration, client and version. A fully checked submission is direct. Outstanding items require the separate approved Management decision. A returned, pending, ambiguous or historical trial submission is excluded. An existing release or superseding signed order removes the order from this initial queue. Use the exact version in detail links. The list contains the outstanding count, while the detail shows the recorded items.

The private approved_intake view preserves the original Sale ID, receipt and Sydney creation day for future Accounts intake. No Finance assignment, debt, invoice, notice or booked date can be inferred. Every read requires an active native manager, current reviewer version and matching original-user sessions. A change during reading fails closed. No browser role has direct read permission.

## Test rollout

The SQL in database/review/manager-intake.sql is for the specified test project only. It refuses an existing non-historical receipt at installation. Do not rerun against an active queue. Keep test data separate from production. Verify the protected routes with node scripts/check-manager-intake.mjs. Verify positive intake on the next authorised new signed order. Do not use an archive order to populate the queue.

To suspend, revoke execution of wm_access.wm_access_intake(text,uuid,uuid,uuid,integer,integer) from wm_preview_app. Revert the UI and remove the trial function and view only after checking dependencies. Preserve all Sales receipts and order versions.
