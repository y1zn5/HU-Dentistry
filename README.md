# HU-Dentistry

A separated React and Express application for registering finished documents, placing a certificate ID and QR code, approving issuance and verifying current status. No document design or original-text editing tools are provided. All examples are fictional. Nothing in this repository establishes university approval.

## Start in this Windows workspace

Node 24 and npm dependencies are installed. A local-only .env targets the empty hu_dev database. The ignored .local directory contains a private test cluster and a Windows Redis distribution. Keep these and private/ out of source control and deliverables. To restart the databases if needed, run `node scripts/windows-services.mjs`. The helper is specific to this workspace. To stop them after stopping the applications, use `node scripts/windows-services.mjs stop`.

In C:\Project\Gemini\HU-Den start three terminals, one per command. Use npm.cmd in Windows PowerShell.

```powershell
npm.cmd run api
npm.cmd run worker
npm.cmd run dev
```

Open [the local portal](http://localhost:5173/) or [staff login](http://admin.localhost:5173/). The verification URL uses https://example.invalid for safety. Test /verify/{code} locally. QR codes issued in development intentionally have no live destination.

## Fresh checkout

Use Node 24, Docker Compose v2, Git and a private working directory. Run the following from this folder. On Windows replace npm with npm.cmd if needed.

```sh
npm ci
node scripts/configure.mjs
docker compose -f compose.dev.yml up -d
npm run generate
npm run migrate
```

The generator refuses to overwrite an existing .env. It generates random development secrets and a loopback configuration matching .env.example. Wait for PostgreSQL to become healthy before migrating. Use a fresh volume on first setup. Start API, worker and Vite as above. A shared package manifest and lockfile serve both applications. Production runs the strict TypeScript backend via Node with tsx. Vite outputs separate bundles under frontend/dist/public and frontend/dist/staff. The verification host serves only the former. Use admin.localhost for staff access in a browser that supports loopback subdomains.

## First administrator

Fresh checkouts have no built-in passwords. The existing local workspace has a separately provisioned admin account. Its password is not stored in source control. The ignored local .env can specify LOCAL_ADMIN_ID to enable password-only login for that single Super account named admin on loopback hu_dev at admin.localhost:5173. Production and other employees still require TOTP. To restore TOTP for the local account, perform operator recovery to enroll the authenticator, remove LOCAL_ADMIN_ID and restart the API. Use a trusted private terminal. Choose a unique login and a 14–128 character password from a password manager. The credential prompt avoids putting the password in shell history.

```powershell
$credential = Get-Credential -UserName "employee.login" -Message "Create first HU-Dentistry administrator"
$env:HU_PASSWORD = $credential.GetNetworkCredential().Password
try { npm.cmd run admin -- $credential.UserName }
finally { Remove-Item Env:HU_PASSWORD; Remove-Variable credential }
```

Enroll the secret from the displayed otpauth URI directly in your authenticator. Keep it off shared screens, logs and web QR generators. Sign in and create a separate Officer and Approver. Initialization refuses to run while an enabled account exists. For authorized recovery after independent identity verification use the same private prompt and append `recover` after the existing login. Recovery replaces both factors and invalidates old sessions. It does not enable disabled accounts. Restrict shell and database access accordingly.

## Repository and guides

|Location|Responsibility|
|---|---|
|frontend/src|Public lookup, staff forms, records, batches, Konva editor and PDF.js preview|
|shared/rules.ts|Strict metadata, document and coordinate schemas shared by both apps|
|backend/src|HTTP, permissions, records, storage, document isolation, reports, queue and worker|
|backend/prisma|Schema, versioned migrations, runtime grants and initialization|
|backend/tests and e2e|Vitest, Supertest and Playwright checks|
|docker-compose.yml, Caddyfile, Dockerfiles|Separate production services, HTTPS proxy and persistent volumes|
|docs/examples|Original, stamped PDF and rendered PNG from a fictional test|

- [Implementation plan](docs/plan.md) and [architecture](docs/architecture.md)
- [API contract](docs/api.md) and [development Swagger](http://127.0.0.1:3000/docs)
- [Staff, batch and public guide](docs/guide.md)
- [Deployment, monitoring and backup](docs/operations.md)
- [Threat model, checklist and limitations](docs/security.md)
- [Tests and measurements](docs/testing.md)
- [Fictional stamped PDF](docs/examples/stamped.pdf) and [rendered output](docs/examples/stamped.png)

Do not issue official documents until the deployment gates in the operations guide have been met.
