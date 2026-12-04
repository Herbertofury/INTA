# Customer request service

This module stores the customer website's service requests in a private [Cloudflare D1](https://developers.cloudflare.com/d1/) database and authorizes every record against the Site's authenticated visitor ID. A saved request is **received**, not a confirmed appointment, dispatched technician, delivered email or accepted booking.

The hosted runtime adapter is JavaScript because the supported Sites deployment interface is a Worker module. This directory is not a claim that the customer account service or existing browser games use a Rust core. The reusable mascot state/runtime work has its own implementation and proof.

## Hosting boundary

Import `handleCustomerApi` from `api.mjs` in the owning Worker and call it before static asset handling. It returns `null` for non-API routes. Pass the actual `env.DB` binding. Apply the schema-only migration in `migrations/0001_service_requests.sql` through the hosting workflow before publishing. Request handlers never create or alter tables.

Authentication is supplied by the Sites dispatch service. That trusted boundary owns and replaces `oai-authenticated-user-id` and related headers; the handler does not verify an arbitrary public client header. **Do not expose this module directly on a separate public Worker URL or behind a proxy that passes client-supplied identity headers.** A self-hosted deployment needs its own verified identity boundary first.

Private Sites require platform sign-in. The API still rejects missing visitor identity, including platform service-access calls that have no visitor. Email and decoded full name are display/contact defaults; the stable, Site-scoped ID is the record owner. The handler does not treat sign-in as membership in a technician workspace and does not offer a technician-wide inbox.

The platform owns `/signin-with-chatgpt`, `/signout-with-chatgpt` and `/callback`. Sign-in/out links returned by the API use same-origin `return_to` paths and need normal top-level navigation (`target="_top"`). Do not fetch those routes or recreate an OAuth/session stack in this Worker.

## Frontend contract

Every API response has `Cache-Control: private, no-store` and JSON content type. No cross-origin access is enabled. UI code must display returned text with `textContent` or equivalent escaping, never as HTML.

| Route | Behavior |
| --- | --- |
| `GET /api/config` | Current database schema readiness, authentication state, supported service/time choices and honest feature availability. |
| `GET /api/session` | Current authenticated visitor, sign-in/out links and a CSRF token. Also sets a secure, HTTP-only, host-only, same-site cookie. |
| `GET /api/requests` | The signed-in visitor's active requests, newest first; at most 50. |
| `POST /api/requests` | Validate, persist and return a new service-request receipt. Requires identity, same-origin `Origin`, JSON content type, `X-INTA-CSRF` and a UUID `Idempotency-Key`. |
| `DELETE /api/requests/:id` | Delete only the visitor's own request and clear its submitted contact/details. Requires the same mutation protections. |

Call `/api/session` first and keep its CSRF token in page memory. Do not save identity or CSRF tokens in local storage. Use `credentials: 'same-origin'` for same-origin API requests. Generate one `crypto.randomUUID()` idempotency key for each new form intent and retain it through transport errors/retries. Generate a new key only when deliberately starting a new request. A retry with changed data returns `409`; a delayed retry of a deleted request returns `410`.

Example request body:

```json
{
  "name": "Test Customer",
  "email": "customer@example.com",
  "phone": "",
  "service": "printer",
  "mode": "remote",
  "customerType": "household",
  "preferredDate": "",
  "preferredTime": "anytime",
  "timezone": "America/Denver",
  "contactMethod": "email",
  "message": "My test printer is not printing.",
  "consent": true
}
```

`service`: `windows`, `malware`, `wifi`, `printer`, `email`, `data-recovery`, `hardware`, `business`, `other`.

`mode`: `remote` or `onsite`; `customerType`: `household` or `business`; `preferredTime`: `morning`, `afternoon`, `evening`, `anytime`; `contactMethod`: `email` or `phone`. A preferred date can be empty, today or a valid date within the next year. “Today” uses the America/Denver calendar. These are requested preferences, never an inventory of available appointment slots.

A successful new request returns HTTP `201`:

```json
{
  "request": {
    "id": "<opaque UUID>",
    "reference": "INTA-<reference>",
    "status": "received",
    "createdAt": "<UTC timestamp>",
    "updatedAt": "<UTC timestamp>",
    "name": "<submitted details, including the other validated fields>"
  },
  "replayed": false,
  "message": "Your request is saved. This is not a confirmed appointment. Call or email INTA if you need a prompt response.",
  "notificationsSent": false
}
```

A repeat of the same request returns `200`, the same ID and `replayed: true`. All insert/readback operations are in one D1 transaction, backed by owner/key uniqueness. Per-owner limits are five new requests per minute and 50 active requests. Responses never expose another owner's existence. Validation uses `422` with field-specific errors; missing sign-in is `401`; origin/CSRF failures are `403`; unavailable storage is `503` without raw database or customer details.

## Data lifecycle and delivery state

Form details are server records, not browser-local account placeholders or public repository content. Deleting a request clears its payload and request hash. The database keeps only an opaque ID/reference, Site-scoped owner, idempotency key, timestamps and deleted state so delayed network retries cannot recreate deleted personal details. These tombstones also preserve per-minute abuse accounting.

This release sends no email, SMS, calendar invitation or other notification. No external message action is implied by pressing Submit. Customers can review their server receipt in My requests; telephone/email remain direct contact channels. Connecting a real technician notification workflow is separate work and needs a configured destination and delivery evidence.

## Identity provider coverage

The working hosted identity is **Sign in with ChatGPT**. Direct Google, Microsoft and GitHub account integration is unavailable and reported as such by `/api/config`; buttons must not pretend an external-provider homepage is an OAuth flow.

The current INTA source contains no verified direct provider registration for this site. Google's [OpenID Connect instructions](https://developers.google.com/identity/openid-connect/openid-connect) require the appropriate app credentials and registered redirect URI; Microsoft's [application registration guide](https://learn.microsoft.com/en-us/graph/auth-register-app-v2) and [authorization-code guidance](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) likewise require the application/audience/redirect configuration. Confirm that the hosting platform supports the intended identity integration before implementing it. Provider registration and integration are not satisfied by this API's presence.

## Local verification

Run the Node built-in tests from the repository root:

```sh
node --test customer/server/api.test.mjs
```

[Node.js](https://nodejs.org/api/test.html) runs the tests; [SQLite](https://www.sqlite.org/) supplies the real local SQL engine through the Node-only `sqlite-d1.mjs` adapter. This adapter belongs in development/tests and must not enter the Worker bundle. It accepts `{filename, schema}`; the default filename is `:memory:`. A persistent local preview should apply migrations once rather than passing the same CREATE statements on each launch.

The tests cover actual SQL ownership predicates and transaction behavior, concurrent idempotent retries, deletion/data erasure, CSRF and cross-origin denial, anonymous denial, input/stream size limits, Mountain-time date boundaries, request quotas, migration readiness and safe database failure responses. A passing fixture suite does not prove hosted identity dispatch, hosted D1 provisioning or real provider sign-in; verify those separately on the deployed Site.

### Public activity bubbles

The anonymous site-wide feed is separate from the per-tab private Activity list.
Account setup and a newly saved request or feedback form each record only a
generic kind. Guide outcomes are voluntary signed-in reports; the API accepts
only a fixed outcome and a broad topic. The feed returns only those two enums,
after a 15–30 minute delay. It collapses repeated types/topics, exposes no
timestamp or identifiers, and reads no private account or request table. It
shows recent buckets only, and writes prune older rows; no backfill creates
phantom activity. Saving a request is not delivery to a technician or a booking.

Visitors fetch a snapshot on arrival and on return, without background polling;
the animation is optional and suppressed in focused dialogs, hidden tabs and
reduced-motion mode. Personalize also offers a text-only recent list. If the
static GitHub Pages companion is used without the Worker, the shared feed is
unavailable; private local guide and email handoff still work.

## Flagship account configuration and recovery

The existing Sites visitor ID remains the owner of existing requests. The Worker accepts a second identity boundary on the configured first-party HTTPS origin. It uses oauth4webapi 3.8.9 (MIT, vendored from the npm registry) and an Auth0-compatible OIDC tenant with named connections. The broker maps a verified issuer and subject to a stable INTA owner. Linking begins inside an authenticated My space and requires proof at the new provider. Email addresses do not participate in the mapping.

Apply the additive migration 0004 through the existing Drizzle deployment workflow. Keep the DB binding on the existing database. Use independent tenant clients, keys, databases and private buckets for staging and production. Configure these per-Site server variables:

- INTA_ACCOUNT_ORIGIN is the exact canonical HTTPS Site origin without a trailing slash.
- INTA_OIDC_ISSUER is the exact issuer from the tenant discovery document, including any trailing slash.
- INTA_OIDC_CLIENT_ID names the Regular Web Application. Store INTA_OIDC_CLIENT_SECRET in the hosting secret store.
- INTA_OIDC_CONNECTIONS is a JSON object mapping enabled Google, Facebook, X, Discord, Microsoft, Apple, GitHub and verified passwordless email connections by their lowercase registry IDs to exact configured tenant connection names. Enable a connection only after staging validation. Use identity-only upstream scopes and disable automatic account linking based on email.
- Private files require the private SAVES bucket binding and an explicit positive INTA_PRIVATE_BYTES_PER_OWNER byte budget. Capacity is charged on distinct immutable chunks per owner, including interrupted uploads. Retain the D1 index and bucket together. The production hosting manifest currently has no bucket configured.
- Keep RS256 ID tokens, client_secret_post, PKCE S256, authorization code flow and exact callback URI on the broker application. Upstream consoles redirect to the broker's own callback shown in its connection setup. The broker redirects to the Site at /api/auth/callback. The production callback is https://inta-computer-services.workspace-902914.chatgpt.site/api/auth/callback. Pages opens My space on the canonical host through top-level navigation. The platform's separate /callback path remains under Sites dispatch control.
- Rotate the broker secret through the hosting secret store and the tenant administration console. Pending ten-minute login transactions need a fresh sign-in after rotation. Revoking an INTA broker session deletes its hashed token from D1. Emergency response may revoke all broker sessions through the operator-managed database; platform session lifecycle stays with Sites.

From the staging host, check /api/config and /api/session before signing in. Verify a real connection with two authorized identities, link conflict, cancellation, sign-out, guest support, CSRF refusal and anonymous access. Save on one device and restore on another. Stage concurrent version updates, replay the same operation ID after a dropped response and recover an earlier revision. Test a genuine exported guest checkpoint against its pinned runtime after downloading it. Read each downloaded chunk back and verify its SHA-256. Page-level browser storage belongs to each origin separately. A successful response from a metadata endpoint alone does not verify a provider connection.

Save data uses owner-scoped, immutable numbered revisions. PUT requires the active owner, parent revision and idempotency key. A null payload creates a tombstone. The current client supports manual version checks, saves, restores and recovery of the previous device copy. It reads only the selected feature. Real host files and wallpaper imports are outside the automatic read path. Only explicitly selected compatible game files enter the private chunk store.
