# Accounts stock in protected Work

Work is the stock register. Open Job Crossover Check → Products → Inventory. The user needs a current Work Management session and staff access to the job. Accounts verifies opening counts per SKU from a count sheet. A separate reservation assignment covers the signed order revision. Count access alone cannot reserve. Reservation access alone cannot display the balance.

Match model, group, capacity and every signed quantity. A missing count is unknown. Recorded zero is valid. Unsupported revisions, missing Admin, price, Grid or electrician evidence, shortages and stale access block the operation. A confirmed reservation creates pending Systems evidence in the same transaction. Reopen the order to see the reserved quantity and use Check opening count for the remaining units. Systems still verifies all eight checks, completes Final Rep Voice and confirms release separately. Packing remains mandatory before dispatch.

## Shared test setup

Apply [install.sql](../database/review/accounts-stock/install.sql) once on yello-crm-test. It creates wm_stock and the NOLOGIN role wm_stock_runner. Keep wm_stock out of exposed schemas. Do not give the runner direct access to base schemas, grant membership in it, or grant the web app or browser access to wm_stock.

Run `node private/stock/service.mjs` on a separate private Sydney host with direct access to the test database. Use Node 22 or later and `npm ci --omit=dev --ignore-scripts`. Use a dedicated service account and private secret storage. Enable the restricted database login only for the approved test window with an expiry. Use a dedicated trust chain and TLS 1.3. Preserve client certificate verification at the service itself. Disable request body logging. Do not share the original browser token, cookie or login key with the service.

| Location | Required settings |
| --- | --- |
| Private host | WM_STOCK_PRIVATE=enabled, WM_STOCK_BIND (defaults to loopback), WM_STOCK_PORT, WM_STOCK_DB_CA, WM_STOCK_PASSWORD, WM_STOCK_BINDING_KEY (independent random 32 bytes as base64url), WM_STOCK_CERT, WM_STOCK_KEY, WM_STOCK_CLIENT_CA, WM_STOCK_CLIENT_FINGERPRINT (uppercase SHA-256 with colons) |
| Shared Work preview branch only | Protected reads and Admin review enabled, WORK_CRM_STOCK=enabled, WORK_CRM_STOCK_ORIGIN (exact HTTPS origin), WORK_CRM_STOCK_CA, WORK_CRM_STOCK_CLIENT_CERT, WORK_CRM_STOCK_CLIENT_KEY |

Use PEM certificate chains and keys. Without the enable flags both components stay off. The web process verifies the original session before and after each command. The private process rechecks the same session digest, actor, provider session, grant, job and task in the database transaction. Never substitute the evidence timer or a trial order login.

## Acceptance and shutdown

Use one eligible direct, unamended order with an independently verified count sheet. Reopen the saved quantities and check one pending Systems record. After testing, end the assignments, remove the web flag, redeploy the protected preview and stop the service. Apply [disable.sql](../database/review/accounts-stock/disable.sql) to close the login and remove schema access. Retire credentials. Retain stock history and Systems evidence. Disabling access does not cancel reservations.

## Protected on-demand Sydney preview

Use this path only for the shared test project. Leave the standalone certificate-based client disabled when using Vercel. No additional always-on machine is needed for this path.

1. Keep Vercel authentication enabled for every domain on both projects. Restrict the service’s trusted sources to Work preview → stock preview. Verify the dedicated stock preview is READY in syd1, belongs to yello-work-stock-test and has a preview target. Never use a production-labelled deployment. Bind only that verified preview to yello-work-stock-test-preview-yello-energy-group.vercel.app before publishing the Work client.
2. Leave WORK_CRM_STOCK unset. Verify the Work branch alias and its exact build. Under private/stock/on-demand install the locked packages with `npm ci --omit=dev --ignore-scripts`. Run `node bundle.mjs <Work-deployment-ID>` to pin the current Work build. Publish only the files listed in manifest.json from bundle/ to a protected stock preview. Verify the target before assigning its preview alias. The default package cannot open a database connection.
3. GET /api/accounts-stock/ready on the canonical protected Work preview must return stock=identity. This checks signed workload identity only. The service accepts the exact project, owner, preview and deployment. Rebuild the pin after any Work redeployment. Do not forward cookies, log tokens or use a protection bypass.
4. Before testing database connectivity, confirm the shared project's Sydney pooler and trust chain and the restricted wm_stock_runner login with a fixed expiry. Keep STOCK_DB_CA, STOCK_DB_PASSWORD and an independent 32-byte base64url STOCK_BINDING_KEY in the stock service's preview secret store only. Never set a service role key. Prepare an enabled package only within an approved test window with `node bundle.mjs <Work-deployment-ID> enabled`. Verify stock=connected before enabling the Work branch client. This result does not prove an assignment or a successful reservation.
5. Set WORK_CRM_STOCK=preview-oidc only on the shared Work preview branch for the authorised test. Verify the new build, update the stock package's exact Work deployment pin and repeat the connection check. The service denies other builds. Verify one eligible order using the separate permissions described above. No stock on an unassigned order.

To stop, move the service preview alias to a verified disabled package, disable the restricted database login and retire its connections and credentials. Remove the Work branch flag and redeploy. Retire the task assignments. Retain stock events and Systems history. Never repoint either preview at a production deployment.

