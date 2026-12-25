# Validation report

Local Windows x64, Node 24.22.1, PostgreSQL 19.0 from the embedded Windows package, Redis 8.12.2, Edge 159, Intel i7-12650H, 16 logical processors, 16 GB RAM. Tests used only synthetic documents and a separate hu_test database. The production specification uses PostgreSQL 17 and Redis 7 containers, which still require staging qualification.

## Results on 24 December 2026

- Prisma generation and both migrations passed in hu_test and an empty hu_dev database. Migration status was current.
- Strict TypeScript, ESLint and production Vite build passed. Nonblocking Rollup annotation warnings and an approximately 796 kB lazy editor chunk remain.
- npm audit reported zero known vulnerabilities after package updates and overrides. This is a point-in-time dependency result.
- 10 Vitest cases passed in 29.31 seconds including Supertest against real PostgreSQL, Redis and a BullMQ worker. Cases cover 10,000 generated IDs, injected collision retry, metadata validation, duplicate/missing files, XLSX, reference upload, authorization, CSRF rejection, logout, private downloads, lifecycle privacy, verification quota, replacement, revocation, exports and batch activation.
- Two Playwright cases passed in 11.3 seconds. They exercise manual verification, Arabic mobile direction, real employee MFA login, PDF upload, canvas preview and submission. Desktop, RTL mobile and editor screenshots were inspected.
- Rendered tests decoded the verification URL using jsQR from the actual PNG and four PDFs with offset crop boxes at 0, 90, 180 and 270 degrees. The PDFs were rendered at 2 pixels per point. No changed pixels occurred beyond the two overlay rectangles plus a two-pixel rounding margin. The tests also check an unchanged source buffer, malformed content, embedded script rejection, multiple pages and EXIF dimensions. The sample PDF rendering was visually inspected. This does not validate every font, device or print size.
- Compose files parsed as YAML. No Docker daemon or CLI was available. Container builds, Caddy TLS, remote storage, ClamAV, restore and physical print tests were not run.

## Small load exercises

The last integration run started with 22 fictional rows. The registration stage added three 1800 × 1200 PNGs concurrently in 1.44 s. Four groups of eight concurrent successful HTTP lookups completed in 215 ms total on the 25-row dataset. After 12 more individual uploads in reverse filename order, the two-slot worker took 7.49 s from dispatch until polling observed all pending, excluding upload and activation. Polling interval was 400 ms. Every row was then activated and ZIP and CSV downloads succeeded. These timings include localhost overhead and parallel document tests. They are not representative of million-row performance or sustained production traffic. Repeat with institutional distributions, concurrent users, long-duration workloads and real storage before setting SLAs.

## Reproduce

Use an isolated checkout and fresh database volume without institutional data. Run npm ci, node scripts/configure.mjs --test, docker compose -f compose.dev.yml up -d, npm run generate and npm run migrate. Leave npm run worker running in a separate terminal. Run the commands below in order. Use npm.cmd on Windows.

```sh
npm run lint
npm run check
npm test -- --reporter=verbose
npm run e2e
npm run build
npm audit
```

E2E starts its own API and Vite, so free ports 3000 and 5173. It expects a successful integration run with active fictional batch entries. Windows uses installed Edge. Elsewhere install Chromium via npx playwright install chromium. Tests create persistent fictional rows, disable their temporary accounts and intentionally keep the history. Reset the isolated test environment between runs if needed. Login and verification quotas are real. Never point the suites at a shared production Redis or database. The normal hu_dev configuration deliberately fails the integration guard.
