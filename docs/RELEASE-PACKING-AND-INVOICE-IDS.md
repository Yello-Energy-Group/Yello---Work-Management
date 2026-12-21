# Packing evidence and assigned invoices

## Packing

The private stock register requires the current release ID and readiness stamp alongside the hold and exact lines for a pack request. A separately authorised warehouse caller supplies the expected pair from its protected job read. The transaction checks that pair against the saved Systems or owner confirmation and the exact reserved allocation before storing the release ID, stamp and reservation digest on each packed line.

Dispatch must use the existing authorised Projects transaction and its independent current release and Systems checks. A missing binding, a cancelled confirmation or a different release blocks dispatch even if the same products remain reserved. Keep older slips as history. Never backfill a release from today's job state. A physical return or a new packing decision requires separate evidence. No warehouse permission or dispatch action is enabled by this change.

## Assigned invoices

Sales staff intake pads positive numbers to at least six digits with a maximum of 9007199254740991. Preserve the original YEG prefix and digits and the existing three-digit WM-SALE identifiers. This format check does not issue numbers or select records. Only the current Finance assignment determines list and detail membership. Keep unavailable amounts unknown.

Run `node scripts/tests/check-assigned-id.mjs` for the local protected Finance route check. Its provider and all data are fictional.
