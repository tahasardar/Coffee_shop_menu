# Café Digital Menu

A single-business digital menu built with Next.js. Customers open `/` to browse
the published menu; an owner or barista uses the private `/admin` workspace to
edit a draft and deliberately publish it. There is no ordering, cart, checkout,
payment, reservation, delivery, customer account, marketplace, or database.

The included demo business is **Daily Dose Cafe**. Replace its profile, menu, images,
languages, currency, and theme from the admin workspace.

## What is included

- Responsive public menu with a hero, live opening status, category navigation,
  search, featured items, sold-out states, item details, contact information,
  English/Arabic/Kurdish localization, and RTL layout.
- Protected admin pages for the business profile, categories, items,
  availability, appearance, draft preview, publishing, and Drive settings.
- Keyboard-accessible category/item reordering alongside drag and drop.
- Integer minor-unit price storage, including correct zero-decimal IQD display.
- Auth.js Google sign-in with a server-side email allowlist and the narrow
  `drive.file` scope.
- Owner-controlled Google Drive storage, draft/public separation, stable file
  IDs, image processing, validation, and safe publish-time sanitization.
- Vitest unit coverage and Playwright browser acceptance tests, including axe.

## Architecture and data boundary

The public and private paths do not share credentials or data sources.

| Surface | Access | Data path |
| --- | --- | --- |
| `/` | Public | Server lists the dedicated public Drive folder and validates its stable JSON; development/test can use the bundled mock menu |
| `/api/public/menu` | Public | Returns the validated `published-menu.json` with ETag/CDN cache headers |
| `/api/public/assets/:fileId` | Public | Proxies only image IDs referenced by the current published menu |
| `/login`, `/api/auth/*` | Public entry point | Google OAuth and the encrypted Auth.js session |
| `/admin/*` | Allowlisted Google users | Loads the private Drive draft and provides the editor |
| `/api/drive/*` | Authenticated admin only | Setup, status, draft save, publish, and private image operations |

Drive mode keeps the editing workspace private and grants public access only to
its dedicated publication child folder:

```text
Cafe Digital Menu/                  private
├── settings.json                   private
├── draft-menu.json                 private
├── images/                         private source images
│   ├── logo/
│   ├── cover/
│   ├── categories/
│   └── items/
└── Daily Dose Public Menu/         anyone-with-link reader
    ├── published-menu.json         canonical, stable file ID
    ├── manifest.json               advisory integrity/resource metadata
    └── assets/                     derived public image copies only
```

`settings.json` stores the managed file/folder graph. `draft-menu.json` may
contain hidden entities and internal notes. Publishing validates the draft,
projects it through an explicit public-field allowlist, removes hidden
categories/items and private preview URLs, increments the revision, copies only
referenced images into the public `assets` folder, rewrites every image ID to
its derived public-copy ID, and updates the existing `published-menu.json` in
place. Private originals never become public. Retired public copies are cleaned
up after the canonical JSON commit.

`manifest.json` records the revision, timestamp, exact menu SHA-256, and a
deterministically ordered list of the canonical JSON plus public assets,
including their public file IDs, optional Drive resource keys, MIME types,
sizes, and hashes. It is advisory: a missing or temporarily stale manifest
never blocks a schema-valid canonical JSON after publishing.

The customer path never uses an administrator OAuth token. It reads the
public folder through fixed Google Drive API endpoints with a server-only,
Drive-API-restricted API key; it never scrapes Drive HTML. Folder links are
parsed only for their validated folder ID and optional resource key. Image IDs
are checked against the current published menu before Drive is contacted, so
the public asset endpoint cannot act as a general Drive proxy.

Access and refresh tokens remain in an encrypted, HTTP-only, `SameSite=Lax`
session cookie. They are never returned in the session object and are never
written to `localStorage`. Drive-mode drafts are loaded from and autosaved to
Drive; local mock drafts may use browser storage.

## Requirements

- Node.js **20.9 or newer** (an active Node 20/22 LTS release is recommended)
- npm, using the committed `package-lock.json`
- A Google account for Drive mode
- A Google Cloud project with the Google Drive API enabled
- A Vercel project for production deployment

Install and start the local demo:

```bash
cp .env.example .env.local
npm ci
npm run dev
```

Open:

- [http://localhost:3000](http://localhost:3000) for the public menu
- [http://localhost:3000/admin](http://localhost:3000/admin) for Menu Studio

The example environment selects local mock storage, so the UI can be explored
without Google credentials. Do not place a downloaded Google credentials JSON
file in this repository. Copy only the required values into `.env.local`, which
is ignored by Git. If a client secret has ever been committed, rotate it in
Google Cloud and remove it from repository history.

## Environment variables

Copy `.env.example` to `.env.local`. Never commit `.env.local`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `AUTH_SECRET` | Drive mode/production | Encrypts and signs the Auth.js session. Generate with `openssl rand -base64 32`. |
| `GOOGLE_CLIENT_ID` | Drive mode/production | OAuth 2.0 Web application client ID. |
| `GOOGLE_CLIENT_SECRET` | Drive mode/production | OAuth client secret; server-only. |
| `DATA_DRIVE_LINK` | After first setup | Raw ID or exact `https://drive.google.com/drive/folders/...` share URL for the dedicated public menu folder. Preserve its `resourcekey` query parameter when present. |
| `GOOGLE_DRIVE_PUBLIC_API_KEY` | Live public menu | Server-only standard API key, restricted to Google Drive API, required for the public folder listing/menu and public asset reads. |
| `ADMIN_GOOGLE_EMAILS` | Drive mode/production | Comma-separated, case-insensitive exact email allowlist, for example `owner@example.com,manager@example.com`. |
| `NEXT_PUBLIC_APP_URL` | Yes | Canonical origin only, such as `http://localhost:3000` or `https://menu.example.com`; no trailing path. |
| `AUTH_URL` | Yes | Auth.js canonical origin. Keep it equal to `NEXT_PUBLIC_APP_URL` so OAuth uses a stable callback host. |
| `MENU_STORAGE_MODE` | Local development only | `mock` enables the local-only auth/storage sandbox. Any other value selects Drive. Production always enforces OAuth even if set to `mock`. |
| `PUBLIC_ASSET_RATE_LIMIT` | No | Per-instance public image requests per minute; defaults to `120` and is clamped to at least `20`. |

A local Drive configuration initially leaves the public folder link blank:

```dotenv
AUTH_SECRET=replace-with-openssl-output
GOOGLE_CLIENT_ID=replace-with-web-client-id
GOOGLE_CLIENT_SECRET=replace-with-web-client-secret
GOOGLE_DRIVE_PUBLIC_API_KEY=replace-with-restricted-api-key
DATA_DRIVE_LINK=
ADMIN_GOOGLE_EMAILS=owner@example.com
NEXT_PUBLIC_APP_URL=http://localhost:3000
AUTH_URL=http://localhost:3000
MENU_STORAGE_MODE=drive
PUBLIC_ASSET_RATE_LIMIT=120
```

Restart the dev server after changing `.env.local`.

Older deployments may temporarily retain
`GOOGLE_DRIVE_PUBLISHED_MENU_ZIP_FILE_ID` or
`GOOGLE_DRIVE_PUBLISHED_MENU_FILE_ID` as read-only migration fallbacks. They
are not part of a new setup and should be removed after `DATA_DRIVE_LINK` is
working.

## Local mock mode and real Drive mode

### Mock mode

Set:

```dotenv
MENU_STORAGE_MODE=mock
NEXT_PUBLIC_APP_URL=http://localhost:3000
AUTH_URL=http://localhost:3000
```

Mock mode is honored only when `NODE_ENV` is not `production`. It permits local
access to `/admin` without inventing a Google identity and backs Drive API
routes with an in-memory mock adapter. Before a mock workspace is created, the
editable draft is retained in browser storage. Mock Drive state resets when the
Next.js server restarts, and the customer root continues to use the checked-in
sample menu when no public source is configured. Use `/admin/preview` to inspect
the current draft design.

Mock mode is for UI development, demonstrations, and automated tests. It is not
a durable database and is deliberately impossible to use as a production auth
bypass.

### Drive mode

Set `MENU_STORAGE_MODE=drive` (or omit it), supply the Auth/Google variables,
and complete the first setup below. In Drive mode:

- `/admin` requires Google sign-in.
- The signed-in email must also appear in `ADMIN_GOOGLE_EMAILS`.
- The private Drive draft is authoritative after the workspace is connected.
- Publishing updates the stable JSON and public image copies in the dedicated
  public child folder rather than exposing the private workspace.
- Development/test still use the bundled public menu if no public source is
  configured. Production public API requests fail closed with `503` when the
  configured public folder and any migration fallback cannot be read.

To explicitly test the production-style anonymous admin boundary while your
local file says `mock`, run:

```bash
MENU_STORAGE_MODE=drive npm run test:e2e -- --project=chromium tests/e2e/admin-auth.spec.ts
```

## Google Cloud and OAuth setup

Google changes Console navigation occasionally; the linked official guides are
the source of truth.

### 1. Create a project and enable Drive

1. Create or select a dedicated Google Cloud project.
2. Open **APIs & Services → Library**.
3. Find **Google Drive API** and choose **Enable**. Google also documents the
   CLI equivalent as `gcloud services enable drive.googleapis.com` in its
   [Workspace API enablement guide](https://developers.google.com/workspace/guides/enable-apis).
4. Keep development and production in separate Cloud projects if their users,
   consent status, or credentials need different lifecycles.

### 2. Configure the OAuth consent screen

In **Google Auth Platform** (or **APIs & Services → OAuth consent screen**):

1. Configure the app name, support email, developer contact, home page, and
   authorized domain.
2. Choose **Internal** only when every administrator belongs to the same Google
   Workspace organization. Otherwise choose **External**.
3. Add these exact scopes:

   ```text
   openid
   email
   profile
   https://www.googleapis.com/auth/drive.file
   ```

   `drive.file` is Google's recommended non-sensitive, per-file Drive scope; it
   does not grant this app general access to the owner's Drive. See
   [Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

4. While the app is in **Testing**, add every intended administrator as a test
   user. The Google consent test-user list and this app's
   `ADMIN_GOOGLE_EMAILS` are separate gates; an address must satisfy both.
5. Review the [Google OAuth production-readiness and policy requirements](https://developers.google.com/identity/protocols/oauth2/policies)
   before making an External app broadly available.

The app requests offline access, incremental granted scopes, and explicit
consent so Auth.js can receive a refresh token and refresh short-lived access
tokens on the server.

### 3. Create an OAuth Web application client

Under **Google Auth Platform → Clients** (or **APIs & Services →
Credentials**), create an **OAuth client ID** with application type **Web
application**.

Add each origin you will actually use:

```text
http://localhost:3000
http://127.0.0.1:3000
https://your-project.vercel.app
https://menu.example.com
```

Add the matching callback URI for every origin:

```text
http://localhost:3000/api/auth/callback/google
http://127.0.0.1:3000/api/auth/callback/google
https://your-project.vercel.app/api/auth/callback/google
https://menu.example.com/api/auth/callback/google
```

Google requires the callback scheme, host, port, path, case, and trailing slash
to match exactly; see its
[OAuth web-server guide](https://developers.google.com/identity/protocols/oauth2/web-server).
Do not add a wildcard callback. Use a stable production or staging domain for
OAuth rather than every ephemeral Vercel preview URL.

Copy the client ID and secret to `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET`. Do not commit Google's downloaded client JSON.

If you already have a downloaded Web client file named `service.json`, this
repository includes a safe local importer. The file is Git/Vercel-ignored, the
importer never prints the secret, and both source and output are restricted to
owner-only permissions:

```bash
npm run env:import-google -- service.json owner@gmail.com
```

This writes the OAuth values, a generated `AUTH_SECRET`, the administrator
email, local app URL, and Drive mode to `.env.local`. It does not configure the
OAuth client in Google Cloud; the authorized origin and callback URI above must
still be added in the Console.

### 4. Create and restrict the public-read API key

Create a separate **standard API key** in **APIs & Services → Credentials**:

1. Under **API restrictions**, choose **Restrict key** and allow only
   **Google Drive API**.
2. Requests in this app originate from the Next.js/Vercel server, not the
   visitor's browser. Therefore an HTTP-referrer/Website restriction is the
   wrong application restriction and will normally block valid requests.
3. If the deployment has guaranteed static outbound IPs, add those under the
   key's server/IP restrictions. Standard Vercel functions do not necessarily
   have fixed egress, so otherwise keep application restrictions unset, retain
   the Drive API restriction, set conservative Drive quotas/alerts, monitor
   usage, and rotate the key if exposed.
4. Store it only as `GOOGLE_DRIVE_PUBLIC_API_KEY`; never give it a
   `NEXT_PUBLIC_` prefix.

Google notes that a standard key identifies the project for API/quota purposes
but does not authenticate a principal. See
[Manage API keys](https://cloud.google.com/docs/authentication/api-keys).
The public folder's anyone-reader permission permits the reads; the API key is
still required to issue the fixed-host `files.list` request. The server queries
only direct children of the configured folder ID and requests a strict metadata
field set. It never opens or scrapes the Drive sharing page.

## First Drive setup and `DATA_DRIVE_LINK`

Use the same Google account and OAuth client for initial setup and later
reconnections.

1. Set local/hosted OAuth variables, `ADMIN_GOOGLE_EMAILS`,
   `NEXT_PUBLIC_APP_URL`, `GOOGLE_DRIVE_PUBLIC_API_KEY`, and
   `MENU_STORAGE_MODE=drive`. `DATA_DRIVE_LINK` may remain blank for the first
   run.
2. Start or deploy the site and open `/admin`.
3. Continue with Google using an allowlisted/test-user account and approve the
   displayed `drive.file` access.
4. Open **Settings**. When the connection says it is ready, choose
   **Create Drive workspace**.
5. The idempotent setup creates or reconnects the app-owned folder tree, creates
   the private draft/settings/source-image folders and the dedicated **Daily
   Dose Public Menu** child folder, grants reader access only to that public
   child, and saves the current draft.
6. Copy the **Public menu folder** value shown in Settings. Use either its raw
   folder ID or the exact
   `https://drive.google.com/drive/folders/FOLDER_ID` share URL. If Google adds
   `resourcekey=...`, keep it. Do not use the private workspace root, the
   `assets` subfolder, a file link, or a URL from another host.
7. Add it as `DATA_DRIVE_LINK`:

   - Locally: update `.env.local` and restart Next.js.
   - Vercel: **Project → Settings → Environment Variables**, add it to the
     relevant Production/Preview/Development environments, then redeploy once.

8. Open **Publish**, review validation, and publish. Later publishes update the
   same public folder and JSON file IDs, so they do not require an environment
   change or redeploy.

The setup endpoint is safe to retry: it looks for files carrying this
application's Drive metadata and reuses them. It does not adopt an unrelated
folder that merely has the same name.

Google can require a resource key for anyone-with-link files. The reader accepts
only `resourcekey` and `usp` on the exact Drive folder URL, validates the
resource key as an opaque URL-safe value, and sends it through the documented
`X-Goog-Drive-Resource-Keys` API header. See
[Google Drive resource keys](https://developers.google.com/workspace/drive/api/guides/resource-keys).

## Deploy to Vercel

1. Push the project to a private repository and import it into Vercel.
2. Select a Node.js version compatible with `engines.node` (`>=20.9.0`).
3. Add all production environment variables except the not-yet-created
   `DATA_DRIVE_LINK`. Vercel applies changed environment variables only to new
   deployments; see [Vercel environment variables](https://vercel.com/docs/environment-variables).
4. Deploy and note the stable `*.vercel.app` production URL.
5. Add that origin/callback to the Google OAuth Web client, set
   `NEXT_PUBLIC_APP_URL` to the exact HTTPS origin, and redeploy.
6. Sign in, run **Create Drive workspace**, copy the dedicated public folder
   ID/share URL into `DATA_DRIVE_LINK` in Vercel, and redeploy once more.
7. Publish the reviewed menu and verify `/` in an incognito window.

For a custom domain:

1. Add it under **Vercel Project → Settings → Domains** and apply the exact DNS
   records Vercel displays. Do not copy generic DNS values when the dashboard
   supplies project-specific values. See
   [Vercel's custom-domain guide](https://vercel.com/docs/domains/working-with-domains/add-a-domain).
2. Choose one canonical HTTPS host and redirect the alternate `www`/apex host.
3. Change `NEXT_PUBLIC_APP_URL` to that canonical origin.
4. Add its authorized JavaScript origin and exact
   `/api/auth/callback/google` URI to the Google client.
5. Add/verify the registrable domain on the OAuth consent configuration if
   Google requests it, then redeploy.

Do not enable OAuth on arbitrary preview URLs. If preview admin testing is
required, use a stable staging domain, a separate OAuth client/project, and
separate Drive files.

### Production/incognito acceptance checklist

In a fresh incognito/private browser:

- `/` opens with no login, works at phone and desktop sizes, switches to Arabic
  RTL, searches by item/category/tag/dietary text, and opens item details.
- Sold-out items say **Sold out**/**Temporarily unavailable** and expose no
  order, cart, or payment action.
- `/api/public/menu` returns validated JSON with `etag` and public cache headers.
- Published images load; an arbitrary Drive file ID through
  `/api/public/assets/:fileId` does not.
- `/admin` redirects to `/login` when signed out.
- A Google account absent from `ADMIN_GOOGLE_EMAILS` receives Access Denied.
- An allowlisted account can load the existing draft, edit, observe
  Saving/Saved, preview, and publish.
- Draft edits do not appear on `/` before Publish. After Publish, the revision
  increases and the root updates after revalidation.
- Browser storage, page source, client JavaScript, and JSON responses contain no
  access token, refresh token, client secret, API key, admin list, Drive folder
  graph, or internal note.

## Token revocation and reconnect

Google access and the application session are related but separate:

- Signing out ends the app session; it does not revoke Google's grant.
- Removing the app from the Google Account's third-party connections revokes
  the grant but does not delete any Drive file.
- Google or a Workspace administrator can revoke/expire a token at any time.

After revocation, private Drive calls return a reconnect-required/unauthorized
state while the last published public file remains readable. Go to
`/admin/settings`, choose **Reconnect**, sign in with the same allowlisted
Google account, and approve access again. The app requests consent and searches
for the same app-created folder; it does not intentionally create a fresh
workspace or erase files.

If reconnect cannot find old files, confirm that the Google account, Cloud
project/OAuth client, and file ownership have not changed and that the files
still carry their app metadata. Do not paste access or refresh tokens into
environment variables as a workaround.

## OAuth testing, publishing, and verification

- **Internal** Google Workspace apps are limited to that organization and do
  not require the same public verification path.
- An **External / Testing** app supports up to 100 configured test users.
  Because this app requests Drive access and offline refresh, test-user grants
  and refresh tokens normally expire after seven days. Periodic Reconnect is
  expected. See [Manage App Audience](https://support.google.com/cloud/answer/15549945).
- For a long-lived production deployment, move the consent app to **In
  production**. `drive.file` is non-sensitive and has a streamlined path, but
  Google may still require brand/domain review or verification depending on
  audience and configuration.
- If Google requests verification, provide the production home page, privacy
  policy, authorized domains, scope justification, and a video showing sign-in,
  consent, Drive workspace creation, editing, and publishing. Keep the scopes in
  the submission identical to those requested by the app. See
  [Google's verification guidance](https://support.google.com/cloud/answer/13461325).

Never replace `drive.file` with broad `drive` or `drive.readonly` access merely
to work around configuration. Fix the OAuth client, account, consent audience,
or app-created file ownership instead.

## Security model and limitations

- `ADMIN_GOOGLE_EMAILS` is enforced during sign-in, protected-page
  authorization, and private API access. It is not merely a UI check.
- Mutation routes validate same-origin browser requests. Session cookies are
  secure in production, HTTP-only, `SameSite=Lax`, and scoped to `/`.
- Draft and public payloads are bounded and Zod-validated. File IDs, URLs,
  relationships, hours, prices, and image types are validated server-side.
- JPEG, PNG, and WebP uploads are decoded with Sharp, orientation-normalized,
  resized, and emitted as WebP. The browser upload limit is 8 MB; malformed,
  disguised, oversized, SVG, GIF, HEIC, and video uploads are rejected.
- Security headers include CSP, frame denial, MIME sniffing prevention, a
  restrictive permissions policy, and a strict referrer policy.
- The dedicated public folder's menu, manifest, and derived image copies are
  intentionally
  **anyone-with-the-link readable**. Never enter secrets, staff data, private
  notes, or licensed material that cannot be made public in customer-facing
  fields.
- The Drive folder listing is capped at 64 KB and 100 direct children. The
  reader rejects incomplete/paginated or malformed listings and requires
  exactly one direct, non-trashed, `application/json`
  `published-menu.json`. The JSON is capped at 2 MB and checked against Drive
  checksums before strict public-menu schema validation.
- `manifest.json` is bounded and strictly validated when synchronized, including
  menu/asset hashes, paths, IDs, MIME types, sizes, ordering, and resource keys.
  Because JSON is the publishing commit, a missing/stale manifest remains
  advisory and cannot take the live menu down.
- The public route uses 60-second revalidation, Drive version/checksum caches, a
  last-known in-memory menu, and stale cache headers; global updates may not be
  literally instantaneous.
- The bundled public fallback is useful during development. A production
  deployment must configure and verify `DATA_DRIVE_LINK` and the restricted API
  key; do not treat demo content as a disaster-recovery database.
- `PUBLIC_ASSET_RATE_LIMIT` is an in-memory, per-instance safeguard. It is not a
  globally coordinated Vercel rate limiter. Add an external durable limiter if
  abuse or high traffic warrants one.
- Google Drive availability, permissions, storage quota, and API quota remain
  external dependencies. The last successfully published file is not replaced
  when validation or publishing fails.
- Simultaneous multi-user editing is not a collaborative document experience;
  coordinate edits to avoid last-save-wins surprises.
- The product is one café per deployment and intentionally has no orders,
  analytics database, customer identity, inventory deduction, payment, or
  offline service worker.

## Troubleshooting

### `redirect_uri_mismatch`

Use the exact origin currently in the browser and register
`ORIGIN/api/auth/callback/google`. `localhost` and `127.0.0.1` are different
hosts; HTTP/HTTPS and ports also matter. Update `NEXT_PUBLIC_APP_URL`, restart or
redeploy, and retry.

### “This account is not authorized”

Normalize the address and add it to the comma-separated
`ADMIN_GOOGLE_EMAILS`. For External/Testing OAuth, also add it as a Google test
user. Restart locally or redeploy after changing environment variables.

### “Sign-in is not configured yet”

Set nonempty `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`.
Confirm that credentials came from an OAuth **Web application**, not an API key,
desktop client, service account, or mobile client.

### Google shows an unverified-app warning or sign-in is blocked

Confirm the consent audience, publishing status, test-user list, authorized
domain, and exact scopes. A Workspace administrator may also need to trust the
Cloud app. Submit brand/verification information before public use.

### Drive is connected but no workspace/file ID exists

Open `/admin/settings` and choose **Create Drive workspace**. If it fails,
confirm Drive API enablement, the `drive.file` consent grant, same allowlisted
account, available Drive quota, and an unexpired session.

### Public menu returns `503` or shows fallback content

Check `DATA_DRIVE_LINK` and `GOOGLE_DRIVE_PUBLIC_API_KEY` in the environment
serving that deployment. The link must be the dedicated public folder's raw ID
or exact `drive.google.com/drive/folders/...` URL—not the private root, assets
subfolder, or JSON file. Keep a supplied `resourcekey`; remove unsupported query
parameters. Confirm the public folder retains anyone-reader permission and
contains exactly one direct `published-menu.json` with JSON MIME type. The API
key must allow Drive API requests. Environment changes require a new Vercel
deployment.

### Public images show placeholders

Publish again to rebuild public copies/resource metadata, confirm the
item/category references the rewritten public-copy file ID, and check Drive
quota. A private source, unreferenced, retired, unsupported, oversized, or
arbitrary Drive file is intentionally replaced with a placeholder/not-found
response.

### Draft autosave says failed

Do not refresh until possible edits have been copied. Check
`/admin/settings`, reconnect Drive, and use Retry Save. A revoked grant,
deleted/modified app file, quota/rate limit, or transient network failure can
cause the error. The live published menu remains unchanged.

### Publish reports validation errors

Follow the field paths shown in Publish. Typical causes are a missing
default-language business/item name, an item pointing to a deleted category,
overlapping hours, a compare-at price not greater than the current price, an
unsafe URL, or malformed currency/image data.

### Google access was revoked

Use **Reconnect** with the same account. Existing files are not deleted by
revocation. External/Testing grants that request Drive access commonly need
reconnection after seven days.

## Scripts and tests

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint with zero warnings allowed |
| `npm run typecheck` | Strict TypeScript check without emitting |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e:install` | Install Playwright Chromium |
| `npm run test:e2e` | Run Playwright in Desktop Chrome and Pixel 7 projects |
| `npm run verify` | Lint, typecheck, unit tests, and production build |

Install the browser once and run the deterministic browser suite:

```bash
npm run test:e2e:install
MENU_STORAGE_MODE=drive npm run test:e2e
```

`tests/e2e/public-menu.spec.ts` uses the bundled mock menu and covers the public
JSON endpoint, desktop/mobile rendering, search/empty recovery, sold-out
presentation, the item dialog, keyboard dismissal, Arabic RTL, horizontal
overflow, and axe accessibility checks. `tests/e2e/admin-auth.spec.ts` confirms
that a signed-out visitor cannot enter `/admin`.

### Optional live OAuth/Drive acceptance test

CI cannot safely manufacture Google consent, refresh tokens, or an authorized
session. The authenticated suite is therefore skipped unless
`E2E_DRIVE_AUTH_STORAGE_STATE` points to a genuine Playwright storage state
created by a human through the normal Google OAuth flow. There is no test-only
cookie, fake admin header, or production auth bypass.

For a disposable local test account, save the state outside the repository:

```bash
# Terminal 1: ensure the login is using the real Drive/OAuth path
MENU_STORAGE_MODE=drive npm run dev
```

```bash
# Terminal 2: complete Google sign-in in the opened browser
npx playwright codegen \
  --save-storage=/tmp/cafe-menu-google-auth.json \
  http://localhost:3000/login
```

Complete Google sign-in in the opened browser and close it so Playwright writes
the state. Stop the development server so Playwright can start its configured
server in Drive mode, then run only the non-mutating live check:

```bash
E2E_DRIVE_AUTH_STORAGE_STATE=/tmp/cafe-menu-google-auth.json \
  MENU_STORAGE_MODE=drive \
  npm run test:e2e -- --project=chromium tests/e2e/admin-auth.spec.ts
```

The opt-in test opens admin settings and calls `GET /api/drive/status`; it does
not create a workspace, upload, save, publish, change permissions, or delete
anything. Treat the storage-state file as a secret: never commit, upload, or
reuse it in untrusted CI, and delete it immediately after the run. Setup,
upload, autosave, and publish should be manually accepted with a dedicated
Google account because they intentionally mutate that account's Drive.
