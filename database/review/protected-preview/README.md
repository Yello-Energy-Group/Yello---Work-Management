# Protected Work, stock and database preview source

This is an inactive review package for the 1 January 2027 Sydney rehearsal. It does not change app startup, install SQL or provision users. Keep it out of deploy images. The companion package is in the Sales handoff under `supabase/manual-review/protected-preview`. The two packages must advance together.

## Check the source

Run `node verify.mjs` in this directory with the baseline commit available locally. For each named output in `files.json`, `base/` means a file at the pinned Git revision. `source/` means a complete replacement stored here. The file name on the left gives the destination within that component. The hashes cover LF-normalised text and unchanged binary bytes. Identical source may be shared across the two containers. Build only from an explicit file list, never from the repository root.

The rehearsal verified one direct submission, one receipt, one corresponding signed order and a Management read through Job Crossover Check. The preview and server logins have since been retired. The original private build settings are omitted. Tokens enclosed in `@@` identify required private build inputs. Never supply credentials in source, trust client-provided settings or use this package as a production launcher. Keep all deployment and database guards in place.

## Work and private service

The manifest pins 87 web inputs and 73 private service inputs separately. The Finance checkbox labels and scheduling changes are included. The web service needs an authenticated Management session and an active job grant for the Sales register. Crossover intake has its own scope. A delivery grants neither staff access nor operational release. The protected service accepts only the designated Work workload, including its exact deployment ID. Recheck this ID and both container outputs after every rebuild. Only the private connection was exercised in this run.

The verified baseline was 38fd9d0. Keep subsequent changes from 7728e3d in the main checkout. The newer phone search, individual contact shortcuts, order references and repeat purchase rules require a new integrated review. Preserve the signed Sales Date and exclude reps from both Sales registers and their APIs.

## Database

Nine review inputs describe a new installation, validation, checkpoint and withdrawal. These are separate from application source and automatic migrations. No database is selected. The denied-cluster tokens stand for mandatory private exclusions. Never omit those exclusions or use a cluster identifier alone to verify a target. Use the separately authorised installer with an independently verified destination, fresh metadata checks and a restore plan. Do not run the new installation on an existing project. Withdrawal closes access and must preserve signed versions and receipts. It does not restore a backup.

## Rollback

Removing this review directory changes no running application. If a future release uses these inputs, stop new intake first, reconcile each receipt and preserve existing orders. Roll back only to a compatible pinned app, database and private-service set after verifying access and evidence. Never resend historical notices.
