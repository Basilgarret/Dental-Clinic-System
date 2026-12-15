// Welcome to our project //
Instructor: Jaafar Omar (Handsome just like Basil) 

// Private Dental Clinic System //

Members: Basil Sunog
         Jane Rose Gementiza

Progression: 80%

Google Maps
-----------

Clinic location frames use the Google Maps Embed API when `GOOGLE_MAPS_API_KEY` is set in the root `.env` file. Enable the Maps Embed API and billing in Google Cloud, and restrict the browser key by HTTP referrer to the app's local/LAN address and production domain. Restart the server after changing `.env`. Without a key, the app falls back to a Google Maps embed URL and an Open in Google Maps link.

The patient dashboard includes an embedded Google Map and a search for approved clinics by clinic name, city, or region. The map searches around the user's current Maps location when the field is empty, or focuses on a matching clinic or the entered location. The clinic directory also links to Google Maps for nearby dentists. External Maps searches open in a new tab; they do not require the Places API or share browser location with this app.

Gmail account emails
--------------------

The backend uses the Gmail API with OAuth 2.0 to send signup verification and password-reset links. Email is required for self-registered accounts; after following the verification link, users are returned to sign-in and must enter their credentials to open their workspace. Email verification is a one-time account activation and remains in effect after logout. Verification and password-reset tokens are stored as SHA-256 hashes and expire after 24 hours and one hour, respectively.

To configure Gmail:

1. In Google Cloud Console, create a project, enable the Gmail API, and configure the OAuth consent screen. Add the Gmail account that will send email as a test user while the consent screen is in testing.
2. Create an OAuth client ID for a Web application and add `http://localhost:3001/oauth2callback` as an authorized redirect URI. Copy the client ID and secret into the server `.env` as `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET`.
3. Set `GMAIL_REDIRECT_URI=http://localhost:3001/oauth2callback`, `GMAIL_SENDER_EMAIL` to the authorized sender account, and `APP_BASE_URL` to the browser-accessible app URL. For local use, the values in `.env.example` work when the app is served on port 4000.
4. Run `npm --prefix Js run gmail:authorize`. Open the printed URL, sign in as the sender account, and approve Gmail send access. Copy the printed refresh token into `GMAIL_REFRESH_TOKEN` in `.env`. Treat the token like a password; do not commit it or share it.
5. Restart the backend. Signup sends a verification email; the sign-in screen also has links to resend verification and request a password reset.

The OAuth client only requests the Gmail `gmail.send` scope. OAuth apps left in Google's testing mode may receive refresh tokens that expire after seven days; configure and publish the consent screen for your deployment as required by Google.

If mail delivery fails, the API reports a targeted recovery hint for common OAuth, permission, API enablement, quota, and network errors. After changing Gmail credentials, restart the backend. Existing accounts are kept verified during migration; newly registered accounts must use the verification link before signing in.

API documentation and testing
-----------------------------

Start the backend, then open `http://localhost:4000/api/docs` for the interactive Swagger UI or `http://localhost:4000/api/openapi.json` for the OpenAPI specification.
For JMeter, use `http://localhost:4000` as the base URL, add an HTTP Cookie Manager for authenticated requests, and send `Content-Type: application/json` with JSON request bodies. `/api/health` is public; patient and clinic-management endpoints require a signed-in session.

The authenticated patient, appointment, dental-record, prescription, transaction, dentist, and service lists accept optional `page` (1-based), `pageSize` (1–100), and supported filter parameters. Appointments, records, prescriptions, and transactions accept `dateFrom` and `dateTo`; patients filter on their registration date. `search`, `patientId`, `dentistId`, and `status` are supported only for applicable resources. Requests without filters or pagination keep returning the legacy array response. Filtered or paginated requests return `{ items, total, page, pageSize, totalPages }`.

Run backend validation and API tests with `npm test` (or `npm --prefix Js test`).

Free demo deployment (Render + Neon)
------------------------------------

The root `render.yaml` configures one Render Free web service that serves both the frontend and API. For a demo database, use a Neon Free PostgreSQL project; copy its pooled connection string with `sslmode=require` into the service's `DATABASE_URL` setting. The app and schema migration accept this URL as well as the local `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` settings.

1. Create a Neon project and keep its pooled connection string private. In a local PowerShell window, enter it without echoing it and run the schema migration:

   ```powershell
   $databaseUrl = Read-Host "Neon pooled PostgreSQL connection string" -AsSecureString
   $env:DATABASE_URL = [System.Net.NetworkCredential]::new("", $databaseUrl).Password
   npm --prefix Js run migrate
   ```

2. Create the first Administrator account against that database. Run this while the same `DATABASE_URL` remains set; the script prompts for the password without displaying it:

   ```powershell
   npm --prefix Js run create-admin-account
   Remove-Item Env:DATABASE_URL
   ```

3. Push this repository to a Git provider connected to your Render account. In Render, create a **Blueprint** from the repository and review `render.yaml`. Set `DATABASE_URL` to the Neon pooled URL when prompted. After Render assigns the service URL, set `APP_BASE_URL` to that exact HTTPS URL in the service's environment settings and redeploy. `SESSION_SECRET` is generated by the Blueprint; do not replace it with a committed value.
4. Configure the `GMAIL_*` environment variables in Render if users need email verification and password-reset links. Set up Gmail OAuth for the production sender and ensure its refresh token remains private. Until email is configured, do not invite people to self-register; verification and password-reset emails will not work.
5. Open the Render service URL and confirm `/api/health` reports a connected database. Use only synthetic demo data.

This free deployment is for demos and testing, **not real patient or production data**. Render Free services can sleep when idle and have an ephemeral filesystem; uploaded clinic documents can be lost on restart, spin-down, or redeploy. Free hosting also does not establish that the service meets your organization's healthcare privacy, security, backup, or regulatory requirements. Do not upload real patient records or identity documents. Before a real deployment, select hosting and file storage approved for the data and jurisdiction, configure durable backups and monitoring, and complete a security and privacy review.

k6 load and stress tests (six local workflows)
--------------------------------------------

The k6 script at `performance/k6/login-dashboard.js` tests only six local workflows: login/logout, dashboard data, searching and paginating appointments, creating/rescheduling appointments, creating/updating dental records and prescriptions, and creating transactions/updating payment status. It does not call Gmail or Google Maps. Use pre-created test accounts; signup and password-recovery flows are intentionally excluded.

The test needs a dedicated Patient account, a dedicated Administrator account, and an approved test clinic with an active dentist. Each iteration creates synthetic appointment, dental-record, prescription, and transaction rows marked `K6_PERFTEST:`. Run only against an isolated test database. Remove generated notifications and test records after testing with:

```sql
BEGIN;
DELETE FROM notifications
WHERE entity_type IN ('appointment', 'transaction')
  AND entity_id IN (
    SELECT id::text FROM appointments WHERE notes LIKE 'K6_PERFTEST:%'
    UNION
    SELECT id::text FROM transactions WHERE description LIKE 'K6_PERFTEST:%'
  );
DELETE FROM appointments WHERE notes LIKE 'K6_PERFTEST:%';
DELETE FROM dental_records WHERE notes LIKE 'K6_PERFTEST:%';
DELETE FROM prescriptions WHERE notes LIKE 'K6_PERFTEST:%';
DELETE FROM transactions WHERE description LIKE 'K6_PERFTEST:%';
COMMIT;
```

1. Use a local development server or an isolated staging environment that you own. Start the backend with `npm start` and confirm `http://localhost:4000/api/health` reports a connected database. The test repeatedly logs in, so a production-mode login rate limit can stop the run; do not weaken production protections to accommodate a test.
2. Create or choose dedicated, verified **Patient** and **Administrator** test accounts, plus an approved test clinic with an active dentist. Prepare these accounts before the run; do not use signup or email-recovery flows during testing.
3. Install k6 for Windows with `winget install k6 --source winget` if it is not already installed.
4. In PowerShell, enter the test account credentials into environment variables:

   ```powershell
   $env:K6_USERNAME = Read-Host "Patient test username"
   $securePassword = Read-Host "Patient test password" -AsSecureString
   $env:K6_PASSWORD = [System.Net.NetworkCredential]::new("", $securePassword).Password
   $env:K6_ADMIN_USERNAME = Read-Host "Administrator test username"
   $secureAdminPassword = Read-Host "Administrator test password" -AsSecureString
   $env:K6_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", $secureAdminPassword).Password
   $env:K6_CLINIC_ID = Read-Host "Approved test clinic ID"
   $env:K6_DENTIST_ID = Read-Host "Active dentist ID in that clinic"
   ```

5. To view k6 results in local Grafana, install Docker Desktop for Windows from the [official Docker install guide](https://docs.docker.com/desktop/setup/install/windows-install/). Start Docker Desktop and wait for it to show **Running**. Then, from the repository root, start Prometheus and Grafana:

   ```powershell
   docker compose -f performance\docker-compose.yml up -d
   ```

   This Compose file starts only Grafana and Prometheus; the clinic API and PostgreSQL run separately. If the application slows under concurrent users, check API/database and Windows memory usage as well as `docker stats`—the monitoring containers are not the application server.

   Check that both containers are running with `docker compose -f performance\docker-compose.yml ps`. Open Prometheus at `http://localhost:9090` and Grafana at `http://localhost:8765` (Grafana's container port 3000 is mapped to host port 8765, outside the excluded Windows port ranges on this machine). On first Grafana login, use `admin` for both username and password, then set a new password. Grafana's Prometheus data source and the **Dental Clinic Six-Action Load Test** dashboard are provisioned automatically.
6. In the same PowerShell terminal where you set the test credentials, run the load profile. It holds 5 virtual users for one minute. Each iteration performs the six workflows, including Patient and Administrator sign-in/out and the associated local API requests. The helper sends metrics to Prometheus over HTTP:

   ```powershell
   .\performance\run-k6.ps1 -Profile load
   ```

   To print each request's status and duration during a diagnostic run, add `-ShowRequestTimings`, for example `.\performance\run-k6.ps1 -Profile stress -DatasetSize 200000 -ShowRequestTimings`. Per-request console output adds overhead and can affect measured performance; omit the switch for benchmark results.

   Set `K6_USERNAME`, `K6_PASSWORD`, `K6_ADMIN_USERNAME`, `K6_ADMIN_PASSWORD`, `K6_CLINIC_ID`, and `K6_DENTIST_ID` in this same PowerShell terminal first. Environment variables set in another terminal or in a closed terminal are not available here. Run this command from the repository root.

   The test requests a bounded 25-row page for large dashboard lists, matching the app's paginated list views. The test thresholds are average response time at or below 2 seconds, p95 at or below 3 seconds, under 1% failed requests, and over 99% checks passing. Run against local development or isolated staging only.

7. To measure database growth, create a dedicated local PostgreSQL test database whose name contains `test`, `testing`, or `performance`. Set `PGDATABASE` to that database and run the schema migration:

   ```powershell
   $env:PGDATABASE = 'dental_clinic_test'
   npm --prefix Js run migrate
   ```

   Create a verified Patient test account, a dedicated Administrator account, and an approved test clinic with an active dentist in that database, then start or restart the backend with the same `PGDATABASE`. Do not seed development data containing real patients or any production database. In the same PowerShell session, set the Patient username and explicit seed opt-in. For each data size, seed the cumulative row count and run the same fixed ten-user, one-minute matrix profile:

   ```powershell
   $env:K6_USERNAME = Read-Host "Test username"
   $env:ALLOW_PERFORMANCE_SEED = 'YES'
   node Js\seed-performance-data.js --target 1000
   .\performance\run-k6.ps1 -Profile matrix -Vus 10 -DatasetSize 1000
   node Js\seed-performance-data.js --target 10000
   .\performance\run-k6.ps1 -Profile matrix -Vus 10 -DatasetSize 10000
   node Js\seed-performance-data.js --target 50000
   .\performance\run-k6.ps1 -Profile matrix -Vus 10 -DatasetSize 50000
   node Js\seed-performance-data.js --target 100000
   .\performance\run-k6.ps1 -Profile matrix -Vus 10 -DatasetSize 100000
   node Js\seed-performance-data.js --target 200000
   .\performance\run-k6.ps1 -Profile matrix -Vus 10 -DatasetSize 200000
   ```

   Each target is the **baseline** number of seeded synthetic rows across appointments, dental records, prescriptions, and transactions for the test Patient, distributed across those tables. The k6 workflow also creates marked rows during the run, so the final total will be higher. Seeding adds only marked synthetic rows and never deletes data. It requires `ALLOW_PERFORMANCE_SEED=YES`, refuses production mode, and verifies that the current database name identifies a test database. The maximum seeded baseline is 200,000 rows.

8. The `matrix` profile holds a fixed number of virtual users for one minute and accepts `-Vus` values from 1 through 200. Increase concurrency in controlled steps while keeping the database size and workflow constant. For a gradual run capped at 50 users, use:

    ```powershell
    .\performance\run-k6.ps1 -Profile staged-50 -DatasetSize 200000
    ```

    This profile ramps through 10, 25, 40, and 50 virtual users, holds each stage for one minute, then ramps down (about 7 minutes including graceful stop). It requires at least 2 GB of free memory before starting and aborts on sustained severe HTTP failure or latency. Use an isolated test database and monitor system health; larger concurrency tests should use an adequately provisioned staging host. With the database fixed at 200,000 rows, run:

   ```powershell
   foreach ($vus in @(25, 50, 100, 200)) {
     .\performance\run-k6.ps1 -Profile matrix -Vus $vus -DatasetSize 200000
   }
   ```

   The k6 summary reports each of the six workflows as a `workflow_duration` average; `http_req_duration` is the overall average across HTTP requests, and `http_req_failed` is the overall failed-request rate. Failed checks and their rates are also listed in the summary. Every run prints a unique Grafana test-run ID, and the metrics include that ID so separate runs can be inspected without combining their results.

   Or use the ramping stress profile to progress through 25, 50, 100, 150, and 200 users, with one minute held at each stage:

   ```powershell
   .\performance\run-k6.ps1 -Profile stress -DatasetSize 200000
   ```

   The matrix run reports failure against targets of average response time <= 2 seconds, p95 <= 3 seconds, and HTTP failures < 1%; these targets do not by themselves stop the run. The stress profile aborts only for severe conditions (HTTP failures >= 10% or p95 approaching 60 seconds), and reports target-threshold failures in its final summary. This lets the run continue beyond the first target miss to observe higher stages, but stop with `Ctrl+C` if the computer or database becomes unhealthy. If the stress profile aborts, use the last visible VU stage as the observed breaking range; if it reaches 200, report “at least 200 VUs,” not an absolute maximum. The teardown probes `/api/health` for up to 30 attempts and Grafana records time until both API and database health return. Afterward, check `http://localhost:4000/api/health` as well.

9. In Grafana, open **Dashboards → Performance → Dental Clinic Six-Action Load Test**. Keep the dashboard open while k6 runs; it refreshes every 15 seconds and selects the newest test run by default. The **Test run** selector lists available runs newest-first, and can be used to inspect another run. If panels show **No data**, select the run ID printed by k6 and expand the dashboard time range to include when that run happened; an older run outside the selected time range has no visible samples. The dashboard displays seeded database load, active virtual users, each of the six workflow averages, endpoint latency, and separate overall averages: an equal-weight mean of the six workflow averages and a request-weighted HTTP response average. It also shows HTTP request error rate, functional-check failure rate, post-load API/database recovery time, and tables for failed requests and checks. A `timeout` recovery result means the health check did not succeed during the 30 attempts. Use the k6 end-of-test summary for exact p95/p99 percentiles; the exported histogram has a 10-second ceiling. The observation panel explains how to interpret transport failures versus HTTP responses and failed workflow checks. The dashboard uses the provisioned **Prometheus** source at `http://prometheus:9090` inside the Docker network. Do not select any older manually added data source that uses `localhost:9090`.

   You can also open **Explore**, choose the provisioned **Prometheus** data source, and try these queries:

   - Search for metrics beginning with `k6_` in the metric selector.
   - `k6_vus{test_run="<run-id>"}` — active virtual users for one run.
   - `sum by (workflow) (k6_workflow_duration_milliseconds_sum{test_run="<run-id>"}) / sum by (workflow) (k6_workflow_duration_milliseconds_count{test_run="<run-id>"})` — average duration for each of the six workflow actions.
   - `sum by (name) (k6_http_req_duration_milliseconds_sum{test_run="<run-id>"}) / sum by (name) (k6_http_req_duration_milliseconds_count{test_run="<run-id>"})` — average response time by API endpoint.
   - `100 * sum(k6_http_req_failed_total{test_run="<run-id>",condition="nonzero"}) / sum(k6_http_reqs_total{test_run="<run-id>"})` — failed request percentage for that run.

   If results are empty, confirm the k6 command is still running or has just finished, check `http://localhost:9090`, and inspect container status with `docker compose -f performance\docker-compose.yml ps`.
10. Stop Grafana and Prometheus when finished:

    ```powershell
    docker compose -f performance\docker-compose.yml down
    ```

    Clear the test credentials and fixture settings from the PowerShell session with `Remove-Item Env:K6_USERNAME, Env:K6_PASSWORD, Env:K6_ADMIN_USERNAME, Env:K6_ADMIN_PASSWORD, Env:K6_CLINIC_ID, Env:K6_DENTIST_ID, Env:ALLOW_PERFORMANCE_SEED`.

The k6 OpenTelemetry output sends metrics over HTTP protobuf to Prometheus' OTLP receiver, enabled in `performance/docker-compose.yml`. The helper script sets this endpoint explicitly. These local monitoring ports are bound to localhost. Do not run load profiles against production; the app's production login endpoint is rate-limited.

The transactions table stores `dentist_id` as a nullable foreign key to `dentists(id)`. The schema migration backfills existing transactions from each patient's assigned dentist, and new transactions derive the dentist from the selected patient. A clinic can have multiple dentists through `dentists.clinic_id`; an appointment stores the selected dentist in `appointments.dentist_id`. Run `npm run migrate` from the backend package (`Js`) to apply the schema changes to PostgreSQL.

Multi-clinic deployment and administrator handoff
--------------------------------------------------

This system is intended to support multiple clinics. The organization receiving the deployment—not the development team—must appoint the platform operator responsible for the production Administrator account and clinic verification. Do not launch clinic registration until the receiving organization has assigned an operator and established review coverage; unapproved clinics remain pending and are hidden from public search.

See [MULTI_CLINIC_DEPLOYMENT_HANDOFF.md](./MULTI_CLINIC_DEPLOYMENT_HANDOFF.md) for the initial Administrator setup command, secure credential handoff, clinic review process, and operational continuity checklist.