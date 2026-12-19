# Public entry preview V1
Serve this directory over HTTP (e.g. python -m http.server 8080). Uses only the existing publishable key and two read-only public RPCs. No participant data is transmitted or persisted. Review is local only. No live competition has been created. Submission requires a separately secured server endpoint with abuse controls and confirmation email handling. Browser and live API contract testing remain pending.

## V2 server prototype
`server/handler.mjs` implements a deployment-neutral Fetch handler. Run `node server/test.mjs` for mocked tests. It defaults to disabled, requires an explicit allowed origin and an injected abuse verifier. Production needs a real rate limiter/bot verification, a deployment adapter, server-only credentials (legacy service-role JWT for this adapter), and live integration tests. Do not put server credentials in config.js or publish the server directory as static assets. The browser remains preview-only. No email delivery is implemented. A lost response must be reconciled by the organizer before retrying.

## V3 Edge adapter (not deployed)
Copy server/index.ts, adapter.mjs and handler.mjs into a Supabase Edge Function directory. Configure public invocation without JWT verification only for this endpoint, because participants do not sign in. Set ENTRY_ENABLED=false until integration testing. Required server environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (legacy JWT), ENTRY_ORIGIN (exact origin), TURNSTILE_SECRET_KEY, TURNSTILE_HOSTNAME. Cloudflare Turnstile is a proposed provider, not a configured account; client widget must supply a fresh token with action `entry`. No IP rate limiter is included. Keep server files outside static hosting. Run node server/adapter-test.mjs and node server/test.mjs. Browser remains preview-only. Deno deployment and live provider verification are untested.

V4: browser submission and receipt added; disabled by default. Set submissionEnabled, HTTPS endpoint and public Turnstile site key only after deployment. Browser integration remains untested. Uncertain submission results require organizer contact before retry.

V5: provider-neutral plain-text receipt formatter and eight assertions. Supply authoritative saved entry data, never browser-supplied labels. No sending, queue worker or rate limiter is implemented.

## V6 email worker (development only)
`server/email-worker.mjs` connects the queue, saved receipt formatter and outcome RPCs using injected server-only RPC and delivery adapters. Disabled by default. Never expose the worker or service-role key to the browser. The provider adapter must distinguish definitive non-delivery from ambiguous failures and support a stable idempotency key; provider guarantees and retention windows must be verified before deployment. A timeout or failed outcome write is held for reconciliation, not automatically resent. No scheduler, live provider or deployed worker is included. Receipt changes between attempts require reconciliation before resending. Run `node server/email-worker-test.mjs` for mock integration checks.

## V7 email database adapter
`server/email-db.mjs` provides the restricted server-only REST RPC client for the email worker. Inject the project's HTTPS URL and legacy service-role JWT from server environment variables, never browser configuration. Only three email RPC names are permitted. No deployment or scheduler is enabled. Run `node server/email-db-test.mjs` for mocked transport checks. Live credentials and provider delivery remain untested.

V8: ENTRY_RATE_SECRET is required (at least 32 characters; generate a high-entropy server-only secret). After CAPTCHA verification, the endpoint calls consume_submission_limit with an HMAC-SHA256 of the normalized email. Database errors fail closed. This does not limit distinct emails or shared IP addresses; CAPTCHA remains necessary. Do not rotate the secret during an active contest without understanding that counters reset. No live deployment or scheduled cleanup is configured.

## V9 — provisional Resend adapter
Server-only `createResendSender({apiKey,from})` in `server/resend.mjs` plugs into the existing worker as `send`. Supply credentials from server secrets only. No account, verified sending domain, live deployment or schedule is configured. Test with `node server/resend-test.mjs`. HTTP 429 is classified retryable; selected explicit rejection statuses are terminal; ambiguous responses, conflicts, server errors and transport failures are held for reconciliation. Verify current provider API, idempotency retention and error semantics before activation. A changed receipt after an earlier attempt can conflict with the stable idempotency key; reconcile rather than automatically resend.

V10: server/webhook.mjs implements raw-body Svix-style HMAC verification, 300-second timestamp tolerance, 64 KiB limit, and durable inbox ingestion. Disabled by default; deploy only after verifying provider documentation and configuring a signing secret. A false RPC result means stored pending, so acknowledge with 204. No live endpoint configured.

## V11: disabled-by-default server operations
OB development functions ob-confirmation-operations and ob-confirmation-webhook are deployed with a code lock. GET /status reports only the enabled flag. POST remains disabled even if environment flags are set. There is no scheduled sender. Keep both locked until sender setup, owner authorization, and a controlled delivery test plan are in place.

The operations handler checks a dedicated EMAIL_OPERATIONS_SECRET bearer token. It processes up to ten jobs per /process request, one claim at a time, stops claiming after 45 seconds or a failed outcome write, and retries up to 100 queued notifications. The /cleanup route runs bounded cleanup. Signed events require RESEND_WEBHOOK_SECRET. Activation would also require server-only RESEND_API_KEY and EMAIL_FROM, review of the code lock and explicit EMAIL_OPERATIONS_ENABLED and EMAIL_WEBHOOK_ENABLED flags. Never put these values in a browser build. Check interrupted emails against provider records before reconciliation.

For synthetic testing from the development root, combine the SQL with the following command. Review it and run as a single transaction in an empty development queue. Pass only the returned synthetic receipts array to node tests/confirmation-pipeline.mjs via stdin. The test uses injected fetch handlers and never connects to a provider.

```sh
sed '/^-- Replay by/,$d' tests/weekly-continuity.sql
cat tests/confirmation-rollback.sql
```

## December 19 development status

The weekly endpoint is deployed with submissions disabled. The development client also defaults to disabled. Run CHROMIUM=/path/to/chromium python tests/receipt-browser.py from the development root for local mocked receipt checks. The receipt is available only on the current page until printed or saved. Live challenge configuration and gateway acceptance are pending.
