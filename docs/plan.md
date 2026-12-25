# Implementation plan
The workspace contains a circular red and green bilingual faculty mark only. No certificate geometry or asset authorization can be inferred. Use text branding and synthetic preservation fixtures. Scope is registration of finished single-page documents with exactly two additions.

1. Separate Vite client, Express API, BullMQ worker and shared validation. PostgreSQL owns durable state. Redis owns expiring sessions, counters and queue delivery. Private blobs use generated keys and hashes.
2. Model employees with one assigned role and permission sets, version sessions for immediate invalidation, require TOTP, origin checks and request headers. Restrict account bootstrap and recovery to trusted operators.
3. Validate type-specific metadata and inspect bytes before storing. Link each certificate to a type, preparer, source, optional batch and immutable preset version. Keep searchable fields indexed.
4. Allocate cryptographic year IDs with unique constraints and retry. Encode configured HTTPS URLs only.
5. Preview oriented pixels or PDF crop in Konva. Normalize x by displayed width and y by height. Scale square QR and text by width. Validate bounds and collisions independently on server.
6. Transform top-left positions into rotated PDF user space or oriented image pixels. Write separate hashed output. Compare exported pixels and decode actual QR.
7. Compare-and-set draft to pending after confirmation and stamping, pending to active after review and optional separate approver check. Store snapshot and transactional history. Derive expiry by date. Require reason for revocation or link a distinct active successor.
8. Exact indexed public lookup, status only outside validity, allowlist fields, no-store and rate limits to reduce disclosure and enumeration.
9. Match manifest by filename, review, queue per record, prevent duplicate processing via unique keys and state guards. Stream archives.
10. Gate dashboard, pagination, exports, account management, settings and append-only event access by permission.
11. Exercise migration, service boundaries, browser, document preservation, concurrency and failures with fictional data. Check dependencies and document file parser, resource exhaustion, authorization and privacy risks.
12. Package separate services behind HTTPS. Document backup, recovery, domain continuity, security and institutional acceptance gates.
