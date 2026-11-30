# Grid & Meter first build

Client Name is the first register column, followed by Grid Status, Grid Provider and NMI.

Later crossover update: Grid field values, file metadata and Grid history now save through the shared local client API (`gridReview`) so Job Crossover Check reads the same approval evidence. File contents remain in browser IndexedDB. Browser-only storage descriptions below document the first build. External provider connections remain unimplemented.

Reference: Google Drive Excel file `1nHqRp0jJarl93zh3h6Prrkk0YT5jbhzW`, read only on 9 November 2026. Its customer records and protected file links are not imported, committed or published.

Observed source labels: `Grid Status`, `Sales Prospect Details`, `Grid Applied Date`, `Approval Number`, `Approval Date`, `Meter Applied`, `Meter Date + Time`, `Meter Ins Date`, `Files` / `Grid + Meter File`, `Email`, `Creation Log`, `Year`, `link to Client Projectline`, `Grid Provider`.

The front register uses existing Sales CRM Client Name, Contact 1, Email 1, Location, NMI, Sale ID, Sales Date and Last Update. Status is a display projection of Grid Status, Meter Applied and Payment Done; these source fields remain distinct. Creation Date is a separate timestamp, not a silent rename of the actor/time Creation Log. Install Date, Payment Done and Payment Proof Received supply the new workflow requirements. Turnaround columns are derived and never replace source dates.

Two views: application register, then a linked order with Grid Approval first, Net Meter Application second and Payment Done third. Provider and status filters combine with text search and outstanding-deadline filtering. There are 25 fictional sample orders linked to the same sample Sale IDs. These are not actual applications or lender/payment evidence.

First-build timing assumptions supplied for review: 10 Sydney calendar days from Sales Date to Approval Date; 48 elapsed hours from confirmed payment proof to meter application; unresolved meter applications escalate at 72 hours. Install Date to meter submission is a separate elapsed measure. Completed applications retain their actual lateness; missing dates do not become zero. No payment proof means no invented payment deadline. Meter Not Required suppresses its SLA alerts.

Notifications are visible in-app on open and while reviewing. External delivery, scheduling, recipients, production authentication and live source synchronisation remain unconnected. The register and detail changes are saved to a browser-local sample store. Attachment blobs use IndexedDB; sample documents download as explicitly fictional text. Production files/audit will need shared backend storage and permissions.
## Imported Monday register — 20 November 2026

Grid Management opens the local snapshot of [Duplicate of Grid & Net Approvals](https://yelloenergy.monday.com/boards/18440106270). The Current Year register uses the Sydney calendar year and the imported Year field. Status cards count the matching jobs and filter the register. Client shortcuts precede Grid Provider and NMI. Keep source row IDs stable. Management can record Standard or Complex approval type and an installation date in the local review. A complex approval requires additional information. Open the net meter section only after the installation date is supplied. All 1,064 records are retained in their four source groups, with 851 verified NMIs and 213 blank NMIs. Keep NMI as text to preserve leading zeros. Attachments and linked sales records retain their Monday links.

The snapshot is for local Management review. The local workflow remains accessible from the register. The import does not assign historical approvals to CRM sale records or trigger deadlines, crossover release or provider submissions. `WORK_CRM_GRID_APPROVALS_SNAPSHOT` can point to a replacement snapshot.
# Admin completion workflow

Grid Approval Work records the grid submission screenshot and Admin's approval confirmation. Installation and Payment Confirmation records the completed installation date and the receipt of client payment separately. Both confirmations must be saved before recording a net meter application.

Existing PV defaults to exemption once Admin selects Yes. Admin can proceed with meter work only for an analog-to-smart upgrade or a single-to-three-phase meter board upgrade. Attach the meter submission screenshot before recording the application. Closing a metering job requires the confirmed meter installation date, retailer contact or platform update, and supporting notes. For exempt jobs, the preview records retailer or platform confirmation of the exemption instead of a meter installation date.

Job detail shows available linked submission documents and uploaded evidence. Admin notes, confirmations and attachments appear in the job activity history. Saved changes use the local review API, with revision checks on concurrent saves. External applications are submitted on the provider platform. Run `node scripts/check-grid-completion.mjs` against isolated fictional jobs to check the gates.
## Payment date from Accounts · 30 November 2026

On a uniquely linked sale, Confirmation reads the date of the verified client receipt that settled the OFP and Extra amount due. Payment Management shows the same date under Net Meter Request. STC receipts are tracked separately. A partial client payment leaves the confirmation date pending. Use the receipt's payment date even when Accounts records it later.

Projects supplies the completed installation date. Both source dates and Admin acknowledgement are required before meter work can proceed. Payment settlement alone does not submit a meter application.
