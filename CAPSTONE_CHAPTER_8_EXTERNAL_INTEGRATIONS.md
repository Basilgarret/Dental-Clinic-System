# CHAPTER 8

# EXTERNAL API AND TECHNOLOGY INTEGRATION

This chapter describes the APIs and supporting technologies implemented in the Dental Clinic System. It documents the browser-based interface, Node.js and Express backend, PostgreSQL database, Gmail API email delivery, and Google Maps integration. Each integration is described in terms of its purpose, configuration, data flow, error handling, verification evidence, and known limitations.

The discussion reflects the implementation in this project. The system does not use the sample guide's Open-Meteo, Brevo, RabbitMQ, or SOAP services; those technologies are not presented here as project features.

## 8.1 INTEGRATION OVERVIEW

The Dental Clinic System uses a browser-based frontend served by the Express backend. The frontend communicates with the backend through REST endpoints using JSON. Express validates requests, applies authentication and role checks where required, and reads or updates application data in PostgreSQL.

The application has dental-clinic-specific workflows for patient profiles, appointments, dental records, prescriptions, transactions, dentists, services, and clinic operations. Its multi-clinic workflow includes clinic applications, administrative review, and a public directory that displays approved clinics. These workflows distinguish the system from a generic appointment or patient-record application.

Two Google services are integrated for specific purposes:

| Service | Purpose | Integration boundary |
|---|---|---|
| Gmail API | Sends account verification, password-reset, and related account emails | Called by the backend using OAuth 2.0 credentials; credentials are not supplied by the browser |
| Google Maps | Shows clinic locations and opens nearby-dentist searches | The backend redirects map embeds to Google Maps; directory search links open Google Maps in a separate tab |

### 8.1.1 System integration requirements

The following requirements define the integration scope and provide criteria for evaluating the system against the project integration guide.

| Requirement | Specification | Current implementation and acceptance evidence |
|---|---|---|
| INT-01: External technology | The system shall integrate at least one project-relevant external API or technology. | Satisfied: Gmail API supports account email workflows, and Google Maps supports clinic location features. |
| INT-02: Credential protection | Secret credentials shall be supplied through local environment configuration and excluded from source control and public demonstrations. | Satisfied by the documented setup: real `.env` files are ignored by Git, while example files contain configuration placeholders. The Gmail OAuth refresh token is printed by the local authorization helper and must be treated as sensitive terminal output. |
| INT-03: Data-flow documentation | The system shall document the purpose, configuration, and data flow of each external integration. | Addressed in Sections 8.4 and 8.5, including the Gmail account-email flow and Google Maps location flow. |
| INT-04: Failure handling | The system shall avoid reporting a successful operation when an external service is unavailable or returns an error or unusable result. | Partially satisfied. Gmail request failures propagate to the API error handler and do not produce a success response. The map endpoint validates its input and provides a no-key URL fallback, but Google Maps availability and the response rendered by the browser are outside the backend's control. There is no separate validation of a remote Maps response. |
| INT-05: Timeout handling | The system shall handle a service timeout without returning a success-shaped response. | Partially satisfied. A rejected Gmail request, including a transport failure, follows the API error path. The current integration does not define an explicit timeout threshold, retry policy, or timeout-specific user message. Google Maps navigation is performed by the browser and has no application-level timeout handling. |
| INT-06: Demonstration and verification | The project shall provide a working integration demonstration and supporting configuration and data-flow evidence without exposing credentials. | Source-level and unit-test evidence is identified in Section 8.6. A live Gmail delivery or Maps demonstration must be captured separately if it has been performed; this chapter does not claim that a live third-party test has occurred. |

PostgreSQL and REST/JSON are core application technologies rather than third-party business services. They are included because they define how the system stores and exchanges data.

**Figure 8.1: Dental Clinic System Integration Architecture**  
*Insert an architecture diagram showing Browser UI → Express REST/JSON API → PostgreSQL, with backend-to-Gmail API email delivery and browser/backend-to-Google Maps navigation.*

## 8.2 REST/JSON APPLICATION API

### Purpose and configuration

The REST API connects the browser interface to the application services. The Express server serves the frontend and static assets, mounts the application routes under `/api`, and exposes the OpenAPI specification and interactive API documentation. The default local application port is `4000`.

The API covers account operations, clinic discovery and management, and dental-clinic resources. List endpoints support pagination and applicable filters; when pagination or filters are requested, the API returns an object containing `items`, `total`, `page`, `pageSize`, and `totalPages`. Unfiltered legacy list requests retain their array response where applicable.

### Data flow

1. A user performs an action in the browser, such as requesting a clinic list or submitting an appointment.
2. The frontend sends an HTTP request to an Express route, typically with a JSON request or response body.
3. The backend validates the request and checks the user's session and role for protected operations.
4. The backend executes parameterized PostgreSQL queries or calls an integration service such as Gmail.
5. Express returns a JSON result or an explicit HTTP error for the frontend to display.

### Authentication, authorization, and error handling

The application uses server-side sessions stored in PostgreSQL. Session cookies are configured as HTTP-only, use `SameSite=Lax`, and are marked secure in production. Protected routes return an authentication error when no active session is present; role-restricted routes return a forbidden response when the user's role is not permitted. Account sign-in, signup, and email-request routes also have production rate limits.

Validation and request failures are returned as errors rather than being represented as successful operations. The API's error handler avoids returning a successful-looking response when an operation fails. The health endpoint checks database connectivity and reports whether the database is connected.

### Verification and limitations

The project includes an OpenAPI document and serves Swagger UI at `/api/docs` when the backend is running. The health endpoint is available at `/api/health`. These are suitable for demonstrating the API and checking local database connectivity; a successful health response does not demonstrate that every API workflow or external service is available.

**Figure 8.2: Interactive API Documentation at `/api/docs`**  
*Insert a screenshot of the running project's Swagger UI with test data and credentials obscured.*

## 8.3 POSTGRESQL DATABASE INTEGRATION

### Purpose and configuration

PostgreSQL is the system's persistent data store. The backend uses the Node.js `pg` library and reads connection settings from environment variables: `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD`. The SQL schema and migration script are maintained in the backend project.

The schema includes relationships for users and roles, patients, dentists, appointments, dental records, prescriptions, transactions, services, clinics, clinic documents, follow-ups, notifications, and authentication tokens. Foreign keys and database constraints are used where defined by the schema to maintain relationships and enforce valid values.

### Data flow and integrity

The API performs database reads and writes through the PostgreSQL connection pool. Request values used in queries are passed as query parameters rather than concatenated into SQL. Multi-step account and clinic operations use database transactions where necessary. For example, account creation and the associated dental or clinic records are written as a coordinated operation, with rollback on failure.

Clinic records include a review status. Public clinic directory results are limited to approved clinics, while administrative workflows manage review decisions. The schema also relates dentists and services to clinics, supporting the application's multi-clinic model.

### Error handling and verification

The migration command applies the maintained SQL schema to the database configured in `.env`. The `/api/health` endpoint performs a database query and distinguishes a connected database from a database error. Database failures are logged by the backend and surfaced as failed API requests rather than fabricated records.

**Figure 8.3: PostgreSQL Schema and Relationship Evidence**  
*Insert a database diagram or a database-client screenshot showing selected tables and foreign-key relationships. Hide hostnames, usernames, and other environment details.*

**Figure 8.4: API Health Check Evidence**  
*Insert the local `/api/health` response with `status: ok` and `database: connected`, if observed during the project demonstration.*

## 8.4 GMAIL API AND OAUTH 2.0 EMAIL INTEGRATION

### Purpose and configuration

The backend uses the Gmail API to send account-related email, including email verification and password-reset links. OAuth 2.0 is used to authorize the sender account. The application requests the `https://www.googleapis.com/auth/gmail.send` scope.

The backend reads `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REDIRECT_URI`, `GMAIL_REFRESH_TOKEN`, and `GMAIL_SENDER_EMAIL` from the local environment. The authorization helper generates the OAuth consent URL and receives the callback at the configured local redirect URI. The resulting refresh token is printed in the backend terminal for the developer to place in the local environment configuration.

OAuth client secrets, refresh tokens, and other credentials must not be committed to source control or included in report screenshots. A Google OAuth application in Testing mode can only be used by accounts listed as test users. A refresh token generated while the consent screen remains in Testing mode may expire after seven days, as noted in the project setup documentation.

### Data flow

1. An account workflow creates a random token and stores its SHA-256 hash and expiry time in PostgreSQL.
2. The backend constructs a verification or password-reset link using `APP_BASE_URL`.
3. The Gmail service builds a MIME message and encodes it in the format expected by the Gmail API.
4. The backend calls Gmail's `users.messages.send` endpoint using the sender's OAuth refresh token.
5. The user follows the emailed link. The backend hashes the submitted token, checks its purpose and expiry, and invalidates it after use.

Email verification tokens expire after 24 hours; password-reset tokens expire after one hour. If an account email cannot be sent, the API reports the failure and the user can request another verification email from the sign-in screen. Password-reset responses are phrased so that they do not disclose whether an email address belongs to an account.

### Error handling and verification

Missing Gmail configuration is reported as an explicit configuration error. Invalid recipient email addresses are rejected before message submission. Failures from the Gmail API are logged by the backend and do not produce a success response for signup email delivery. A verification email that cannot be sent after an account is created is reported to the user, and the resend-verification flow is available.

The automated Gmail tests in `Js/test/gmail.test.js` cover Gmail-compatible message encoding and rejection of an invalid recipient. These unit tests do not establish that a real Gmail account is authorized or that a message reaches a recipient's mailbox. Live delivery must be verified separately using the configured Google Cloud project and sender account.

**Figure 8.5: Gmail OAuth Consent and Successful Local Callback**  
*Insert a screenshot of the successful local authorization result. Do not include the authorization URL, OAuth code, client secret, or refresh token.*

**Figure 8.6: Account Verification Email Evidence**  
*Insert a redacted example of the verification email and the resulting verified-account state, if tested.*

## 8.5 GOOGLE MAPS INTEGRATION

### Purpose and configuration

Google Maps is used to help users locate approved clinics and search for nearby dentists. The patient dashboard displays an embedded map and filters approved clinics by clinic name, city, or region. Clinic details can display an embedded map based on saved latitude and longitude when available, or on the clinic's address when coordinates are not available. The directory also provides a link that opens a Google Maps search in a separate browser tab.

An optional `GOOGLE_MAPS_API_KEY` can be configured on the backend for the Google Maps Embed API. When the key is not configured, the backend redirects to a standard Google Maps embed URL. The application also provides an external Google Maps search link for nearby dentists. This search is performed by Google Maps; it does not call the Places API or send the browser's location to the application backend.

### Data flow and failure behavior

The frontend requests a map using a location query. The backend validates that a query is present, limits its length, and redirects the browser to the appropriate Google Maps embed URL. The dashboard search filters the approved clinic directory locally by clinic name, city, and region, and updates the map query as the user types. The frontend escapes displayed clinic information and opens external map links with `noopener noreferrer`.

An empty map query produces a client error. A missing Maps API key uses the fallback embed URL; this is a fallback route, not a guarantee that every Google Maps configuration or network condition will succeed. API key restrictions, billing, and availability are managed in Google Cloud and should be configured for the deployment environment.

### Verification and limitations

The map feature requires a browser with access to Google Maps. The location display depends on the accuracy of clinic address or coordinate data. Dashboard search results are limited to clinics approved in this system; the nearby-dentist link opens Google Maps for external listings, which are not verified by this application.

**Figure 8.7: Patient Dashboard Clinic Search and Google Map**  
*Insert a screenshot of the patient dashboard showing the clinic/location search and embedded map.*

## 8.6 INTEGRATION VERIFICATION SUMMARY

| Integration | Project evidence | What the evidence does not establish |
|---|---|---|
| REST/JSON API | OpenAPI specification, Swagger UI, and `/api/health` endpoint | Production availability, load capacity, or successful execution of every workflow |
| PostgreSQL | Maintained schema and migration script; health endpoint checks connectivity | Production backup, recovery, or performance characteristics |
| Gmail API | OAuth authorization helper, Gmail service, and message-format unit tests | Real mailbox delivery unless a live end-to-end email is separately verified |
| Google Maps | Backend embed redirect and frontend map/search links | Accuracy of third-party search results or availability under every API-key and billing configuration |

The integration features described in this chapter are implemented in the project source. Demonstration screenshots should be captured from the running local system and must not expose patient data, passwords, OAuth authorization codes, API keys, client secrets, or refresh tokens. Any results reported for a live third-party service should be recorded only after the corresponding end-to-end test has actually been performed. The current implementation propagates service failures but does not configure explicit timeout limits or distinguish timeout errors from other integration failures. These remain limitations against INT-05 and should not be presented as verified capabilities.

## 8.7 IMPLEMENTATION REFERENCES

- `Js/server.js` — Express server, sessions, API mounting, static frontend, and health endpoint.
- `Js/openapi.json` — OpenAPI API description.
- `Js/database.js` — PostgreSQL connection pool and environment configuration.
- `Js/schema.sql` and `Js/migrate.js` — database schema and migration command.
- `Js/routes/index.js` — account workflows, map redirect, clinic directory, and application API routes.
- `Js/gmail.js` and `Js/authorize-gmail.js` — Gmail message delivery and OAuth authorization helper.
- `Js/test/gmail.test.js` — Gmail message-format unit tests.
- `Js/clinic.js` — clinic directory map and nearby-search interface.
- `README.md` — local setup and integration configuration guidance.
