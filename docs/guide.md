# Staff and visitor guide

## Verify a document

Open the portal on the agreed university domain. Enter the whole printed ID or select Scan QR. Grant camera access or choose a photo. The browser decodes frames locally and submits only the certificate ID to the current verification site. Camera capture requires HTTPS or a trusted local development origin. If using a separate phone camera, check the destination domain. The Arabic control switches direction and language. Compare the holder, title, type and dates to the presented document. A genuine link can be copied. A pending, expired, revoked, replaced or missing result cannot confirm current validity. Contact the issuing faculty through an independently known channel if details differ.

## Prepare a certificate

1. Sign in on the dedicated admin subdomain (locally http://admin.localhost:5173/) with the assigned account and current authenticator code. The dashboard reflects stored records. Use All Certificates to search or export the current page if permitted.
2. Choose Add Certificate. Drop one finished, unsigned, single-page PDF or ordinary 8-bit sRGB PNG/JPEG. Prefer PDF. Get a clean export from the designer if the file has signatures, forms, annotations, scripts or encryption. Keep the original with the designer.
3. Transcribe the actual metadata. Use the appropriate type. Fields marked with an asterisk are required. Private fields stay off public results. Register to allocate a permanent code. Use Edit metadata before submitting. A change of issue year needs a fresh registration.
4. In the Certificate Stamping Tool, inspect the original, move only the ID and QR into empty reserved areas and drag the QR corner to resize. Coordinates appear as percentages. X, font and QR size use width. Y uses height. Adjust text style and background for contrast. Zoom and pan with the scroll bars or trackpad. Avoid corners, logos, signatures and text. The QR is fixed black on white with a quiet zone.
5. For a new layout, save a named preset here or upload an optional reference in Placement Presets. A reference uses a sample ID and nonvalid QR. It never becomes a certificate. Reuse a name to version a placement or change the name to make a copy. Archive superseded versions. Check the actual design even if dimensions match.
6. Select Preview. Confirm only after comparing every field and both overlays. Submit for activation. Pending documents are available to approvers for review. If incorrect, leave unactivated and register a corrected document. Pending and issued metadata is locked.
7. An approver opens Pending Activations, reviews the original and actual server output and confirms activation. Separate employees are required by default. Test the QR on the issued output and an actual print at the intended size. Download or copy from the record. The original remains separate. Image inputs produce lossless PNG plus an on-demand PDF wrapper.
8. For revocation, open the record and supply a private reason. For a correction to an active credential, register, review and activate the successor first. Check both holders and issuance dates before choosing Replace and entering the new code. Replacement and revocation are terminal. Date expiry starts at midnight UTC following the expiration date.

## Batch guide

Save and test a preset first. Download the CSV header via Bulk Processing. Save UTF-8 CSV or a plain XLSX first sheet. Use exact lowercase column names from the template and English configured type names. Include filename with extension. Store dates as YYYY-MM-DD and identifiers as text. Avoid formulas, macros, links, hidden data and merged cells.

Use one completed document per row. The common title, issue date and type supply blank values. Upload the sheet, choose the preset and review matches. Upload the named files. Each must match exactly. Input order has no effect. Correct reported errors before continuing. For a bad manifest start another batch. For an interrupted upload select only missing files.

Review each linked original and confirm the common layout and recipient map. Confirm processing, then watch pending and failed counts. Retry unfinished work after resolving transient errors. An approver must review the stamped files before bulk activation. Each activation commits separately. Reopen and resume if interrupted. Download the ZIP and the CSV mapping once every entry is active. An expired or revoked member prevents a whole-batch export.

## Accounts and policy

Super administrators manage accounts, role grants, types, display zone and the approval rule. Hand each employee their enrollment secret through a protected channel separate from their password. Configure a standard time-based authenticator and dismiss the one-time secret. Removing access or changing an employee role invalidates their sessions. Keep a second named administrator for continuity. Review role changes and exports in Audit Logs. Sign out when finished by selecting the login with the exit icon.
