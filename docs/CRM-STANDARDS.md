# Mandatory shared CRM display rules

Approved 10 November 2026. Every current and future Work Management page must use `public/crm-standards.js`; do not introduce page-specific date or year ordering.

## Visual design

These rules apply throughout the CRM. Use the Grid Management register as the reference for comparable controls on current and completed views.

1. **Font sizes.** Use the shared type styles for page titles, section headings, filter labels, table text and KPI values. The same role uses the same size across boards. Give long values room by adjusting the layout.
2. **Colour palette.** Use Deep Plum `#291D38` for navigation, Petrol `#102F36` for feature panels and Teal `#087B83` for primary actions. Admin uses Navy `#12365A`, Blue `#28629A` and pale blue `#E9EFF5` for register values. Keep established workflow indicator colours. Get owner approval before introducing another palette colour or changing its role.
3. **Centred headings.** Centre section and KPI headings within their panels, filter labels above their controls and column headings over their values. Keep Client Name first and preserve the approved left-aligned client links.
4. **Grid lines.** Use light horizontal and vertical borders to separate register cells. Carry the dividers through the header and the sticky client column.
5. **Dark heading backgrounds.** Reserve solid dark backgrounds for headings that introduce a major group, such as Admin Work or Kanban lanes. Use the board colour and contrasting light text.
6. **Rounded corners.** Reuse the existing radii for cards, filter panels, inputs and value boxes of the same kind. Preserve explicitly approved square elements such as the Grid Kanban lanes and Crossover check indicators.
7. **Dropdowns.** When showing every value is meaningful, put a selectable All entry first inside the menu. Its checked state, closed label and submitted results must agree. Preserve individual and multiple selections, and verify Submit and Clear on each register that shares the control.
8. **Dashboard and KPI cards.** Reuse one metric-card layout across dashboards: equal-sized cards, a consistent heading position, a centred value and a reserved line for supporting detail when needed. Use equal split-header cards for workflow counts. The default is a dark green header, light mint body and centred count, with a deeper green summary tile. Boards may apply their own approved colours. Preserve locked typography and sizes. Preserve approved board-specific metrics and the existing placement of KPIs on current views.

## Years

Offer years through at least 2030 even when they contain no orders. Among year choices show the current Australia/Sydney year first, completed years newest to oldest next, then future years ascending. Keep All as a separate optional leading filter. Preserve all observed historical years.

Examples:

- In 2026 with records from 2024: 2026, 2025, 2024, 2027, 2028, 2029, 2030.
- From 1 January 2027: 2027, 2026, 2025, 2024, 2028, 2029, 2030.

The shared current-year calculation uses Sydney, including December/January timezone boundaries. Open Sales and Crossover year controls monitor rollover and update within 30 seconds, or on focus. They preserve the user's selected historical filter and avoid rebuilding inside-page forms. After 2030 the current year continues to be available automatically.

## Dates and timestamps

Display timestamps as `23 October 2026 9:30AM`: full month, no comma, uppercase AM/PM with no preceding space. All timestamp displays use Australia/Sydney, including daylight saving. Registers, inside pages, approvals, activity, submission and packing slips share the formatter. True date-only values display `23 October 2026`; do not invent a time. Missing dates stay unrecorded.

Store instants as ISO UTC or explicitly zoned timestamps, not formatted prose. Decision times remain server-assigned. Preserve canonical date field names, meanings and original signed values. Date/time entry uses the existing native browser controls and Sydney conversion helper.

## Crossover squares

Use a solid 22px bright green square, #24E36F, for a current approved inside-page check. Pending and stale checks use neutral squares. Keep readable text and hover details so colour is not the sole signal. No manual front-register toggle exists. The source evidence, contract version, approvals and server validation determine the indicator. Changes invalidate affected checks. Seven green squares do not themselves release a job; confirmed Submission is still required.

## Inside-page templates

Templates exist for Order Details, Grid, STC, Inventory, Pricing, Extras, Submission and Activity Log. They share the client, Sale ID and current approved order. STC and Inventory source integrations and the full extras catalogue remain pending. Do not describe template fields or sample attestations as a live external integration.

Run `node scripts/check-crm-standards.mjs` for rollover, ordering through 2030, long date format, Sydney daylight saving and date-only validation. Crossover tests cover indicator derivation and invalidation from saved evidence.
## Inside a register record

Place the section menu first on the left, with the department’s job summary underneath. Show the selected section’s work and actions on the right. On narrow screens stack the menu before the work area. Keep ordinary dates, status selectors and values in compact boxes sized for their content. Reserve wider space for notes, evidence or acknowledgements that need it. Use the existing font and type sizes.

Place a compact note editor directly below the selected section’s work. Show its saved notes beneath the editor on the same board, newest first, with author and timestamp. Keep notes linked to the client record and work section so the next person can follow earlier work.

## Front registers

Use the Grid register layout across management boards. Place register tabs first, followed by the applicable KPI summary, search controls and client register. Keep the client link and contact icons together in the first column. Use equal-sized value boxes, compact rows and light grid lines. Each board uses its approved background colours within this shared layout. Green is the default KPI palette.

The [Work CRM project flow](WORK-CRM-PROJECT-FLOW.md) defines department ownership, stage handoffs and notification steps. [Original Work CRM document](https://docs.google.com/document/d/1udv8GMIEJw_hEhogDzw-_ZpRMwa88gT5cqnI_bd9uno/edit)

## Approved register layout and Admin board scope

Approved 6 December 2026 for future builds. These rules take precedence over earlier descriptions of the same screens.

1. Use the same sequence throughout: hero header, approved table-style KPI cards, search bar, job register, then the selected job’s detail view. Keep the approved fonts, sizes and card format. Give Admin, Projects and Accounts distinct approved theme colours. Green is the default KPI palette.
2. Keep the search controls on one line, including on narrow screens using contained horizontal scrolling as needed. Default Month and Year to the current Australia/Sydney month and year. Provide previous and next year views on every board. Carry open December jobs forward into January using the same record and original sale date.
3. Use compact rows, equal-sized value boxes, light grid lines and boxed category headings. Client Name with contact shortcuts comes first, immediately followed by the board’s Status. In client details, order the fields Name, Contact, Email and Address. Place remaining fields by category in the order the team uses them to make its next decision.
4. Keep top and bottom horizontal scrollbars in sync and provide side scrolling for register rows. Inside the job, use numbered sections on the left and a bounded work panel on the right. Overflow scrolls inside the panel. Keep notes and saved history beneath the selected work.
5. Work starts when the job is sold. Admin acts first. Order approval supplies the approved record to downstream boards using the same job identity. Each board applies its own prerequisites before work can proceed.

| Admin board | Agreed purpose |
|---|---|
| Order Management | Check and approve the sold order. Approved data feeds the downstream boards. |
| Grid Management | Manage Grid applications in the register. Remove meter work and the Kanban view from this board during the approved build. Agree additional fields with the owner. |
| STC Management | Provide a front register and an inside record with approved fields arranged for Admin to copy into BridgeSelect. Review the supplied workbook before agreeing field mappings. |
| Meter Management | Give meter work its own board. Carry forward the installation, payment and Admin acknowledgement prerequisites for submission. Agree its fields and sections during review. |
