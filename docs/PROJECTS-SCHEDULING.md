# Protected Projects scheduling

This release is for the protected Sydney Work branch preview and yello-crm-test only. Production and the isolated prototype are separate. The launch switch is WORK_CRM_PROJECT_PLANNING=enabled on the preview branch only. Without it the original access profile applies. Neither profile accepts the other's database definitions.

The authenticated Projects role needs either a live coordinator assignment on a current released job with its staff grant, or a separate roster manager assignment. Management, invoice entitlement and a URL never confer Projects rights. Only the roster manager can maintain availability. Roster authority by itself provides no job access. The coordinator sees assigned released Jobpacks, can plan visits and can select available crews for a dated visit. Keep signed pricing, payments, archived documents and unrelated jobs out of the response.

The protected route is #install-management/job-scheduling. A proposal is unconfirmed. Require evidence of customer confirmation with the exact work and date, method, reference and explicit visit purpose. Reconfirm after moving. Keep cancellation and earlier visits in history. Preserve unknown purpose for older records. Assignment, booking and selection do not send messages, dispatch anyone, prove installation or trigger settlement. Only order version 1 is supported here. Leave amended orders locked until their current release and visit linkage is verified.

## Release and recovery

Use the matching server build with the three reviewed SQL files under database/review/projects-scheduling. Verify the shared test target before preparation. Preparation creates private objects with no assignment or callable browser function. Activation atomically checks and switches login, binding and record readers and grants only the two private commands to wm_preview_app. The public records reader keeps its existing ACL. Match all five startup fingerprints, the protected origin, Sydney region and server restrictions before assigning anyone. Each staff designation requires separate approval.

On failure pause access, retire any active assignments and Projects reviewer bindings through their authorised workflow, run retire.sql and restore the previous preview configuration and build. Retain private history. Confirm the original reader fingerprints and grants before resuming. Never drop visit history to retry installation. If preparation already exists, use activation only after checking the definitions again.

Offline checks exercised the protected server through simulated provider responses and a disposable PostgreSQL-compatible database. They covered denial by default, roster isolation, exact job access, booking confirmation, revocation, and restoration of original reader definitions and permissions. The upstream release digest was a fixture in the booking check. Staff acceptance and a real release are separate.
