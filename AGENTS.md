# Work Management CRM

## Hard rule — Sales CRM submission and rep access

- Current and Completed Sales use Phone, Email, Location and CID shortcuts only. Each opens its own value with Copy when available. This supersedes earlier SMS and WhatsApp shortcut instructions.

- Carry Sales Date from Sales CRM into the register and Outcome alongside the order references. Preserve the selected submission's Sales Date. Never substitute the submission, signing or completion date.

- Sales reps submit sales orders in Sales CRM only. Each rep sees only their own orders there.
- A submitted order appears automatically in Work CRM Sales Management for authorised staff. Keep drafts in Sales CRM. Preserve the submission and approval stages. Delivery must not grant approval.
- The sales rep role has no access to Current or Completed Sales Orders in Work CRM, including direct links, search results and API responses. Enforce this on the server as well as in navigation. Earlier local rep previews do not grant production access.
- Match deliveries by Sale ID and submission version. Retries must not duplicate an order. Keep repeat purchases separate. Preserve the supplied Lead ID and Deal ID and show all three together in Outcome. The CID shortcut can also show the order CID on demand.

**CRM register design rule** — Box each field value within its cell, including Client Name and Status. Use consistent heights, spacing, rounded corners and thin borders in the department palette. Outline each category from its grouped heading through the last row. Preserve status colours, readable text and existing click behaviour.

## Project scheduling

System Job Schedule is the read-only proposed plan. Review and approve a released job with all visits together. Project Job Schedule uses the same monthly layout and only includes approved or previously scheduled work. Change dates in Projects only. Save the original allocation, require a reason to lock or revise dates, check roster and crew conflicts and keep a history. List View comes first and Team Availability last. Client booking carries the scheduled crew straight into Partial Install / Install without separate crew confirmation. Only a current Systems Manager release through Cross Bridge admits a job to Install Management. List View shows incomplete released jobs with Status in its own column immediately after Client Name and short dates in dedicated columns. Select the client name for team and date decisions in the register. Preserve the system proposal and require a reason to unlock before booking. Confirmed bookings cannot be unlocked from List View. Confirm individual worker days with a reason in Team Availability. Recalculate proposals only. Protect approved and booked assignments against conflicting changes.

## Stock and Projects · 21 December 2026

Work CRM owns the stock register. Accounts verifies opening counts and confirms a reservation for each signed line against the exact SKU and available units. A missing count stays unknown. Sales demand alone cannot satisfy Inventory. Require current reserved stock for Systems verification and Projects release. Require separate warehouse packing evidence for the same allocation before dispatch. Withdrawal invalidates current readiness and pending confirmation. Preserve release history.

## Take initiative and finish authorised work · 16 December 2026

Own the task through implementation, testing and verification. Use judgement on routine, reversible choices within the approved scope. Check saved decisions and reuse existing approvals. Do not ask Patrick to repeat an approval or perform a step you can complete yourself.

For an authorised test, operate the interface, select the correct files, complete permitted test actions and verify the result in the receiving system. Report what actually happened and what remains unverified. Never invent data, make a personal attestation for someone else or treat test authority as production authority.

If one step is blocked, continue independent work that advances the goal. Involve Patrick only when his action is required, a material decision remains open or the next step exceeds existing authority. Explain the consequence, recommend a course of action and ask for the smallest missing decision. Resume work as soon as the blocker clears.

## Preserve the existing structure

Cross Bridge is the independent Systems review before Projects. Preserve Admin’s original approval. Keep findings and document correction history together per job, filter open findings by department and correct data at its source. A response or changed source requires Systems verification. Open findings block handover. Recheck the final rep call after corrections. Only Systems or the owner can confirm release to Projects after all eight checks and Final Rep Voice pass.

Make requested additions, removals, and edits within the existing CRM structure. Keep the established navigation, page layout, section and field order, and workflow in place outside the requested change. Change the structure only when the owner explicitly requests it. If a request requires a structural change the owner has not specified, confirm that change before implementing it.

Open Order Management directly from the Admin Management sidebar entry. Keep the Admin submenu for direct access to Order, Grid, STC and Meter Management.

Keep the current Order Management preview while the Sales Proposal is built in the separate Yello Sales CRM. The preview shows the checklist above one attachment row, with a large source viewer beside the selected check. It keeps the file and PDF page when switching checks or job sections, records each confirmation with its evidence, reviewer and time, and requires all current checks for new approvals. Preserve historical approvals.

Systems Management contains Cross Bridge (existing crossover checks), Job Closed (signed-off jobs register) and Managers Review (visible and locked for this version).

Resume Order Management checklist and Inventory workflow design after the Sales Proposal is ready. Walk one signed proposal through Order Management, Inventory and the packing slip with the owner. Use the version the customer signed as the source for sold equipment, price, extras and site details. Confirm what carries through from the proposal and what the warehouse or install team needs to add before changing either board.

Cross Bridge uses the current Admin-approved version. Department completion goes to the Systems Inbox and never counts as independent verification. In order display Client & Site Details (including design), Product, Price & Extras (Accounts confirmation of signed amounts), Grid, STC (electrician locked), Inventory, Documents and Install Notes. Open the same job on the relevant working board and provide a return to the same check. Only Client Name opens a record from the register. Keep statuses read-only, New blue, Pending red, Done green. After eight verified checks (89%), record Final Rep Voice (100%). Step 10 is Submit to Projects with explicit YES. Keep Final Destination and historical releases. Changed evidence invalidates affected verification and the final call.

Central Training records the named employee, category, correct procedure, notes, trainer and acknowledgement. Correction Required and Correction + Training Required block the check until verified. Training Only never blocks release. Track repeats across jobs. Preserve signed-in role restrictions, including read-only Finance QA. Configure WORK_CRM_ACCOUNTS_REVIEW_USER_IDS for named management accounts allowed to sign off prices. Local combined preview simulates both roles.

The owner approved My workspace alongside all five dashboard overviews after the freeze at 98dba60. Private notes and appointments follow the signed-in account, including when switching dashboard views. The unsigned preview uses a shared demo identity. Keep personal tasks separate from board actions. Resolve board actions at their source. Allow staff across the verified Yello directory to assign one task to multiple people. Participants share replies and progress, including Partial complete. Only the creator can complete or reopen the task. Tasks and private notes support optional Sydney reminders. Keep notifications per person until explicitly completed. Opening, acknowledging and creating a linked task leave the notification active. Preserve read-only Finance QA. Never commit workspace data. Keep the layout, metrics, links and permissions unchanged until the owner requests a change or agrees to one during user acceptance testing (UAT).

Use the same five dashboard palettes throughout Work CRM, including register and detail pages. Company covers Sales and shared pages, Systems covers jobs, Training and Cross Bridge, Accounts covers Finance, and departmental reports follow their department. Limit each theme to four fixed shades across dashboards, page tabs, schedules, registers and detail pages. Keep the original Deep Plum (#291D38) sidebar and its original hover and active states fixed across all themes. Show the theme picker only in the dashboard header. Apply that selection across all pages until Department default is restored. Never mix other theme colours into the page or controls. Preserve functional statuses and personal note colours.

The owner approved the manager dashboard palettes. Hero banner text must always be white across every dashboard and page. Keep the approved Projects gradient from #FF7200 to #FF9D34 at 112 degrees with white hero text and a subtle text shadow. Use #BC4600 and #FFEEE0 for the other two shades. Use Yello yellow for Company, orange for Projects, deep teal with electric cyan for Systems, cobalt with electric blue for Admin, and emerald with neon mint for Accounts. Carry the parent palette through the dashboard header, tabs, cards, charts and workspace. Use secondary colours from the same four shades, including when a department tab is selected. Keep functional status colours and the colours users choose for individual notes.

The task drawer offers Me and the approved assignment roster in `public/task-workspace-policy.js`. Map those exact role and rep labels to verified account IDs in `WORK_CRM_TASK_MEMBERS` for signed-in use. The local preview uses demo recipients. A task can hold four PDF, PNG, JPG or TXT attachments up to 2 MB each. The creator and assigned people can open attachments, and the creator manages them. Each person can create up to five custom My Day labels alongside General. A personal label on a shared task belongs to the person who set it.

The dashboard Calendar links to Google Calendar and can display each signed-in person’s primary Google Calendar in the Sydney agenda. Configure `WORK_CRM_GOOGLE_CALENDAR_CLIENT_ID` on the signed-in dashboard server, enable the Calendar API, and register the CRM origin for the Google OAuth web client. Each person authorises read-only access. Calendar events and the connection token stay in browser memory for that dashboard session. The preview exposes the open-calendar link and setup status.

Use Overview, Tasks, Notes and Notifications tabs. The owner approved distinct designs for Tasks and Notes. Tasks opens My Day with a list sidebar and right-hand detail drawer. The Tasks KPI opens all active assignments. Notes uses coloured cards and folders. Keep archived notes out of the active count. Attachments remain private and conversion opens a reviewable task draft. Keep Activity Logs in Central View only. Group tasks by status, with Important as a separate priority filter. Completed tasks leave active groups. Categorise private notes and carry the category into converted tasks. Tasks counts open personal assignments. Notes counts saved private notes, including pinned notes once. Both cards open their respective tabs.

Use one Central View → Dashboard parent. Keep five dashboards under it. The sidebar follows the signed-in account. Only sidebar navigation changes the parent dashboard. Horizontal tabs switch the content inside that parent. Keep its header, sidebar selection and full tab list fixed, including on refresh and return from a record. Show all five tabs on Company, four on Systems excluding Company, and no department switcher on Admin, Projects or Accounts, even for the owner. Keep the four workspace tabs separate. Company and owner accounts can view all five dashboards. Systems can view Systems, Admin, Projects and Accounts. Admin, Projects and Accounts each see only their own dashboard. Default to the assigned role, limit navigation to authorised views, and redirect unauthorised links to the assigned dashboard. Viewing another dashboard never changes the user's underlying permissions. The Company dashboard adds a private Systems Manager performance panel to the same overview as Systems. Count monthly reviews, unique job/check pairs, verified corrections and releases excluding withdrawals in Sydney time. Department users see only their assigned dashboard. Show charts and actionable notifications first. Open registers only on drill-down. Dashboard work links must open the relevant record and provide a return to the originating dashboard with the same filters and scroll position. Keep the separate Cross Bridge return when a review opens a source record. Systems and Company share the same overview. Scope dashboard data on the server by authenticated identity. WORK_CRM_COMPANY_USER_IDS selects company oversight, WORK_CRM_ADMIN_USER_IDS selects Admin, WORK_CRM_PROJECTS_USER_IDS selects Projects, and WORK_CRM_ACCOUNTS_REVIEW_USER_IDS selects Accounts. Unmapped or ambiguous department assignments must not receive dashboard data. Signed Finance QA sees only assigned payments. Never derive access from a URL.

Manager dashboards follow the reporting structure. Admin, Projects and Accounts report directly to the Systems Manager. Systems opens on its actionable review notifications and can inspect each department's queues and exceptions. Use current board records for all links and clear resolved items automatically. Count distinct clients on Company, work items on department dashboards, and label completed milestones separately from job closure. Keep open work from earlier periods visible by default. Do not grant new approval permissions through a dashboard.

## Field order follows the work · 7 December 2026

Arrange fields in the order the person doing the work needs to read or use them, from identifying the job to checking the outcome and its evidence. In every front register, keep Client Name first with its contact shortcuts and the board's Status second. Choose the remaining columns for that board's workflow. An approved field sequence takes precedence over older layouts. Apply the same workflow logic within each job section.

The approved Grid Management front register reads left to right as follows.

Client Name → Grid Status → Work Type → Approval Number → NMI → Grid Provider → Grid Applied Date → Grid Approval Date → Approval File

Grid uses the Work CRM workbook’s Columns sheet. Current Year search runs Submit, Clear, Grid Status, Month, Client Name, Grid Provider, NMI. Completed Orders inserts Year before Month. Show Total Applications first, counting each matching Grid job once, including completed jobs. Follow it with four milestone cards in order: New Order, Grid Applied, Grid Approved and Client Interaction. Count approval and recorded client contact independently for the same set of orders so outstanding contacts remain visible. Grid opens after sales approval. Complex applications require Voltage Rise Calculation (VRC), Site Legend and Single Line Diagram (SLD) attachments.

Use the same approved sequence in the current and completed Grid registers. Save each completed page and its agreed rules together on the shared GitHub branch `patrick-handoff/work-management` and verify the remote commit before handoff.

## Admin build and field ownership · 6 December 2026

Follow the [approved register layout and Admin board scope](docs/CRM-STANDARDS.md#approved-register-layout-and-admin-board-scope). Use these decisions for new builds wherever an older board description differs.

Brainstorm one section at a time. Before building, walk through a sold job and a blocked case with the owner. Confirm the user, purpose, source of each fact, who can change it, stage entry and exit, evidence and downstream handoff. Wait for the owner's go-ahead. Use the supplied spreadsheet or form for field names, values and mapping. Flag missing or ambiguous definitions for review. The [owner’s STC Check workbook](https://docs.google.com/spreadsheets/d/1TXKaMBQOHumFCIDE__k9W-c3z322ECCWZKkLsIb4pPA/edit) is the reference for STC field review.

GitHub branch `patrick-handoff/work-management` is the developer handoff and source of truth. Publish approved rule changes there. After every completed page, verify the implementation and rules in the remote commit before moving on. Keep private client records and evidence in authorised storage.

## Owner working agreement · 6 December 2026

Focus the current build on Admin Management. Understand the staff member’s purpose, the information they need, the action they take, and what the next person needs to receive. Use the owner’s examples and approved CRM screens to carry familiar wording, layout and behaviour across pages.

Use judgment and creativity within the agreed workflow. Resolve routine layout and interaction details directly. Read the saved decisions before asking the owner to repeat them. Ask a focused question when an unresolved choice changes ownership, required evidence, permissions, stage transitions or client communications. Keep design discussions in review until the owner asks to build.

For each completed page, test the normal staff workflow, including saving and reopening the record where applicable. Save the implementation and its rules together, push to Patrick’s Work Management handoff, verify the page files at the remote commit, and give the owner the preview and commit links before moving on. Report work that exists only locally as such.

## Patrick handoff · 30 November 2026

Use the [Payment and Job Management board rules](docs/PAYMENT-AND-JOB-MANAGEMENT.md) for the four payment registers, amount changes, the payment date supplied to Grid and the Client Journey Kanban. These rules supersede earlier booking-only payment intake and install-date-only meter access descriptions.

## Mandatory design rules · 30 November 2026

Grid job detail now uses the [three-stage completion workflow](docs/GRID-MANAGEMENT.md#admin-completion-workflow). Stage 3 requires explicit installation and payment confirmations. An install date by itself cannot release it.

Use the eight [shared CRM design rules](docs/CRM-STANDARDS.md#visual-design) for every new or revised screen. Grid Management is the register reference. Check both current and completed views through their normal navigation before marking a shared control complete.

## Handoff for 29 November 2026 — Grid Management

Reviewed against Patrick’s shared branch `patrick-handoff/work-management` through [df0baf9](https://github.com/Yello-Energy-Group/Yello---Work-Management/commit/df0baf9). Grid Management review is paused here.

- **Workflow.** New Order → Urgent → Grid Applied → Install Done → Payment Done → Meter Applied → Meter Done. Urgent identifies applications requiring Australian handling. Work Type is Standard or Complex. The meter section opens once an install date is supplied.
- **Current Year.** New arrivals have the New Order stage. The register filter opens on All Status. The horizontal progress bar shows clickable stage counts. The Admin Work tile counts outstanding applications for the year using the Kanban eligibility rule. Monthly and yearly application totals use Grid Applied Date.
- **Kanban.** Show working clients only, across the six stages through Meter Applied. Meter Done and historical Completed records leave the board and remain available in Completed Orders. Keep square, solid borders and blue lane headings with white text. Client names stay on one line in Kanban and the register, with the full name available on hover.
- **Register and search.** Keep Client Name first in the compact sticky column with contact shortcuts, using the current field sequence under “Field order follows the work”. Submit and Clear are on the left. Month, Grid Status and Grid Provider support multiple selections. Search by client name or email and NMI. Clear restores all filter values. Register and Kanban share the applied search.
- **Completed Orders.** Use the register with a multi-select Year filter based on Grid Applied Date. The progress bar, Kanban and application-total tiles belong on Current Year.
- **Sales order detail.** Always show NMI under Grid Details. Display “Not given” when the submission has no NMI.

## Register column order

- Across Work Management, every register that lists clients or their jobs must show Client Name first. Keep the client link and contact shortcuts in that column. In Grid Management, place Grid Status immediately after Client Name.

- Grid Management displays New Order, Urgent, Grid Applied, Install Done, Payment Done, Meter Applied and Meter Done in that order. Urgent identifies applications requiring Australian handling. Work Type uses Standard or Complex. Show Approval No and Approval File in the front register as well as in the job detail.
- Grid Application Kanban lists active jobs only. A job leaves Kanban when it meets the Completed Orders criteria, including Meter Done or a historical Completed group or status. Retain its record in Completed Orders. Apply the same rule to Kanban search results, lanes and counts.

## Sales Management hard rules — 28 November 2026

- Owner approved and locked the Sales Management front register on 28 November 2026. Preserve the approved toolbar, dashboard and drill-downs, search controls and defaults, table columns, badges, status display and scrolling. Any change affecting this front register requires the owner's explicit approval to reopen it, including changes made through shared components.

- Sales Management is the single source of truth for approved sales orders inside Work Management. Keep one order record per stable Sale ID and preserve the existing Client ID and Sales CRM source reference. Sales Orders shows the current Sydney sales year, including completed orders from that year. Completed Sales shows completed orders across years. Preserve source identity for legacy records awaiting a verified match.
- Sales Management and its shared Completed Sales views are read-only. Display order details, status, evidence and linked changes. Create and approve changes in their owning workflows: Job Crossover Check, Grid Management, Install Management, Payment Management or Job Management. Enforce this boundary on the server as well as in the UI when implementing the rule.
- Pass orders forward by Sale ID reference. The owning workflow records its change against that same Sale ID, with the source record or event link, actor, timestamp and applicable order version. Reflect the result in Sales Management and link back to the originating change. Keep the audit history in central Activity Logs.
- Preserve the original approved order and every signed version. Apply signed contract amendments through Job Crossover Check with the existing evidence, acceptance and version approval rules.
- Keep only fields with a defined source and operational, handover or reporting purpose. Reuse canonical fields. Leave unverified historical values blank for review.

## Shared development branch

- Coordinate CRM work with Patrick on `patrick-handoff/work-management` in `Yello-Energy-Group/Yello---Work-Management`. Check the remote head before publishing and preserve incoming changes. Keep real customer data and local review state outside Git.

## Approved sidebar — locked 28 November 2026

- The owner approved the Work Management sidebar. Changes to its group order, entries, labels, nesting, icons, spacing, active styling or expand/collapse behaviour require explicit owner approval. This lock applies to the sidebar across all CRM pages and screen sizes.
- Preserve compact rows, equal spacing between the three groups, and chevrons on expandable rows. Keep Sales Management free of a numeric suffix. Approvals is a placeholder under Job Management.
- Use the hierarchy below as the developer handoff. The shared sidebar is rendered in `public/app.js`, styled in `public/styles.css` and checked by `node scripts/check-shell.mjs`.

- The sidebar has three groups in order. Central View contains Dashboards, Reports and Activity Logs. Start Mode contains Sales Management and Job Management. Job Management contains the Job Register and Approvals entry. Job Workflow contains Admin Management, Project Management and Finance Management.
- Dashboards has Admin Dashboard, Projects Dashboard, Finance Dashboard and Company View Dashboard. Reports has Projects Report, Admin Report, Finance Report and Company Report. These views link to the existing CRM workspaces and source registers.
- Admin Management owns Grid Management and Job Crossover Check. Project Management owns Install Management and Rectification WorkMode. Install Management shows Job Scheduling, Job Booking and Installation in that order. Installation records completion evidence for booked jobs. Preserve the seven checks and Yes-confirmed crossover release before scheduling or booking. An installation booking moves the existing payment entry to Client Ready.
- Rectification WorkMode links to the existing Issue Rectification board in Monday.com for post-sale complaints and fix-up work. The tab uses the existing board as the working register.
- Finance Management groups Inventory Management and Payment Management in the sidebar. Inventory Management links to the Inventory tab in each order's Job Crossover Check for readiness evidence and packing slips. Existing Payment Management links open the same payment workspace under Finance Management.

## Central activity and contract revisions

- Job Management is the shared job workspace. Use the same Sale ID for progress, rep involvement, internal conversation, current instructions and timeline. Read operational milestones from their owning workflows. Preserve prior instructions in history. Management and assigned reps can post internal messages on their accessible jobs. Management sets current instructions.
- Group Current Sales Orders and Completed Sales Orders under Sales Management in the sidebar. Preserve the approved front register and the existing route links.
- Close Job is the final step in the Job Management progress bar. Require full completion in Installation, current crossover readiness, final assessment confirmation and final project notes for feedback, training or praise. Either Vick or Nidhi can sign off independently. Enforce this on the server using the configured reviewer identity, never a browser-supplied name or role. Record the reviewer, timestamp, order version and completion reference once, show the job as Closed, and log the sign-off in System Logs. Local reviewer IDs `vick` and `nidhi` use `WORK_CRM_REVIEW_USER_ID` with Management. Replace the preview adapter with authenticated production account identities before rollout.
- Central Activity Logs has All Logs for system events and communications and 2-Way Logs for recorded communications. Job Management shows a job-scoped timeline from those same records. Client communications keep the recorded recipient, channel, time and delivery state. Booking confirmation prepares Email and SMS drafts. Queueing or drafting does not establish delivery. Withdraw superseded unsent communications when the booking or crossover release changes.

- Sales Management and Completed Sales client records have seven pages ending at Outcome. Show activity in the central Activity Logs workspace and keep existing entries read-only. Redirect old client Activity Log links to the central view scoped to that client.
- Sales Management order details show only values and attached files from the saved Sale Submission snapshot. Keep the client header across the top and Client Details, Project Details, Grid Details, Documents, Products, Price and Outcome in that order on the left. Hide unsupplied applicable fields, preserve submitted zeroes and negative choices such as No, and show outstanding checks and files under Outcome for Management Approval Submission. Do not copy the rep’s verification controls into Work Management.
- Always display NMI in read-only Grid Details. Show the submitted identifier when supplied and "Not given" when blank or absent. This fallback is display text only.
- Save submission snapshots by Sale ID and source submission version. Duplicate deliveries keep one Work Management record and never replace an earlier snapshot. Approved corrections go through the existing signed correction workflow and appear as separately labelled revisions. Preserve the original and show unlinked orders as No sale submission recorded, with their Completed Projects source available as history. The local trusted snapshot import uses `WORK_CRM_SALE_SUBMISSIONS_PATH`. The Sales CRM prototype still needs to save and deliver real submissions.
- Make signed contract amendments through Job Crossover document review. Sales Management Products and Price display the signed versions and link to Job Crossover. Keep the replacement signed contract, verified acceptance, version history and renewed readiness checks. Withdraw legacy pending Product or Price proposals from Job Crossover before raising them again through the checklist.

## Developer handoff — 23 November 2026

- Sales Management and Completed Sales share the register and client views. Link Client Name to the record, keep contact shortcuts beside the client name, and show signed PV Sold, Battery Sold and OFP Price in the register. Keep notes in central Activity Logs. Month, Rep Name and System Type use multi-select checkboxes. System Type uses the full Project Details option list. Apply filters on Submit and reset them on Clear. Completed Sales mirrors the Sales Orders search layout and adds a multi-select Year filter for historical records. Its toolbar shows the completed register total on the right. Keep KPI cards exclusive to Sales Orders. The current rep choices are Jack, Vick, Nathan, Phillip, Jay, Frank, Sam and Reginald. Preserve historical rep names on order records and include their orders when no rep is selected.
- The Sales Orders register and its dashboard use Sales Date and open on the current Sydney month. Submitting month selections updates both views. All Months shows the full current Sydney year. Clear returns both to the current month. Dashboard values use approved orders and respond to submitted search filters. Place the Total No. of Sales button beside the register links. Show signed STC Value plus signed OFP Balance as Total Value, signed OFP Balance as Total OFP Price, and signed Total Price and order count by Bank, Cash and Finance OFP Pay Mode. Report Bank + Cash orders separately without allocating their price to either category. Show PV power in kW, battery storage in kWh, Battery Only, Commercial, Residential, PV + Battery (including PV + Battery + EV) and Backup Protection job counts. Count confirmed signed backup extras once per order and mark unknown values. Clicking a metric or the count button filters the register to the orders behind that total and its displayed period. Clearing the card selection restores the submitted register filters.
- Incoming approved orders default to `New Order` (displayed as **NEW ORDER**). The local signed-order intake sets this status when recording the first signed order, including when the lead previously had an `In Progress` status. Preserve already completed orders. The Sales Orders register exposes `New Order` and `Order Completed`. Display **NEW ORDER** in Sales Orders for rows without a recorded completed status, including rows with legacy or blank source statuses. Preserve stored source statuses. Require a valid Completion Date on or before today in Sydney before changing a status to Order Completed. Store the entered date separately from the audit event timestamp. Completed orders remain in the original sale year.
- Payment Management creates one payment record per approved order, beginning in New Clients. Entering an install date or completing installation moves the entry to Client Ready. Invoiced, escalated and collection work stays in Client Ready while due. Confirmed payment completion moves the entry to Completed Clients once no balance remains. Earlier register years appear exclusively in Previous Years. Replaying approval or booking must never duplicate a record. Completed installations use `Missing Data` or `Invoice to Send` before `Invoice Sent`, `Payment Objection` or `Client Paid` as appropriate. The register supports year, month and date-range filters and OFP, STC and EXTRA selections. Dashboard totals use dated receipts. Review Payment surfaces missing or conflicting evidence and outstanding follow-ups. Keep STC receipts separate from the client invoice balance.
- Record payment conversations and two-step escalation in the payment record. Step 2 requires higher management authority. Only accounting or higher management can record a verified receipt in the local workflow. A fully settled, verified client invoice can make an applicable Grid record ready for net-meter application if the crossover is current. The invoice workflow prepares CCEW, Owner Manual and invoice attachments as an email draft and records delivery separately.
- The local review role adapter supports Management, assigned Rep access and opt-in payment reviewer authority. Production user accounts, provisioning, authentication and role assignments remain pending. The local app queues crossover Email/SMS and the 24-hour reminder, shows Grid alerts and prepares invoice drafts. Production notification delivery remains pending. Central Activity Logs shows locally recorded client and job history for Management. Production audit storage and retention controls remain pending.
- Keep real Monday exports, payment examples, attachments, review state and credentials outside Git. The README lists the snapshot settings for local use. Do not expose the local review-role adapter or private snapshots on a production or public server.

## Sales Management migration and register rules — 20 November 2026

- Sales Management and Completed Sales must share the same register and client pages, including column order, fields, search controls and signed-order rules. Add any future register or detail changes through the shared implementation. Completed Sales sits immediately below Sales Management and remains outside the numbered stages. Use Sales Date year for CRM orders and source Year for Duplicate of Completed Projects. Preserve exact Monday column names and canonical CRM field names. Document equivalent names explicitly where they differ. Historical records keep Monday item identity and evidence and leave unverified fields blank. Management corrections and uploads must preserve the original snapshot.
- The owner authorised implementing the updated Sales Management screens in the local preview. Use `docs/SALES-FIELD-MAPPING.md` for source columns, gaps and acceptance checks before a live import or creating a Monday previous-years board. Use the same field definitions for both CRM registers.
- The front register shows operational `Status` (`New Order`, `In Progress`, `Order Completed`), `Sales Date` in place of Creation Date, `Completion Date` in place of Last Update, `Rep Name`, `System Type` and `Site Type`. Keep the upstream lead/deal status, creation time and last-update history in the underlying records. An order moves to the completed register for its Sales Date year when marked `Order Completed`, keeping the same record identity. Keep source `Year`, `Sales Date` and `Completion Date` separately. Put orders without a usable Sales Date under Year Not Recorded. Never guess a year or backfill an unknown completion date from another timestamp. Reopening a completed order clears the current Completion Date and keeps the earlier timestamp in its Activity Log.
- Remove `Legal Name Verified` from Sales Management Client Details. Retain the legal name and its verification evidence for controlled signed-order review. Project Details offers `New Connect`, `Additional Connect` and `Remove Connect`. Preserve legacy labels and distinguish coupling and backup from connection type. Grid Details uses a searchable NSW electricity retailer list with the option to preserve an unlisted or historical retailer name.
- Populate Sales Management from the approved Sales CRM submission, keeping the original submission path, source IDs and signed version. Reflect corrections from the owning workflow with an audit link. A submission awaiting management approval retains its outstanding checks and cannot bypass the existing release gates.
- Keep activity entries append-only and accessible from central Activity Logs. Documents keeps file evidence and `Site Instructions / Rep Advice`.

## Owner-requested exception: remove per-item Details & Evidence — 14 November 2026

- Remove the per-item Details & Evidence section entirely. Each expanded check shows its recorded value and only Matched / Revision choices, plus a short validation message when needed. Do not reintroduce source selectors, reference inputs, findings fields or advanced change buttons there.
- Matched is an explicit manual attestation that saves directly. Bind it to appropriate real attachments automatically; use the open file when suitable or an unambiguous eligible attachment. Capture the displayed PDF page when actually known; otherwise record a manual-checkbox review reference, never an invented page or OCR result. Missing/ambiguous sources, missing required values, open revisions and final-review gates still block matching.
- Confirm genuinely unsold/optional items as Not Applicable with a source-derived recorded reason when Matched is selected. Unchecking removes the current match and readiness without erasing first findings. Preserve signed date/version validation and role permissions.
- Keep revision discussions, issue assessment and controlled Signed Order Change tools in the bottom correction workspace. Revision retains the existing Yes / No confirmation. This explicit owner exception supersedes the earlier instruction to keep a collapsed Details & Evidence area; the rest of the locked baseline remains unchanged.

## Owner-requested exception to locked baseline: two checkbox outcomes — 14 November 2026

- Each item now presents exactly two primary checkboxes: Matched and Revision. Keep references, findings, optional Not Applicable disposition and controlled signed-change tools in collapsed Details & Evidence; retain all backend evidence and signed-value protections.
- Selecting Revision opens Are you sure? with Yes / No and Required Notes. No, Escape or cancellation restores the saved checkbox state and creates nothing. Only Yes creates that item's separate correction below and selects Revision from the saved open action. Duplicate open actions remain blocked.
- A saved open revision disables Matched until Management resolves it. Selecting Matched requires the existing source/reference checks; missing evidence must not appear as a saved match. Preserve the compact correction conversations and every other locked layout and workflow rule.

## Approved and locked: internal review and correction baseline — 14 November 2026

- The owner approved the current internal Job Crossover review and compact Review Corrections section as final. Lock this baseline: do not redesign, rename, rearrange, expand or change its workflow without a subsequent explicit owner request. Routine maintenance must preserve the approved appearance, permissions and behaviour.
- Preserve the seven exact section headings, 45 checklist prompts, dominant source viewer, scrolling attachments and dark Petrol Viewing selection. Preserve the approved front register separately.
- Corrections remain compact full-width rows, one independent action per fix, with Section Attention, Rep Name, Admin Name, Date Raised, Resolved Date and Required Notes. Conversation expands for chronological Admin–Rep replies, evidence and preserved history. This supersedes the earlier large two-column correction cards.
- Preserve Require Attention, Resolved and Update actions, awaiting-person status and Management authority. Rep access stays read only except their own assigned response and response-specific evidence. Management preview cannot submit as the rep.
- Preserve the two-step Review Update / Confirm Update flow, exact before/after preview, explicit confirmation, cancellation invalidation and actor/revision/source/expiry-bound tokens. Never silently overwrite signed values; retain original versions, scores, evidence and acceptance requirements. Resolved or Updated does not automatically mark a check Matched, restore readiness or submit the job.
- This approval locks the reviewed local implementation, not production readiness. Real rep login, production identity, external notifications and live source integrations remain pending. Reference `docs/CLIENT-CHECKLIST.md` and `docs/REVIEW-CORRECTIONS.md` for the approved scope.

## Compact correction conversations and confirmed updates — 14 November 2026

- Show corrections as compact full-width rows with Section Attention, Rep Name, Admin Name, Date Raised, Resolved Date and a one-line Required Notes summary. Expand Conversation for the full request, chronological Admin/Rep replies and response evidence. Preserve old replies and resolution history.
- Management actions are Require Attention, Resolved and Update, with visible labels and icons. Require Attention records a reason, reopens the action and removes its old readiness approval. Record whether the next response is required from Rep or Admin. Resolved records Management's resolution; it never edits source values or restores a check approval.
- Update has two deliberate stages: Review Update shows exact before/after values; Confirm Update requires an explicit checkbox and server token. Bind the token to actor, revision, source signature, chosen change and expiry. Reject stale, missing, repeated or wrong-actor confirmations. Preview must not mutate signed values.
- Apply pending same-item controlled signed changes only with a finalised baseline, fresh replacement signed file and verified acceptance/date through the existing signed revision process. Preserve the original snapshot and score; create a new signed version and reopen checks. Already-approved changes can be confirmed as aligned, not applied again. Multiple pending changes stay in the existing batch workflow.
- Rep permissions remain response-only on their assigned client/action. Admin replies are shared only within the assigned revision conversation; internal Management actions stay restricted. Reopened conversations can accept a response for the current order version without changing their original raised version or history.

## Separate revision actions and rep responses — 14 November 2026

- Each checklist item offers Matched and Revision. Revision raises one separate action below the review workspace, with a consistent two-column card, current/proposed details, request, assigned Rep or Management, optional due date, linked client evidence, response versions and decision history. Block duplicate open actions for the same item; keep each fix independent.
- These clarification/correction actions may be raised while reviewing. They are not the signed-order change proposals that require finalised baseline assessment, replacement signed evidence and client acceptance. Responses and ticket resolution never overwrite signed values or mark a source check as matched.
- Rep access to this workspace is read only except their assigned open revision response and response-specific evidence upload. Enforce the same assigned-client scope in the API. Rep responses append versions; only Management resolves actions. Internal Other attachments, stock evidence, operational approval data and management-only requests remain restricted. Client source documents and sanitised review progress are viewable.
- Opening a revision blocks its readiness gate and clears the old gate approval; resolving it does not restore the approval automatically. Final Admin review requires all revision actions resolved. Signed-change-required actions need the approved same-item signed change before resolution.
- Management has a read-only Preview Rep View; it does not impersonate or submit a rep response. Local server role identity remains a review adapter. Production authentication, real rep login and external notifications are not connected.

## Matching review navigation and attachment selection — 14 November 2026

- The seven internal top-bar headings exactly match the owner-defined sections and their order: Client and Site Details; Site Details; Grid and Design; Product Check; Inventory and STC Check; Pricing and Extras; Notes and Documents. Each opens only that section's checklist. Preserve the front register and the seven existing backend release gates.
- Combined sections expose both applicable backend approvals; Client/Site/Notes reflect the shared Order approval. The eighth progress box counts the seven displayed sections and reaches 100% only when their required current approvals pass.
- Attachments show four cards across on desktop in a horizontal scrolling strip, with responsive card widths. More files stay selectable by scrolling. Highlight the currently open file in dark Petrol with a Viewing label and accessible selected state; move the highlight when another file opens.

## Owner-defined review checklist — 14 November 2026

- Use the owner's 45 review prompts and exact section order in `docs/CLIENT-CHECKLIST.md`: Client and Site Details; Site Details; Grid and Design; Product Check; Inventory and STC Check; Pricing and Extras; Notes and Documents. These are checklist prompts, not replacement Sales CRM columns.
- Preserve the seven readiness boxes and front register. Order contains identity, site, notes/documents; Grid contains Grid/design; Product contains signed product checks; STC and Inventory share a display heading but keep separate readiness and operational sources; Pricing and Extras share a heading but keep separate readiness.
- Source comparison checks require separate attached evidence with page/section references. Do not assume STC Creator is the electrician. STC exports, Inventory exports and EV location/job-instruction files currently use the existing Other document label, with explicit review instructions; external ingestion and electrician assignment are not connected.
- Optional unsold products permit Not Applicable only with a reason. Signed dates, file correctness and versioned product details remain part of the consolidated prompts. Final Review by Admin must be checked last, after all other items pass or have valid Not Applicable results. It does not submit the job.
- Checklist schema changes and STC/Inventory/Extras source changes reopen the current documentary review; preserve all old snapshots and saved scores. Grid/design, STC, Inventory and the final Admin attestation are operational checks excluded from rep coaching.

## Simplified internal crossover review — 14 November 2026

- Seven horizontal section controls (Order, Grid, STC, Product, Inventory, Pricing, Extras) and an eighth overall progress box replace the lower approval list. Each current backend approval contributes one seventh; all seven equal 100%. Keep coaching score separate from readiness progress.
- Remove the duplicate Source Document selector, Review V2 toolbar heading and manual Responsible Admin / Save Assignment form. Approval records the reviewer automatically when an owner is absent; preserve existing responsibility and decision history.
- The source column ends at the large document viewer. Operational evidence belongs in the selected checking section; document tools and preserved revisions/history use collapsed drawers in that panel. No operational content below the source viewer.
- Checklist changes and operational evidence save automatically. Incomplete documentary drafts persist without counting as assessed or approved. Explicit approvals, assessment finalisation and Yes-confirmed Submission remain deliberate and validated.
- A clearly labelled fictional contract layout may be shown for review. It is not stored or selectable as source evidence and must never approve a real job. Preserve canonical field names and genuine attachment access.

## Source viewer and Grid review refinement — 12 November 2026

- Make the source document the dominant desktop area (approximately 75%) and keep the checklist compact on the right. Stack on smaller screens; retain readable forms and a taller document viewport.
- Group every check under visible section headings: Client Details; Site & Grid Details; Products; Pricing & Finance; Extras; Contract & Submission; Attachments; Grid Approval. All remain on one page.
- Show all order attachments plus existing Grid/Meter attachments in a visible list with Open File actions. Preserve names and canonical labels. Grid + Meter File is the observed source document label; Grid Approval is its review heading, not a replacement master field.
- Managers must be able to open and review Grid approval evidence. Actual browser-local Grid files can be copied into shared review storage with their original source file ID preserved; deduplicate the visible list. Missing/unsupported bytes require attaching the original, not pretending a file is available.
- Existing sample Grid files may open as clearly labelled fictional examples, but are not genuine evidence or selectable approval attachments. Never create a business approval by opening an example.
- Grid review fields and its source document are required for Check Grid once documentary review is enabled. Grid approval is operational work and excluded from the rep coaching score. Source/evidence changes reopen the relevant review; saved older scores remain preserved.

## One-page internal document review — 11–12 November 2026

- The owner authorised one internal checking page with source document left and checkboxes/checklist right, plus a score for each sale submission to improve reps. Do not recreate separate internal crossover pages. Existing operational sections are embedded on the same page. Preserve the approved front layout.
- Cross-check client identity/contact/address, site/grid details, products, pricing/finance, signed extras, signed status/date, sale submission history and file correctness. Use existing canonical labels. Signed Contract Date was verified in the Sales Client Profile source; record missing values only from evidence, never from Sales Date or crossover Submission Date.
- Checked requires the appropriate attached source and a page/section reference. Needs Fix blocks the relevant readiness section. Allow Not Applicable only for genuinely optional items with a reason. No file is considered verified merely because it was uploaded. No automated OCR/signature verification is implemented.
- Store version-specific review snapshots, first findings and a provisional equal-weight-v1 coaching rubric. Report coverage separately. Classify issues as Rep Submission, Later Change, Review Correction or Unclear. Do not blame the rep for unclear or later/Admin changes. Finalise only when every item is assessed and causes are resolved; preserve the first finalised score through corrections. Older incomplete/sample versions must not be assigned invented historical scores.
- Corrections are traceable proposals. Finalise the original assessment before creating them. Applying a batch requires a fresh replacement signed document, verified acceptance/reference and its date; create a new order version and reopen affected checks. Never directly overwrite signed originals. Stale or duplicate proposals are blocked; withdrawals retain history.
- Rep/client sharing is explicit and remains draft/queued until recipient mapping and delivery are connected. Do not claim a full legal contract generator, live e-signing or actual external delivery.
- Documentary review is enforced by the backend for signed records. Existing sample approvals reopen if they do not meet this new requirement. The seven-check gate, Yes confirmation and 24-hour reminder rules remain in force.
- `docs/DOCUMENT-REVIEW.md` records field provenance, scoring, scope, PDF runtime requirements and validation. PDF pages render locally via Poppler; source documents and preview caches stay in ignored local storage.

## Approved crossover register baseline — 10 November 2026

- The owner approved the current crossover front register as final. Preserve its boxed Status next to the client, left-aligned green/neutral check squares, filtered progress bar, hover-underlined client names, dark Submit / Not Ready treatment, source Sales Date and left-aligned Submission Date.
- This approval finalises the front layout and existing review behaviour. Make no further redesign or scope changes unless requested. Inside-page refinements will be reviewed separately.
- Existing seven-check, Yes-confirmation, version invalidation and 24-hour queued reminder rules remain in force. Final front approval does not mean production identity, Sales CRM ingestion, Inventory/STC integrations or Email/SMS delivery are connected.

## Latest crossover register and reminder rules — 10 November 2026

- Place boxed operational Status immediately after Client / Sale ID. All four statuses (Awaiting, Working On it, Need Help, Approved) use consistent boxes. Checks remain left-aligned green/neutral squares.
- Replace front Date Checked with canonical `Sales Date` from the same submitted Sales Order. Never substitute check time, Creation Date or this stage's submission time. Date Checked remains available inside for audit. Add `Submission Date` (previously shown as Date Sent Submission), derived from the server-recorded current confirmed crossover Submission (`crossover.submission.at`), indicating handover to Job Management, not delivery of an Email/SMS.
- Submit is hidden until every check is green. After confirmed submission it may remain visible and disabled with the label Submit; repeat submission is blocked. No handover occurs without the existing Yes confirmation.
- Incomplete check sets show `Not Ready` in the Submission cell. Available Submit uses dark Petrol with white text; confirmed, disabled Submit stays readable in dark slate and cannot submit again.
- Start a 24-elapsed-hour reminder window when all seven current checks are approved and the job remains unsubmitted. If still green and unsubmitted at the deadline, queue one client reminder per channel (Email and SMS) for that readiness window. The reminder says checks are complete but final submission is pending; do not claim booking is ready before Submission.
- Submitting or invalidating any check closes the reminder window and cancels its unsent reminders. Reapproval starts a new window. Clicking No or repeatedly reviewing unchanged green checks must not reset the timer. Preserve window/message history and do not duplicate reminders after restart.
- The local server checks deadlines every minute and catches up on startup/API access. External Email/SMS delivery remains unconnected: queued does not mean sent. Production delivery must revalidate readiness/submission immediately before sending and use an idempotent worker.

## Mandatory CRM-wide year and date standard — 10 November 2026

- Crossover register refinement: show check squares alone in one aligned row, left-align check headings and squares at the same inset, and remove secondary `Changed: Yes/No` explanations from the front. Preserve accessible status names and hover evidence. Client names underline on hover/focus. Add one balanced main-register progress bar showing approved checks across filtered orders, with a separate submitted-job count; 100% checked does not imply Submission. Keep the action label Submit before and after confirmation; after confirmation it stays disabled to prevent repeat submission. Inside menus remain unchanged for the owner's next review.

- All year selectors must use `public/crm-standards.js`. Include years through at least 2030, even with no records. Among year choices, current Sydney year comes first, followed by completed years newest to oldest, followed by future years in ascending order. All is an optional leading filter. On a new Sydney calendar year, automatically move that year to the front and put the completed year immediately after it. Preserve historical years and the user's selected filter. Do not hard-code descending future years ahead of the current year.
- All recorded timestamps displayed in Work CRM use Sydney time and this exact pattern: `23 October 2026 9:30AM` (full month, no comma, uppercase AM/PM with no preceding space). Use the shared formatter for registers, details, history, approvals, submission and packing slips. True date-only source values display `23 October 2026`; never invent a time for them. Native date/time inputs retain their browser controls.
- Persist timestamps as ISO instants with timezone/UTC; human-readable formatting is for display only. Record workflow decision times on the server and preserve historical source timestamps. Do not rename canonical fields or change their meaning to enforce formatting.
- Crossover pass indicators are solid bright green squares (`#24E36F`), not ticks. Pending or stale checks remain neutral squares. Colour derives from current saved inside-page evidence and verification; there are no front-register overrides. Relevant changes remove green until checked again. Submission remains separately gated by confirmed Yes.
- Inside-page templates already exist for Order Details, Grid, STC, Inventory, Pricing, Extras, Submission and Activity Log. Product/price and source values remain linked to the same approved order. Final extras catalogue, live external evidence and production integrations are pending.

## Current scope

- On 2 November 2026 the owner asked to review the existing Sales CRM visual structure as the reference for Work Management. Further project instructions will follow.
- Approved Work Management palette: Deep Plum #291D38 for navigation and headings; Petrol #102F36 for feature panels; Teal #087B83 for primary actions and selected controls; light neutral content surfaces. Do not use violet as a competing action colour.
- Use the Sales typography, hierarchy, spacing and component conventions as the working reference.
- The owner has authorised a local navigable shell and a new GitHub repository. Build the shell first; detailed fields, workflow gates, permissions and integrations will follow.

## Approved shell structure

### Superseding crossover decision — 9 November 2026

- Keep STC checks and inventory readiness in Job Crossover Check. Inventory Management is an entry under Finance Management that directs users to the existing checks. Replace Offload Job with **Job Crossover Check**, after Grid Management and before Job Management. Earlier module descriptions below are historical where they conflict with this decision.
- Admin completes STC work in Bridgeselect. Work CRM confirms completion, time, platform and creator, then records the checker, approval decision, approver and time. Do not rebuild the external STC workflow here.
- Inventory remains owned by its source system. Show its ordered/reserved/prepared information and confirm readiness; exact qualifying Inventory statuses and source mappings remain to be agreed. Do not treat Ordered alone as installation-ready.
- Grid, STC and Inventory must all be completed, checked and approved for the same job/current approved version before release to Projects. Missing evidence or pending/rejected approval blocks allocation and installation booking. Relevant changes must invalidate affected readiness and require rechecking.
- After release, Projects aligns jobs with electricians and technicians (and the existing roofing team) for installation allocation and booking. Keep the existing team booking tab together.
- The shell now shows three source-check cards and locked release/booking empty states. No source completion or approval is fabricated. Production gates must be enforced by the shared backend when allocation/booking workflows are built; disabled controls alone are insufficient.

### Detailed crossover review — later 9 November 2026

#### Superseding register and Submission decision

- Front columns after Client / Sale ID are exactly: Check Order, Check Grid, Check STC, Check Product, Check Inventory, Pricing Checked, Extras Checked, Submission, Date Checked, Status. Admin stays in the client identity subtitle; product-change Yes/No is supporting information.
- Search Client Name, Location and Phone using existing source fields. Provide Year and Status filter tabs. Workflow Status values are exactly Awaiting, Working On it, Need Help, Approved. These are crossover metadata and must never overwrite the separate Sales Status field.
- Date Checked is the last verification time, displayed in Sydney time as `23 October 2026 9:30AM`. It is not Sales Date, Last Update or the submission timestamp.
- Seven checks must all be green, including pricing. Green checks DO NOT automatically release the job. Submission is disabled until all seven pass. Clicking Submit opens `Are you sure?` with Yes / No. No does not release or queue messages. Only Yes confirms the current order snapshot and releases the job to Job Management.
- Backend confirmation tokens bind to the checked source snapshot, revision, actor and short expiry. Reject stale, missing or repeated confirmations. Approved status requires a current confirmed Submission, not a manually selected status.
- Job Management's incoming list is server-filtered to currently confirmed submissions. Relevant source changes withdraw the handover, cancel unsent notifications and require new checks and confirmed Submission.
- Prepare separate interim Email and SMS saying the order is ready for booking. Final templates will be supplied later. Messages are queued only after Yes, never actually sent until the delivery services are connected. Preserve actor/time and submission history.
- Signed orders populate the register from the same local client source automatically, with a 30-second visible-register refresh. Production Sales CRM ingestion remains unconnected; do not create duplicate client records.

- The owner approved developing the proposed register/detail flow after describing the handover evidence. This supersedes the three static cards with a signed-order register and Order Details, Grid, STC, Inventory, Extras and Activity Log tabs.
- Six checks are Client Order Checked, Product Changes reconciled (with separate Yes/No), Grid Approved, STC Created, Inventory Ready and Extras Aligned. The client-order check is an operational handover review, not repeat sales approval.
- Record responsible people, completion evidence, completion times and Admin verification actor/time. STC/Inventory/Extras deadlines are not agreed; optional due times must not become invented defaults. The wider extras list will be supplied later.
- The sample backend now validates evidence and verification stamps against the current approved contract. Relevant changes withdraw release and invalidate affected checks. Notes alone do not invalidate checks. Production booking/allocation remains unconnected and must enforce the same gate server-side when implemented.
- Inventory ordered is not ready. Reserved/Prepared are provisional review statuses, not final source-system mappings. Admin attests exact product/specification/quantity matches; automated SKU/stock reconciliation remains pending. Packing slips use confirmed packed quantities, require Prepared status and are marked superseded after relevant changes.
- Grid details now share the local client API with crossover; uploaded Grid file contents remain browser-local. Admin evidence for STC and Inventory is review-only until source integrations exist. Do not claim automatic external checks.
- All-green release queues one client readiness interaction for a release snapshot. It does not send a message; external delivery is pending. Cancel unsent readiness interactions if the release becomes invalid.
- Implementation and field provenance are documented in `docs/JOB-CROSSOVER.md`.

Keep the following order and labels. Item 2 in the owner's list was a rule, not a separate module.

1. Sales Management: incoming sales have already been checked and approved by the Sales Manager and AI. Do not add another sales-check or sales-approval step here.
2. Grid Management: Apply Grid Application; Apply Net Meter.
3. STC Management: agreed fields will provide accurate text to copy and paste into STC forms on external websites. Fields are pending; do not invent compliance values or submit externally.
4. Inventory Management: prefilled data and Purchase Order generation are intended; source data, PO fields and generation rules are pending.
5. Offload Job: final checks before handing the job to projects to book and organise installation. Detailed checks remain pending.
6. Job Management: Book Jobs with Client; Book Job with Electricians and Roofing Team. Keep electricians and roofing together in the second tab.
7. Installation: record full completion inside Install Management, after Job Booking.
8. Payment Management: STC Payment; OFP Payments. Preserve OFP wording without guessing its meaning.
9. Close Job: final handover and documents; detailed requirements pending.

- Use honest empty states and no fabricated client records, approvals, inventory or payment totals.
- Shell navigation and tabs may work locally. Do not imply live Sales CRM, network, STC, inventory, booking, payment or AI integrations.
- Further modules can be added later at the owner's direction.
- The owner also approved central Dashboards, Reports and Activity Logs. Show these as shared workspaces, separate from the numbered nine-stage job journey. Detailed metrics, reporting and activity-event rules remain pending.

## Sales Management — agreed order views

- The owner approved exactly two order views: a compact front register with basic information, and a full order view opened from the register. Do not add an expanded wide-table view.
- Reuse the Sales CRM Client Profile's approved field names and structure for the full order view, populated from the same approved Sales Order and its associated client/site information. Verify the actual source structure before implementation; do not recreate it from memory.
- Preserve the source order identity and approved version. Do not substitute a client's latest profile values for historical signed-order values or merge multiple orders belonging to the same client.
- The owner requested the front register in this order: Name; System Type; Site Type; Sales Rep; PV Size; Battery Size if given; Phase; Roof Site Notes; Last Notes; Sales Date; last Update. Preserve this requested information and order while verifying the exact source labels before implementation.
- Also provide the compact phone/email-style controls used in Sales CRM. Do not introduce duplicate contact data or invent communication events when controls are used.
- Source inspection of Sales CRM Client Profile found `Client Name`, `System Type`, `Site Type`, `System Size`, `Battery Size`, `Phase Type`, `Roof Type`, `Site Visit Notes` / `Remote Visit Notes`, `Contact 1` and `Email 1`. These are observed source labels, not permission to rename them. The master workbook still needs verification.
- Exact mappings for Sales Rep, Last Notes, Sales Date and last Update remain to be verified. Do not equate Sales Date with Signed Contract Date or last Update with Last Activity without agreement on their meanings.
- The owner clarified that site installation notes and the latest notes about changes after submission are two separate kinds of information. Keep both distinct; retain the original approved order and the history of subsequent updates. The earlier clarification question about `Roof Site Notes` is resolved by this distinction; do not infer an extra Roof Type column from that phrase.
- The owner subsequently authorised creating a genuinely missing field without a separate naming approval: their spoken column names describe the intended information, not replacement labels. First check Sales CRM for an equivalent by meaning and reuse its exact canonical name. Only create a new field when no equivalent exists, record why it is new and how it maps into the order workflow, and avoid duplicate fields. This supersedes earlier requirements to seek approval for each missing field within the agreed Sales Management scope.
- This decision approves the view approach. Live data integration, field selection and implementation details remain pending.
- The owner authorised building the register/full-order flow with a 20-row-high scroll area. The implemented review has 25 explicitly labelled blank layout slots for scroll/open testing and an empty-register toggle; none are business records. Keep preview notes memory-only and separate from live activity.
- The owner subsequently requested prefilled sample data, thinner Sales CRM-style rows, Phone/Email/SMS/WhatsApp shortcuts, Client Name search and an order number retaining the existing sequence. Replace the blank slots with 25 clearly labelled fictional sample orders for this authorised review; never treat them as live orders. Rows are now 34px high within the same 20-row scroll area.
- Preserve the Sales CRM Sale ID. Each order, including repeat purchases, has its own CID. From January 2027 use CID-5001 upwards, with historical orders numbered from CID-5000 downwards. Never infer a Lead ID or Deal ID from the CID.
- Search matches Client Name or Sale ID. Contact shortcuts expose the four channels but only show sample contact information while fictional fixtures are loaded; never initiate communication to invented contacts.
- Field decisions and remaining source verification are documented in `docs/SALES-FIELD-MAPPING.md`. The current full-order layout is a review subset; do not describe it as a complete live Client Profile integration.

## Next approved builds — 9 November 2026

- Complete Grid & Meter first, using `docs/GRID-MANAGEMENT.md`. The owner asked to build first and review corrections together. Current timing assumptions are 10 Sydney calendar days, meter submission within 48h of confirmed payment proof, escalation at 72h.
- Then implement the Management Sales Record specification in `docs/MANAGEMENT-SALES-RECORD.md`, preserving its exact page order, shared identity, document evidence, signed locks, controlled changes and read-only activity history. Keep the approved Work Management skin.

## Inventory Control — rules of engagement

- The owner requests brainstorming a complete Inventory system first. Do not implement Inventory workflows or add fields before the discussion and approval.
- Strictly preserve Sales CRM column and field names exactly, including spelling, case and meaning. Do not introduce renamed aliases, replacement labels, duplicated names for the same data, or silently corrected names in Work Management.
- Read and verify the current Sales CRM source fields before proposing Inventory fields. The Sales CRM instructions identify `Yello Sales CRM-Final/SALES CRM - Building/Sales CRM V1 - Master File.xlsm`, especially `Final Draft`, as the canonical field/column reference. Its current contents have not yet been reviewed for this Inventory discussion.
- If a field is needed and no approved Sales CRM equivalent exists, the owner permits a genuinely new field after checking the source. Record the gap and new field explicitly; never guess a source label or invent a second name for an existing field. This does not authorise unrequested Inventory workflows or expansion beyond the agreed scope.
- The Sales Order is the intended source for prefilling most Inventory locations. Data flow and field mapping are critical requirements. No live integration is implemented yet.
- Keep each transferred value traceable to its exact Sales CRM field, source record and approved order version. Reuse existing source identifiers; do not match orders by customer name alone or re-key shared data.
- Sales CRM already records that the signed-contract Product Information is the order payload. Preserve its exact products, specifications, model numbers, quantities and repeated product lines. Do not replace a signed order snapshot with current catalogue values.
- Verify controlled product/SKU mappings before stock allocation or purchasing. Missing, conflicting or ambiguous identifiers must prevent automated purchasing decisions and be flagged for resolution.
- Preserve the Sales CRM's controlled corrections process for submitted orders. Do not silently overwrite order changes in Inventory; reconcile the approved version and retain history.
- Inventory movements, allocations, receipts, dispatch and purchasing rules remain to be brainstormed and approved; do not claim they are already connected or enforced.

## Sales CRM design reference

Source workspace: `C:/Users/vick/.codex/.chatgpt-projects/g-p-6aae4bf856c48191a530aec21a13ddfb`.
Reviewed `AGENTS.md` (Product and UX rules), `app/app/formatting-standard/page.tsx`, and `app/components/crm-sidebar-nav.tsx`.

- Approved font direction: Bahnschrift-led, with practical system-font fallbacks; consistent headings, body, labels, inputs, dropdowns and figures.
- Formatting standard (desktop / mobile, in px): display 52 / 38, page heading 36 / 30, section heading 24 / 22, card heading 18 / 18, menu and body 14 / 14, field label 11 / 11.
- Weights: headings 700; card headings and labels 650; menu/body 500–600.
- Headings must be at least as large and visually strong as the content they introduce.
- Controls and primary buttons: 48 px high; control corners 10 px; card corners 16 px.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64 px. Inside controls 8–16 px, inside cards 16–24 px, between major sections 32–64 px.
- Responsive standard: desktop 12 columns, maximum content width 1440 px, 24 px gaps; tablet 6 columns; mobile single column, 16 px edges and full-width controls.
- The approved Work Management navigation and its change rules are recorded under “Approved sidebar — locked 28 November 2026”.
- Sales foundations: deep midnight/carbon and navy blue; gold for primary decisions and next actions; restrained semantic colours for outcomes and blockers.
- Sales exact semantic tokens: Blood Red #AA1624, Navy Green #10786A, Burnt Orange #E86C20, Yello Gold #FFD05A. These are reference values, not the new Work Management palette.
- Keep one foundation family and one primary decision colour; use status colours only for their assigned meaning.
- Use clear, direct language, short title-case headings and calls to action, and sentence case for supporting copy. Keep implementation and source-workbook details out of product flows.
- Validate contrast, hierarchy, clipping and responsive layouts.
- Some older Sales CSS differs from the recorded standard. Use the saved design rules and formatting standard as the reference rather than copying older declarations indiscriminately.

## Admin project review

- Keep Order Management in the sidebar. Use Project for the board’s status, review actions, KPIs and completed register.
- Sold projects start as New Project. Starting review records the Start Work Date. Admin approval records the Approval Date, releases the signed version to downstream Admin boards and shows Order Approved in Sales. Track the welcome email and SMS separately.
- Show Client Name / Sale ID first, then Project Status, System Type, Sales Rep, Sale Date, Start Work Date, Approval Date and Creation Date. Completed Projects uses the approval date and includes a year filter.

- STC Management uses four equal KPI cards side by side. Each card has a fixed heading and count above its own Excel-style client list with a right-side vertical scrollbar. Selecting a count filters the client register.

## Meter Management registers

- Admit a project only after Accounts records full payment in Invoicing. Use the settlement date. Awaiting Payment has no clients on this board.
- New DC meter work is Required. Existing PV defaults to Not Required. An Admin-requested analogue upgrade or single-to-three-phase change is Special Required.
- Only an explicit Admin completion approval moves a paid project into Completed Meters. Keep the operational meter status and record the approval actor and time. Submission still requires the actual install date.

## Projects · Job Scheduling and Calendar
Use one visit list for the front register and four-week calendar. Start weeks on Monday, show dates across month/year boundaries and include every open released client in the register. Reserve people on tentative allocations. The coordinator confirms agreed bookings in the first two weeks. Weeks three and four remain tentative. Track Scott’s 12 additional battery-only days separately from the two installation teams’ approximate 40 combined PV + battery jobs per month. Count each project value once on the installation visit. Calendar layout for review: seven day columns, four week rows, named crew filters, booked and aligned visit labels. Keep sample scenarios separate from released jobs.

Install Management follows Front Jobs Pick → Job Schedule → Job Booking → Allocate Team → Partial Install / Install → Handover Install. Scheduling reserves provisional crew capacity. Final team assignment follows the client booking. Partial work stays with Installation until full completion. Keep the Job Journey visible wherever the board shows it. Team users see plain stage indicators. Only Systems and Vick receive journey shortcut links. In signed-in deployments configure WORK_CRM_SYSTEMS_USER_IDS (comma-separated authenticated account IDs) and WORK_CRM_OWNER_USER_ID (Vick’s authenticated account ID).

## Jobpack workflow values

- In Front Jobpack and Project Jobpack, show OFP Value after Client Name. Read it from the current approved contract’s `OFP Balance`. Display the amount in Australian dollars and use a dash when the signed amount is missing. Leave the column blank on unallocated days and draft team requests.
- Give each visible Jobpack column its own bordered cell in every row, including group headings and unallocated days. In Front Jobpack, hide columns with no values or usable controls across the displayed rows. Keep the remaining columns in their existing order.
- In Front Jobpack, use deep red for Unallocated day and the same light teal for all scheduled work types in the Type of Work column.

## Jobpack unallocated days

- Every unallocated date must show why. In Front Jobpack, keep the row compact and open the dated explanation from the Unallocated day button in Type of Work. For a fully blocked day, show the roster explanation. For an available day with no work, flag a missing explanation and allow Management to record the reason in the pop-up. Use the same dated explanation in Project Jobpack and the released-job calendar.

Team Availability uses Monday–Sunday weeks, including the full week containing the first of the month and Week 6 where needed. Group members as Electricians, Team A (Anil, Pritom, New Guy) and Team B (Venus, Kush, Noor). Centre Availability over Date, Week, Member Name, Status, Pay Type and Notes. All three are editable including on past dates. Save status and pay changes immediately and notes on blur or Enter. Pay Type never changes availability. Only Open is available. RDO Leave and Weather Paid record Annual Leave. RDO Sick records Sick Leave. Weather Unpaid and Day Off – No Pay do not record leave. Preserve history and approved assignments.

NSW statewide public holidays block roster days by default. Explicit worker overrides take priority. Preserve approved visits and flag conflicts for reassignment. Filter manual crews by date, each person’s availability and saved assignments on other jobs.

Project Job Schedule supports allocating approved clients across months. Filter by first work date, show the original system proposal, select eligible crews and ordered dates for each visit and require a reason to lock or revise. Preserve confirmed bookings.
System Job Schedule helps Sam pick jobs using the information available to the system. Keep the proposal read-only. For each pending job, show one Decision button labelled “Send to Schedule”. Ask for confirmation once. Cancelling changes nothing. Confirming approves all visits together and opens that job in Project Job Schedule with its details, proposed dates, work and people already filled in. Preserve the original proposal. Sam can adjust the draft or proceed straight to the existing lock checks without a second approval. Sending never locks the job or confirms a client booking.
Pending system proposals can also be reviewed in the Project Job Schedule client selector. Require explicit approval before opening crew and date editing. Keep pending jobs out of the allocated register.
Project Job Schedule allows corrections from the same Sydney calendar day two months ago, clamped to month end. Older visits and unallocated-day reasons are read-only. Future planning remains available.

### Project scheduling
- List View priority follows Critical, High, Normal, Flexible, On Hold. Exclude held work from proposals while preserving existing allocations. Rank eligible clients using priority, promised date when supplied, change count, prepared stock, release date and complexity. Respect work qualifications, roster and confirmed assignments.
- In Project Job Schedule assign individuals by visit. Save drafts on the server. Only locking commits the allocation. Keep the original system proposal and the history of dates, people, reasons, actors and times.
- Count actual changes of dates or people after the first lock. Warn before the third. From the fourth change onward require a single-use unlock by Company management or a Projects Manager configured in WORK_CRM_PROJECTS_MANAGER_USER_IDS (comma-separated authenticated actor IDs). Ordinary Projects access does not grant this right. Keep two-month and booking protections.
Use a single row of square controls for Project Job Schedule. Search by client name on demand. Allow date, electrician, three workers, and Team A or B as editable presets. Preserve extra crew requirements and explicit approval before editing. List View Edit opens the same picker with the client selected.

- Project Job Schedule shows a full month and Monday–Sunday week views. Keep client and visit details, OFP, editable job notes and individual crew columns together. Who’s working uses saved allocations and excludes draft changes. Block unavailable workers through booking. Only a Projects Manager can reopen days in Team Availability. This is separate from schedule unlock permission.

- Project Job Schedule is the sole allocation editor. Show the job, linked files, original system proposal and notes there. The register below is read-only for locked and booked visits. List View links to the editor. Hold and Cancel release unbooked allocations without deleting orders. Rebook requires new confirmation. Record a reason and history for each transition.
- Never allocate two electricians to one site. Use one electrician across the job’s visits and prevent concurrent electrical assignments at a shared site. Technician-only work needs no electrician.

- Search Project Job Schedule by client, date, work type, load type and days allowed. Choose Team A or Team B in Edit. A PV technician crew exception requires explicit confirmation at lock and a recorded reason. Availability, specialist work and electrician rules still apply. Count locked and booked OFP once per job in the installation week or final visit week.

- Highlight the selected scheduling action, box each job summary field and provide a client Activity Log with a return control that preserves the editor. Days Allowed drives distinct installation dates. Confirm each day before lock and reconfirm a changed date or crew. Remind the scheduler of unfinished multi-day drafts before locking another job.

- Project Job Schedule filters by year (2015 onward), month or all months, person and day status. Open means rostered, including assigned workers. Unallocated excludes saved reservations. Blocked follows Team Availability. For all workers a day matches if at least one person matches. Keep confirmed OFP totals separate from availability counts.

- Confirmed Visits shows locked and booked clients with phone, email and site. Keep unallocated-day reasons in Day notes. Today’s Jobs shows distinct locked and booked jobs for the current Sydney date. Keep the on-page schedule guide aligned with team membership and scheduling rules.

### Projects Explain — scheduling rules
Use Work CRM, Projects Explain (gid 184427990) and the CRM scheduling guide. The current Team A is Anil, Pritom and New Guy. Team B is Venus, Kush and Noor. Prefer Matt with A and Shane with B. Preserve roster blocks and saved commitments. Use 3+0 through 3+4 in both filters. A seventh technician requires verified additional capacity. Never count an electrician as a PV technician.
Plan four weeks from Systems release and confirm only the first two. Protect partial returns and urgent work, then use stock readiness and FIFO. Reserve PV completion work before filling Matt and Shane’s free days with electrical fixes and stock-ready battery work. Scott is flexible battery capacity, up to 12 days per month. Keep sales data unchanged. Record and reconfirm changes with reasons and notify the Projects Manager.
Keep the planner and crew checks aligned through pvProfile. Check project notes, extras, access, roof, removals and re-stringing. Allow one provisional day for an uncomplicated 6.6 kW terracotta site with Team B. Check the ten scenarios under How to use this page when changing allocations. Revenue targets are distinct from OFP.

System Job Schedule uses the same three date labels in Status and Date Status. Locked means any job placed on the date, including proposals. Show the actual date after rebooking. Open means a rostered date without jobs. Blocked means an empty date with no one rostered. Apply this before filtering by work or load. Keep Project approval, locking, booking and worker availability separate.

Install Management allows up to eight distinct jobs per date across all teams. Reuse an available person only between visits of the same rectification type. Keep other assignments exclusive, retain roster and site checks, and review travel time before locking.
