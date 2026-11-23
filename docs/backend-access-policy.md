# Backend access policy — Élan

The site remains public for registrations and applicant tracking.
HTTP reachability does not grant authority to run a private operation.

## Private functions

Admin only: adminInscription, githubSyncPrs, inscriptionActions,
paymentAttemptReview, relanceInscriptions, stripeStatus, updateMemberProfile,
writeAuditLog. All use requireAdmin before accessing application data.

Signed-in members: deleteMyAccount, ensureMyProfile, getMyF2fHistory,
getStageTeam, memberRecords, signDocument, stageFrais,
stageFraisJustificatif, updateMyProfile. Existing ownership, assignment,
suspension and resource-specific checks remain enforced. Missing/expired
credentials are denied with HTTP 401; insufficient roles with HTTP 403.

All 21 HTTP entrypoints accept POST only. Methods are not authorization:
every sensitive operation still checks its caller.

## Necessary anonymous paths

- publicInscription: creation and server-issued, expiring upload sessions.
  Reading an existing dossier requires its random token, reference and email.
  The old one-time token issuance from reference/email alone is removed.
- publicInscription request_access_link: generic response for known and unknown
  dossiers; only the email address already on the matching record receives the
  link. Legacy records obtain their token with a conditional update. The token
  is never returned in a recovery response.
- stripePayment: public checkout/status require the dossier token; return-page
  status validates the unguessable Checkout session with Stripe. Webhooks
  require a valid timestamped HMAC signature. Private payment operations
  still require a signed-in owner/admin.
- inscriptionFiles and invoiceDownload: dossier token or an authenticated admin.
  Object-valued credentials are rejected before privileged database queries.
- Public rate-limit storage failures deny the request rather than bypassing
  the limiter.

Upload sessions live in InscriptionUploadSession with admin-only data rules.
A UUID invented by the browser is not a valid upload session; expired or used
sessions are rejected. Session IDs remain bearer credentials, held by the
applicant's browser.

## Verification

Run:
```sh
node --experimental-vm-modules --test tests/backendAccess.test.mjs
node --test tests/stageRegistration.test.mjs
npm run build
```

Access tests load the actual entrypoints and shared modules in isolated VM
contexts, replacing the Base44 SDK and network with deterministic fakes. They
cover anonymous/expired credentials across all private functions, member/admin
separation, all HTTP methods, valid public paths, injected filters, missing and
wrong dossier tokens, signed/invalid/replayed Stripe webhooks, recovery, upload
sessions, and rate-limit outages. No test sends real email or charges a card.

## Base44 security scan

For an app without mandatory platform login, Base44 inventories every backend
function in open_backend_functions, even a function whose code requires login.
Its documentation describes these as low-severity informational entries.
After access tests and a fresh scan, reviewed informational entries can be
acknowledged individually. This acknowledgement does not secure a function,
change its permissions or suppress actual static-code security findings.
Acknowledgements are tied to the function's code fingerprint; modifying that
code makes the entry reappear for review. Record the final scan result and
acknowledgements separately from actual security fixes.
