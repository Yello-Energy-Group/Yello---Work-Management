# Sales Management field mapping

## Hard rule — Sales CRM submission and rep access

- Current and Completed Sales use Phone, Email, Location and CID shortcuts only. Each opens its own value with Copy when available. This supersedes earlier SMS and WhatsApp shortcut instructions.

- Show the source Sales Date in the register and in Outcome alongside CID, Lead ID and Deal ID. Use the selected submission's salesDate when supplied, otherwise the order's Sales Date. Show “Not recorded” if both are missing.

- Sales reps submit sales orders in Sales CRM only. Each rep sees only their own orders there.
- A submitted order appears automatically in Work CRM Sales Management for authorised staff. Keep drafts in Sales CRM. Preserve the submission and approval stages. Delivery must not grant approval.
- The sales rep role has no access to Current or Completed Sales Orders in Work CRM, including direct links, search results and API responses. Enforce this on the server as well as in navigation. Earlier local rep previews do not grant production access.
- Match deliveries by Sale ID and submission version. Retries must not duplicate an order. Keep repeat purchases separate. Preserve the supplied Lead ID and Deal ID and show all three together in Outcome. The CID shortcut can also show the order CID on demand.

## Completed Projects to Completed Sales — 20 November 2026

[Duplicate of Completed Projects](https://yelloenergy.monday.com/boards/18440106617) supplies the 2,029 historical rows in Completed Sales. The register and eight detail pages share code and field labels with Sales Management. Each legacy record keeps its Monday board and item IDs. Outcome → Original Completed Projects record shows the exact names of all 30 Monday columns and their available original values. Management profile corrections, notes and uploads are stored separately from that snapshot.

| Exact Monday column | CRM field or disposition |
| --- | --- |
| `Client Name` | `Preferred Name`. The original `Client Name` label and value also appear in Outcome. |
| `Rep Name` | `Rep Name`. The Monday column `status_1` was renamed from `Sales Rep` without changing its existing selections. |
| `Year`, `Sales Date`, `Month` | Keep each under its original name. Use the source `Year` for filtering and the group year where `Year` is blank. Display valid `Sales Date` values in the register. Keep mismatches and malformed source dates in Outcome for review. |
| `Contact 1`, `Email 1`, `Location`, `Retailer Name`, `NMI`, `Site Instructions / Rep Advice` | Map without renaming. Use `Location` to derive `Suburb` and `Postcode` only where clearly identifiable. Retain any NMI that fails CRM validation in the original record. |
| `Sale Type + Connect` | Keep the original field and labels. Map unambiguous home/business labels to `Site Type`, `New Connect` to `New Connect`, and `Add Connect` to `Additional Connect`. Keep coupling and `Existing Connect` in the original record. |
| `Roof + Height + Phase + Grid` | Retain the original combined field. Populate `Roof Type`, `Height`, `Phase Type` and `Grid Provider` when each is clear. Leave mixed or unsupported values for review. |
| `System Size`, `Panel Brand`, `Inverter Brand`, `Deposit`, `Out of Pocket` | Preserve the named fields and their values. Retain source `Out of Pocket` separately from CRM `Total Price`. Product and Price pages require a verified signed sale before showing signed values. |
| `Panel +Inverter + Battery`, `No of Products`, `Extras`, `OFP Pay Mode` | Preserve exact labels and original selections. Verified signed line items and payment details are needed before mapping into the signed order. |
| `Design + Meter + SWMs`, `Meter Pic`, `Contracts + ID + Bill`, `Electricity Bill`, `Identification` | Retain each original attachment column name in Documents and its protected Monday links. Combined file columns require review before assigning specific CRM document labels. |
| `No`, `Subitems`, `Last Updated` | Keep source metadata under its original name where returned. `Last Updated` is the source edit time. |

The board has no per-item `Status` or `Completion Date` field. Both remain blank for historical rows. `System Type` requires a verified sale source. The preview reads a private snapshot outside Git, with `WORK_CRM_COMPLETED_PROJECTS_SNAPSHOT` available to point at a replacement. File contents and item updates remain in Monday.

## Monday Sales Prospect duplicate — 20 November 2026

The [Sales Prospect duplicate](https://yelloenergy.monday.com/boards/18440099980) now has a Sales Management view with CRM Status, Sales Date, Year, Rep Name and System Type. Client Profile Mapping uses the new fields and Source & Attachment Review retains the original fields and attachment columns.

- CRM `Status` (`color_mm9988yb`) is separate from `Source - Project Status` (`status0`). `Open` maps to `In Progress` and `Completed` maps to `Order Completed`. The source fields stay available for comparison.
- `Connection Type` (`dropdown_mm998jap`) is a single selection with `New Connect`, `Additional Connect` and `Remove Connect`. The original text column remains as `Source - Connection Type` (`text_mm97wjz5`). The owner confirmed that Site Type and Connection Type stay blank for review. `Legal Name` (`text_mm99w5cr`) stays blank until verified from source evidence.
- The existing `Retailer Name` dropdown includes NSW suggestions from the CRM. Keep existing values and use the original label for migration provenance. Preserve Monday Year and Sales Date independently, including the seven disagreements on the current board.
- The owner deferred Completion Date to a separate board and will review Completed Projects after the Sales Prospect mapping is complete. Completion Date is outside the Sales Prospect mapping scope.

## Migration review — 20 November 2026

Source review covered all 294 items in [Duplicate of Sales Prospect - 26](https://yelloenergy.monday.com/boards/18440099980) and all 2,029 items in [Duplicate of Completed Projects](https://yelloenergy.monday.com/boards/18440106617). Sales CRM field names and handover rules were checked against the [Client Profile at `c2374fe`](https://github.com/Yello-Energy-Group/yello-energy-sales-crm/blob/c2374fee24f589c04cc2d4e5401018d0e3e0a4b1/app/client-profile/page.tsx) and [Sales CRM business rules](https://github.com/Yello-Energy-Group/yello-energy-sales-crm/blob/c2374fee24f589c04cc2d4e5401018d0e3e0a4b1/docs/BUSINESS_RULES.md). The canonical master workbook was not available in the reviewed workspace. Reconcile its Final Draft fields and the production submission payload before a live import.

### Front register and completed register

| Target | Sales Prospect - 26 | Completed Projects | Mapping rule |
| --- | --- | --- | --- |
| Status | `Source - Project Status` (`status0`) | Completed board and year group. No per-item project status column. | Use `Order Completed` for explicit Completed status. Use `In Progress` for Open. Keep the source status and board/group placement. Treat historical board membership as completion provenance and check exceptions before importing it as an explicit status. Keep lead/deal status and crossover approvals separate. |
| Sales Date | `Sales Date` (`date4`) | `Sales Date` (`date4`) | Use the recorded sale date in the register. Keep legacy date-only values as dates. Preserve source creation, signature and submission timestamps separately. One current and eight historical sales dates are blank. |
| Year | `Year` (`status45`), with all 294 set to 2026 | `Year` (`color`) and groups labelled 2017–2026 | Keep source Year and group independently of Sales Date and Completion Date. Year and Sales Date disagree on 7 current and 56 historical items. Two historical Year cells are empty. Review discrepancies and malformed dates before assigning a year. |
| Completion Date | No dedicated field | No dedicated field. `Last Updated` (`last_updated3`) is a board edit timestamp. | Add a dedicated completion field. For new completions, save the authorised completion event with actor and timestamp. Backfill only from verified historical completion evidence. Undated completed orders may retain their completion status with Completion Date blank. |
| Rep Name | `Rep Name` (`label`), 294 populated | `Sales Rep` (`status_1`), 2,014 populated | Use the submitted order's rep identity for new orders. Resolve legacy labels to the corresponding rep, preserve the original text and flag the 15 missing historical values. |
| System Type | `System Type` (`text_mm97yzxc`), 294 populated | `Sale Type + Connect` (`dropdown_mkm1bgc1`) and product/contract evidence | Use the signed order's canonical System Type. Verify historical values against the contract or reliable sold-product evidence, keeping original labels and unmatched items. The combined sale type field describes several different properties. |

When an order moves to `Order Completed`, the same record appears in the completed register for its Sales Date year. Both registers use the same fields. The source `Year` and `Completion Date` remain independent. Orders without a valid Sales Date appear under Year Not Recorded. Preserve the underlying Last Updated and audit history even though Completion Date replaces Last Update on the front register.

### Record details and other source data

| Target | Mapping and gaps |
| --- | --- |
| Client Details | Map current `Preferred Name` or historical `Client Name` to Preferred Name. Capture Legal Name from verified contract or identification. Remove the `Legal Name Verified` control from the Work Management form and retain internal verification evidence. Map Contact 1, Email 1 and Location directly. Use separately prepared Street Address, Suburb and Postcode where available. Keep the original address and review ambiguous splits. Site Type is blank on the current board. Second contacts, company details and bill amount need a submitted source value where applicable. |
| Project Details | Use `New Connect`, `Additional Connect` and `Remove Connect`. The current board's Connection Type is blank across all rows. The historical board contains `New Connect` (694 items) and `Add Connect` (69), which map to New Connect and Additional Connect respectively when there is one unambiguous choice. Preserve `Existing Connect` (228 items), Sales CRM `Upgrade Connect`, `Not Given`, coupling and backup details, and any conflicting labels for review. No historical `Remove Connect` label was found. Use prepared Roof Type, Height and Phase Type where present, and preserve the historical combined roof/height/phase/grid value. Site visits, building type and strata need evidence where required. |
| Grid Details | Map NMI as text and preserve its original value. Map Retailer Name separately from Grid Provider. Carry the current prepared grid provider and retain the original historical combined network field. Meter Number, Pole Number and Lot/DP Number need a verified source where applicable. |
| Products | Keep each signed line, quantity, model and repeated inverter separately. Prepared current product fields give a starting point. Preserve the original product and quantity columns on both boards. Match short labels to verified contract or inventory records and keep an unresolved value available for review. Battery capacity units require verification. |
| Price and extras | Preserve `Out of Pocket`, `Deposit`, `OFP Balance` where supplied, payment mode, finance details and original extras. Keep the legacy Out of Pocket amount distinct from CRM Total Price. Retain the historical amounts, original combinations and formula provenance before deriving or reconciling any totals. Signed prices, STC values, discounts and itemised extras need the corresponding submitted contract data. |
| Documents and Activity Log | Preserve every original attachment and retain the source column, filename, file/asset ID and parent item. Historical `Meter Pic`, `Electricity Bill` and `Identification` have dedicated source columns. Verify files in combined columns before assigning signed or other labels. Keep Site Instructions / Rep Advice in Documents. Capture item updates and subitems with original actors, times and parent links where available. The Activity Log is one append-only client history outside Documents. Its final layout is pending. |
| Source identity | Keep source board ID plus Monday item ID, original group, migration reference where present, original source fields and CRM client/order IDs where verified. Completed Projects has no Migration Reference column. Check overlap across boards with reliable order evidence and preserve both source links when two rows are confirmed as the same sale. Matching by name alone is insufficient. The earlier current-board audit included 104 items absent from its latest listing. Reconcile their scope before treating the live list as a complete historical source. |

### NSW retailer selection

Reuse the Sales CRM's searchable `Retailer Name` pattern and `Other / Not Listed` fallback. Use the NSW electricity retailer category in the [Energy & Water Ombudsman NSW member directory](https://www.ewon.com.au/page/suppliers/list-of-member-providers) alongside the [Australian Energy Regulator's Energy Made Easy service](https://www.energymadeeasy.gov.au/) to check coverage and trading names. Verify availability where postcode or customer type matters. A starting list of NSW names checked for this mapping includes 1st Energy, ActewAGL, AGL, Alinta Energy, Altogether, Ampol Energy, Blue NRG, Commander Power & Gas, CovaU, Diamond Energy, Dodo, EnergyAustralia, Energy Locals, ENGIE, Flow Power, Localvolts, Momentum Energy, Nectr, Next Business Energy, Origin Energy, OVO Energy, Powershop, Red Energy, Shell Energy, Sumo and Tango Energy.

Preserve the imported label even when an alias is normalised. For example, `Energy Australia` maps to `EnergyAustralia` and `First Energy` to `1st Energy`. Keep historical names such as `Simply Energy`, embedded providers, `Off Grid`, `Not Available` and multi-value entries available for review. Preserve blanks. The current board has a retailer entry for all 294 items, including 17 marked `Not Available`. Completed Projects has 1,136 populated entries.

### Submission and migration checks

- Capture the rep's submitted order by stable Client ID, Sale ID and submitted version, with the submission time, rep identity, selected path and any outstanding checks. Retain the immutable submitted snapshot and make subsequent Management corrections auditable. Apply signed-field changes through the controlled approval and replacement-version process. The reviewed Sales Submission page sets submission state in the browser, and the reviewed Work Management app reads sample records. A durable shared handover or import interface still needs verification or implementation.
- Before moving data, reconcile the record scope and existing year discrepancies across both boards and run a read-only migration preview. Check record and unique-key counts, unresolved year/status/connection/rep values, attachment and child record counts, and cross-board duplicates. Compare source and proposed destination values, retaining unmapped originals. The preview should show which fields or files require manual review before any import.

## Earlier order-register review

This documents the early order-register review. The active Management Sales Record now follows `MANAGEMENT-SALES-RECORD.md`, with Preferred Name and the eight approved record pages. Historical mappings below are retained for reference, not as competing field definitions.

The register and order layout use observed Sales CRM source labels. Source inspected: the Sales CRM `app/app/client-profile/page.tsx` and `app/app/rep-leads/page.tsx`. The master workbook and production order payload still require reconciliation before importing live records.

| Requested information | Visible label | Mapping decision |
|---|---|---|
| Name | Client Name | Existing register/checklist label; preserve each source order identity separately. |
| Order number | Sale ID | Preserve the Sales CRM Sale ID. Each order has its own CID, including repeat purchases. Keep Lead ID and Deal ID from the source. |
| System Type | System Type | Signed-contract product information. |
| Site Type | Site Type | Associated client/site information from the approved order version. |
| Sales Rep | Sales Rep | New order-level field pending source-payload verification; no equivalent order field found in inspected Client Profile. Do not infer from the signed-in user. |
| PV Size | System Size | Existing panel-system label; do not substitute inverter capacity. |
| Battery Size if given | Battery Size | Existing product field; absence is not zero capacity. |
| Phase | Phase Type | Site phase; not `Inverer Phase Type`. Preserve the latter's source spelling in Product Information. |
| Site installation notes | Site Visit Notes | Reuse existing site notes field; keep Remote Visit Notes separately in the full profile. Do not replace these with later activity text. |
| Last updated notes | What Happened | Existing activity text, projected from the latest applicable post-submission order update. No duplicate notes column/storage field. |
| Sales Date | Sales Date | New explicit order-level field pending source-payload verification; do not infer it from Signed Contract Date. |
| Last update | Last Update | Existing timestamp label; in the live workflow this must refer to the latest applicable order update, not page access or contact-link clicks. |

Full-order layout follows Client Information, Site Information, Grid Information, Product Information, Price Information, Document Information and Sale Submission Information. The present layout is a subset for review, not a complete production schema. Repeated product lines, conditional fields, prices, signed documents and complete source payload rendering require the actual approved order data contract.

The owner requested populated fictional examples after the initial blank layout. The register now contains 25 labelled fictional sample orders in a 20-row-high area, with 34px rows. These are never imported or treated as approved records. Masked phone numbers and example.com email addresses do not identify real clients. Phone, Email, SMS and WhatsApp shortcuts show sample contact details without initiating communications. Search matches Client Name and Sale ID. Full-order samples preserve the matching field values and the shared YEG/CID/DEAL suffix. Preview activity remains memory-only, scoped to the sample order, and is not a durable audit store.
