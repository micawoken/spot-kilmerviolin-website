# SECURITY CONTROLS

This document records how the application defends itself and where the limits are. It describes the code on `main`. Report vulnerabilities as set out in `SECURITY.md`. Release and rollback steps are in `SDLC.md`.

Reviewed: 2026-12-22. Review it whenever a control below changes, and at each security review (`SDLC.md` section 11).

The code is the source of truth. Where a value below is a constant, the file that sets it is named.

## 1. Sign-in paths

Every request to `/api`, `/admin` and `/_emdash` must carry a credential. `src/middleware/identity.ts` checks it. Public pages are prerendered static files and need none.

| Path | Used by | How it is checked | Strength |
|---|---|---|---|
| Cloudflare Access login | People | Access issues a signed JWT (RS256 only). The app verifies signature, audience and expiry (`src/lib/api/authenticate.ts`). The sign-in email must match an active contributor record | Access enforces multi-factor sign-in on the Kilmer app. Sign-in methods are Google and emailed one-time code. Cookie requests also pass an origin check against cross-site writes |
| Access service token plus `X-Api-Token` | Scripts acting as one contributor | A verified service token, then a stored SHA-256 hash of the API token, not revoked or expired. The caller gets that contributor's permissions | Two secrets. API tokens expire within 1 year |
| Access service token plus `X-Build-Token` | The site build | Same service token check, then the build token hash. Limited by an allow list of routes (`buildTokenRouteAllowed`); anything else is refused | Read-only routes. Build tokens may be set to never expire; an owner decision |
| Access service token or EmDash token | EmDash CMS delegation | Limited by method and path (`src/lib/api/emdash_service_access.ts`) | Bounded routes only |
| Local development | Developer | Authentication is off, only for a development build on localhost | Never enabled on deployed hosts |

Rules that hold for every path:

- A credential with no matching, active contributor is refused (403), except a permissionless account that may self-enrol. Self-enrolment is off (`API_USER_SELFENROLL`).
- Staging serves public pages only. `/api`, `/admin` and `/_emdash` return 404 there.
- The application stores no passwords.
- EmDash routes the site does not use (OAuth, device and WordPress-plugin routes) are refused in middleware (`src/middleware/emdash_blocked_routes.ts`).

### Password and credential attacks

There are no passwords to guess. Credential stuffing and brute force are the sign-in providers' job (Google, Cloudflare Access). Controls on this side:

- Per-IP limit of 20 requests per 10 seconds on all routes (`RL_FREQ`), applied before authentication.
- Per-user limit of 50 requests per minute on `/api` (`RL_API_ADMIN_USER`).
- Every refusal is written to the security log (section 8).
- The app never locks an account after failed attempts, so an attacker cannot lock someone out. Rate limits expire within a minute. The per-user limit counts only requests that carry that user's valid credential.

## 2. Sessions

The app keeps no session store. Sessions belong to Cloudflare Access.

- **Lifetime:** 24 hours, fixed. Access offers no idle timeout. A shorter lifetime would reduce risk at the cost of more sign-ins.
- **Against NIST SP 800-63B-4 (AAL2):** 24 hours matches the recommended overall limit. The missing idle timeout departs from the recommended 1 hour. It is accepted because Access has no such setting, and because the app re-checks the account on every request, so deactivation takes effect without waiting for the session to end.
- **Re-authentication:** when the Access session ends, the next request is redirected to sign in again. Google's own session is separate and may sign the user straight back in.
- **Concurrent sessions:** not limited and not listed in the app. Only the Cloudflare dashboard shows Access sessions.
- **Deactivation:** the app checks the contributor record on every request, with a cache of at most 45 seconds (`IDENTITY_CACHE_TTL_MS`). A deactivated account loses all permissions, including administrator, at once. A deactivated administrator cannot be reactivated except by another administrator. The last active administrator cannot be deactivated.
- **Logout:** the admin Logout link ends the Access session.
- **EmDash:** the CMS signs people in from the Access session and keeps no session of its own in production. Its own logout button does not end the Access session; use the admin Logout link.
- **Changing a sign-in email:** administrators only. A live session can still make the change without signing in again.

## 3. Permissions

Defaults: deny. A request needs an active contributor, then a permission for the action.

- **Roles** and what they grant are listed in `src/content/docs/iam.md`: reviewer, userenroll, siteeditor, designer, pagewriter, submissions. Administrator is a separate flag.
- **Admin pages:** `ADMIN_PAGE_STRUCTURE` in `src/middleware/identity.ts` maps each page to the access it needs (any, active, or admin). Children inherit from their parent.
- **API routes:** each route checks its own permission in code. `openapi.json` lists the routes.
- **Records:** contributors edit compositions and files they own. The reviewer role may edit others' compositions. Locked records follow the lockout rules in `src/content/docs/works.md`.
- **Fields:** the columns `roles`, `admin`, `identity_email` and `active` are protected. Changing them needs elevated permission (`src/lib/api/tables.ts`). Administrators can read them on every record and contributors on their own; they are removed from the records everyone else sees and from published pages. Of these, build tokens can read only `active`, which decides who gets a public page.
- **Context:** the app makes no decision from time, location or device. The only context used is the hostname (staging or production) and request rate. Cloudflare Access policy may add rules; they are managed in Cloudflare.

## 4. Input and business limits

All input is validated at the edge of each route, and SQL always uses bound parameters.

| Input | Rule | Where |
|---|---|---|
| Single-line text (names, roles, parts) | Up to 200 characters | `src/consts.ts` `MAX_NAME_LENGTH` |
| Long text (biography, notes) | Up to 5000 characters | `MAX_LONG_TEXT_LENGTH` |
| Image alt text | Required, up to 256 characters | `MAX_ALT_TEXT_LENGTH` |
| Tags | Up to 25 per record, 50 characters each | `MAX_TAGS_PER_RECORD`, `MAX_TAG_LENGTH` |
| Years | Whole number, 1 or more. A death year may also be -1 (living) | `src/lib/api/validation.ts` |
| Record ids and phase numbers | Whole number, 1 or more | `src/lib/api/record_spec.ts` |
| Country | ISO 3166-1 two-letter code | `validation.ts` |
| Email | One `@`, no spaces, and a dot in the domain | `validation.ts` |
| Phone | 7 to 15 digits; spaces, dots, dashes, brackets and a leading `+` allowed | `validation.ts` |
| Image reference | An `https` URL or a site file path | `validation.ts` |
| Publication link | `https` URL, ISBN with a valid checksum, or DOI | `validation.ts` |
| Citations | Source name not blank; value is an `https` URL, ISBN or DOI | `validation.ts` |
| Work type and key | One of a fixed list | `src/lib/api/composition.ts` |
| Pitch range and position | Two notes such as `G3-A5`; Roman numeral or number from 1 to 99 | `validation.ts` |
| Ratings | Suzuki 1 to 10, NYSSMA 1 to 6, or empty | `composition.ts` |
| Contact form | Name required. Message 1 to 2000 characters. Email (up to 254) or phone (up to 32), at least one. Whole request up to 8192 bytes. Turnstile check and a hidden-field trap | `src/pages/submit/contact.ts` |
| API request body | Up to 8 MiB, plus 1 MiB for multipart framing | `src/lib/api/body.ts` |
| Bulk operations | Up to 999 items per request; 100 contact ids | `MAX_BULK_ITEMS`, `MAX_CONTACT_BULK_IDS` |
| Search | Query up to 256 characters; up to 50 hits per table; pattern up to 200 characters | `search.ts`, `facets.ts` |
| Theme token values | Up to 512 characters | `src/lib/compositor/tokens.ts` |
| Contact responses held | Up to 500, then new messages are refused | `MAX_CONTACT_RESPONSES` |

Cross-field rules:

- A composer's death year may not come before the birth year, unless it is -1 (living).
- A publication link must match its declared type (`https`, `isbn` or `doi`).
- The low note of a pitch range must be below the high note.
- A contact form needs an email or a phone number.
- These must be unique: composer name with role; composition composer, name and part; contributor name; sign-in email.

Action on breach: the request is refused with 400, or 409 for a duplicate, and logged as `request_rejected`.

### Rate limits

Limits are Cloudflare bindings (`wrangler.jsonc` `ratelimits`). Over the limit, the answer is 429, logged as `rate_limited`.

| Name | Limit | Keyed by | Applies to |
|---|---|---|---|
| `RL_FREQ` | 20 per 10 s | IP | `/_emdash` and the first check on every other protected route |
| `RL_API_PUBLIC` | 1000 per 60 s | All users | `/api` and `/submit` |
| `RL_API_ADMIN_GLOBAL` | 250 per 60 s | All users | `/api` |
| `RL_API_ADMIN_USER` | 50 per 60 s | Contributor | `/api` |
| `RL_ADMIN_RENDER` | 30 per 60 s | IP | `/admin` pages |
| `RL_API_FILES_READ` | 120 per 60 s | IP | File reads, CMS media reads |
| `RL_API_FILES_WRITE` | 30 per 60 s | Contributor | File lists, uploads, replacements, deletions |
| `RL_CONTACT` | 3 per 60 s | IP | `POST /submit/contact` |

## 5. File uploads

### Database files (`/api/v1/files`)

- **Who:** active contributors with the right permission. Uploads are public once saved.
- **Types:** raster images only (JPEG, PNG, WebP, GIF, AVIF), by the content type the client declares. Any other type is refused. The image service must then decode the file to re-encode it, and an upload it cannot decode fails.
- **Size:** 25 MiB per file (`MAX_UPLOAD_BYTES`). Total storage is capped at 9 GiB (`src/lib/api/r2-quota.ts`).
- **Handling:** images are re-encoded to WebP at a bounded size (`src/lib/api/images.ts`). Re-encoding discards embedded metadata and any payload that is not image data. GIFs become a single frame.
- **Not done:** no virus scanning. Risk is limited because only approved staff can upload.

### CMS media library (`/_emdash/api/media`)

- **Who:** people with the `cms_editor` permission.
- **Types:** images, video, audio and PDF, by declared type. AVIF, HEIC, HEIF, ICNS and JPEG XL are refused by type, extension and file signature (`src/middleware/emdash_media_capacity.ts`). A replacement file must be JPEG, PNG or WebP.
- **Size:** 25 MiB per file, under the same 9 GiB storage cap.
- **Handling:** stored as uploaded. Files may keep photo metadata, such as location. The build re-encodes images placed by the page designer; if that fails, the original is used.
- **Not done:** no virus scanning.

## 6. Sensitive data

| Class | Examples | Protection | Retention |
|---|---|---|---|
| Restricted | API and build tokens, service tokens, Cloudflare API token, deploy hook, Turnstile secret | Stored as Worker secrets or as SHA-256 hashes (API and build tokens). Never in the repository, logs or responses. The token value is shown once | See section 7 |
| Private | Sign-in emails, administrator flag, permissions, account status, contact-form messages (name, email, phone, message) | Behind sign-in. Contact messages are visible only to holders of the submissions role. Not copied into logs. Encrypted in transit; Cloudflare encrypts D1 and R2 at rest | Contact messages are deleted 365 days after receipt, read or not (daily job at 08:17 UTC). Other records are kept until deleted by a person. D1 Time Travel can recover deleted rows for up to 30 days |
| Internal | Unpublished database records, theme settings, security log | Behind sign-in | Logs: 7 days |
| Public | Published pages, images, composer and work data | None needed. Integrity comes from the review and release process | Until removed |

- Logs never hold emails, names, IP addresses, query strings, tokens or message text. People are identified by contributor id.
- A private-data breach is reported to those affected and to the relevant authorities within 72 hours (`src/pages/admin/privacy-policy.astro`).

## 7. Secrets, keys and cryptography

### Secrets

The required Worker secrets are listed in `wrangler.jsonc`. Keep their values only in Cloudflare and in GitHub environment secrets. Never commit them or print them.

| Secret | Protects | Rotation target |
|---|---|---|
| Access service token (ID and secret) | Programmatic access to `/api` and `/_emdash` | At most 1 year; sooner on staff change |
| Cloudflare API token | Edits one Access policy | At most 1 year. Keep its permissions to Access policy edit only |
| Deploy hook | Rebuilds the site from production | At most 1 year |
| Turnstile secret | Contact form spam check | At most 1 year |
| Cloudflare analytics token | Read-only analytics | At most 1 year |
| API tokens (per person) | Scripts as that person | Expire within 1 year |
| Build token | Site build reads | Expiry set when issued; prefer 1 year or less |

Rotate at once, and treat the secret as exposed, if it appears in a log, commit, chat or screenshot. Rotation is manual; nothing reminds the owner. Cloudflare API tokens, Turnstile and deploy hooks are static credentials by design.

Life cycle, following the phases in NIST SP 800-57 Part 1:

1. **Create:** the issuing service, or the app for API and build tokens, generates a random value. One secret per purpose.
2. **Share:** only with the systems that need it. People do not share API tokens.
3. **Use:** only for the purpose in the table.
4. **Rotate:** create the new secret, install it, confirm it works, then revoke the old one.
5. **Revoke and destroy:** revoke at the issuer, then delete stored copies. Deactivating a contributor revokes their API tokens.

### Algorithms and keys

| Use | Algorithm | Where | Permitted use |
|---|---|---|---|
| Access JWT verification | RS256, keys fetched from the team domain | `src/lib/api/authenticate.ts` | Public keys; verify sign-in tokens only |
| API and build token storage | SHA-256 hash; token values are random | `src/lib/api/tokens.ts` | Random tokens only. Not for passwords or other guessable values |
| Transport | TLS 1.2 or higher on the main site (Cloudflare zone setting) | Cloudflare | All data in transit |
| Data at rest | Cloudflare-managed encryption for D1, R2, KV | Cloudflare | All stored data. Does not protect against someone with account access |
| EmDash settings secrets | AES-GCM inside EmDash | EmDash | EmDash's own settings only. Not for site data |

Changing the token hash means issuing every API and build token again, because stored hashes cannot be converted.

The site holds no signing or encryption keys of its own. Cloudflare and Google manage keys, and the site follows their rotation. There is no plan for post-quantum change; the site follows Cloudflare's TLS defaults. Re-check this table when a dependency or Cloudflare feature adds cryptography.

## 8. Logging

Logs go to Cloudflare Workers Logs and are kept 7 days. Access is through the Cloudflare dashboard and is limited to account holders.

| Source | Content | Format |
|---|---|---|
| Security events (`src/lib/api/security_log.ts`, `src/middleware/security_log.ts`) | One record per refusal, rate limit, rejected request, server error, account change, token use and write | JSON: `type: "security"`, `event`, optional `reason`, status, method, path (trimmed), `caller` (sign-in type), contributor id |
| Worker request logs and errors | Request metadata, errors, with source maps | Cloudflare format |
| Traces | 5% of requests | Cloudflare format |
| Contact cleanup | Count of deleted responses | One text line |
| Cloudflare Access sign-in logs | Each sign-in attempt, allowed or refused, with the person's email. Kept in Cloudflare One, not Workers Logs, for a time set by the Cloudflare plan (24 hours on Free) | Cloudflare format |

Events: `auth_failed`, `access_denied`, `rate_limited`, `request_rejected`, `server_error`, `change`, `token_auth`, `account_change`, `control_failed`. Refusals and failures log at warning level; routine events at info level.

Gaps: nothing alerts on these events. Incidents are found by people (`SDLC.md` section 9).

## 9. Outbound connections

The server calls these services. No user can supply a destination, with two exceptions, both in EmDash and limited to its administrators: the WordPress file import downloads media from the addresses in the import, and changing the site domain sends a test request to the new domain. EmDash refuses private and internal addresses in both.

| Service | Purpose | Limits |
|---|---|---|
| Cloudflare API | Access policy edit, analytics, deploy hook | 10 s timeout, no redirects (`src/lib/api/outbound.ts`) |
| Cloudflare Turnstile | Contact form check | Same |
| D1, KV, R2, Images | Storage and image encoding | Cloudflare quotas; the Worker holds no pool of its own |
| npm registry (`registry.npmjs.org`) | EmDash's check for a new version | At most once a day, 10 s timeout |
| Cloudflare DNS (`cloudflare-dns.com`) | EmDash's address check before either request above | 3 s timeout |
| Google Fonts | Fonts, fetched at build time only | Build only |

The browser may load Turnstile and Cloudflare Web Analytics; the Content Security Policy (`public/_headers`) permits only those. At build time the site reads the CMS and database over HTTPS with a service token: a CMS read waits up to 75 seconds, to allow for a cold start, and a database read up to 20 seconds.

- **Retries:** the app never retries its own calls at runtime; a failure is returned or handled at once. Build reads are tried up to 3 times, with a growing pause, and only for failures that may pass.
- **When a service fails:** if Turnstile fails, the contact form refuses the message. If the deploy hook fails, the rebuild is reported as failed and the cooldown is released.
- **Connections:** Cloudflare allows each request six connections waiting for a reply; more are queued. Other limits are in the [Workers](https://developers.cloudflare.com/workers/platform/limits/) and [D1](https://developers.cloudflare.com/d1/platform/limits/) documentation.

## 10. Heavy, risky and dangerous features

### Heavy

| Feature | Control |
|---|---|
| Site rebuild | A 30-minute cooldown after a build (`REBUILD_COOLDOWN_SEC`; 3 minutes for an administrator override), and the `rebuild` permission |
| Image encoding | 25 MiB input limit and the file write rate limit |
| CSV import | Administrators only; bulk limit of 999 rows; request size cap |
| Search | Query length, result and pattern caps |
| Contact bulk actions | 100 ids per request |

How replies avoid outlasting the caller:

- **Rebuild** only starts the build and replies at once. The build runs on Cloudflare.
- **CSV import** is written as one database batch, so a failed import writes nothing. If the reply is lost, check the records before trying again.
- **Image encoding** runs within the upload request, one file at a time.

### Dangerous

These need extra care when changed or used. Each is limited to administrators or a specific permission.

- **Database terminal** (`POST /api/v1/command`): runs SQL straight on the main database. Administrators only. Every use is logged as a `change`. Use D1 Time Travel to undo mistakes.
- **CSV import**: writes many records at once.
- **Access policy writes** (`src/lib/api/access_iam_mgmt.ts`): changes who may sign in. The Cloudflare token behind it should be limited to editing that one policy.
- **Deploy hook and rebuild**: publish the site.
- **API tokens**: give script access equal to the person who made them.
- **Account changes**: adding, removing, deactivating, changing roles or sign-in email.

### Risky components

Dependencies that process untrusted input or hold wide authority. Give them extra review at each update.

- **EmDash** (CMS): runs under `/_emdash` with its own authentication adapter and a looser policy for inline scripts. The site refuses its unused routes. It shares a hostname with the admin UI, which is a known limit.
- **image-size**: parses uploaded files. An advisory is open and no fixed release exists. Mitigated by the upload limits above.
- **sharp** and Cloudflare Images: decode untrusted images.
- **Puck and Tiptap**: rich-text and page editors that produce stored markup, which the site renders. Output is escaped at render.
- **Astro and the Cloudflare adapter**: set the routing and middleware order the controls above rely on.

## 11. Dependencies and fixing vulnerabilities

- Dependencies come from the npm registry only, installed with `pnpm` from the lockfile. New versions must be at least 7 days old (`minimumReleaseAge`).
- The software bill of materials is `sbom.json`, regenerated on every dependency change (`SDLC.md` section 5).
- GitHub Dependabot alerts are on, and `pnpm audit` should be run at each security review.

Target fix times, counted from when the issue is confirmed to affect the site:

| Severity | Fix or mitigate within |
|---|---|
| Critical, or exploited in the wild | 7 days |
| High | 30 days |
| Medium | 90 days |
| Low | Next routine update |

When no fix exists, record the mitigation in the next security review and check again at each update. Routine dependency updates happen at least every three months.

## 12. Known limits

- The CMS, admin UI and API share one hostname.
- Access sessions are fixed length and not visible in the app.
- No virus scanning of uploads.
- No alerting on security events.
- Secret rotation is manual and unscheduled.
- Self-assessed against OWASP ASVS 5.0.0. Level 1 and Level 2 are not claimed.
