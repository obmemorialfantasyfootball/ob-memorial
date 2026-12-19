# OB Memorial admin development prototype
Serve this directory using a local HTTP server. The dedicated project modern publishable key is configured in config.js. No service role key, real participant records or passwords belong in source control. An active administrator account must be provisioned separately. The application uses in-memory access tokens, no persistent session or refresh; sign in again after expiry. Password recovery, MFA, pagination, writes, audit corrections and live browser integration tests are pending. Dashboard counts include all records, not just the current season. This prototype is not production-ready. Do not deploy or merge until Pages deployment isolation and security are verified.

Version 2: season creation, summaries, standings preview, weekly validation and scoring review, owner ranking approval and reopening, and publication controls. Development only. No live authentication or browser integration testing performed. Do not publish or use with real records until approved.

V3: Adds season lifecycle, contest creation, official rules creation/approval, draft week creation/editing, rule assignment, opening/closing, and scoring finalization. Explicit timezone offsets required for submission windows. Live authentication and browser tests pending.

Version 4: selection group, player/defense option and bonus question tools. Lists are capped; backend validates week/group/game relationships. Live browser testing pending.

## Version 5
Adds participant list/search, entry review, correction history, predeadline correction, and owner-only administrator list/access management. Correction inputs use UUIDs and JSON from entry review; no invitations or account creation. All changes require confirmation. Live browser testing remains pending.

## Version 6
Adds seven NFL scoring operations: final score, verification, event recording/removal/replacement, selection and entry previews. Fixed-point event distances are sent as null. Dropdowns are capped and not slate-filtered; backend validates eligibility. Live authentication and browser testing pending.

## Version 7
Responsive sidebar, active navigation, dashboard metric cards, structured RPC result tables, explicit dropdown selection and pagination defaults. Browser and live authentication testing remain pending.

V8: participant correction editor loads current picks and bonus answers; selection-sheet game labels include team names. Live API/browser validation pending.

## Version 9
Scoring entry and replacement forms load the selected game roster, restrict team and player choices, and normalize fixed-point events. Live authenticated browser testing remains pending.

V10: draft-week filtering for group, option and bonus controls; Eastern Sunday slate game filtering; game roster and defense conference filtering. Backend remains authoritative. Live browser testing pending.

## V11 communications tools
Weekly summaries, paginated confirmation email status review, unresolved notification review, interrupted email review, and owner-only reconciliation. Reconciliation uses the attempt number captured from the interrupted list; the database rejects stale attempts. Verify provider evidence before reconciling; never retry an uncertain send without confirmation. Week choices are limited to 100 records, as in existing tools. No scheduler or provider is activated. Live authentication and browser integration remain untested.

V12: NFL games includes pasted ESPN JSON preview, explicit authenticated import, dependency review and owner kickoff correction. No live retrieval or browser test.

V13: NFL games includes normalized player JSON and reviewed game roster JSON preview/import. Player identities must be imported first. Game list limited to existing 100-row view. Live browser testing pending.

V14: Read-only NFL scoring preview in NFL games section. Uses stored ESPN game identity and roster, pasted summary and normalized evidence. No writes. Browser/live provider testing pending.

V15: reviewed atomic scoring import, requires closed week and review reason. Mock RPC tests only; no live browser validation. Import does not verify or publish.

V16: Postseason read-only previews and owner snapshot approval/publication controls. Game selector lists recent NFL games; backend enforces approved playoff eligibility. No live browser or deployment test.

V17: Adds explicit postseason setup, yardage policy, game eligibility, final score and roster publication controls. No default scoring policy selected. Browser testing pending.

V18: owner draft eligibility, pool evidence, order, rules and snapshot approvals. ID-based inputs are interim; browser testing pending.

V19: Owner-only preference window scheduling, closure and secure invitation token issuance. Device-local dates converted to UTC. Token delivery and participant selector remain pending.

V20: reviewed JSON yardage import, owner yardage/final score correction and exact snapshot reopening. Event correction UI and friendly selectors pending.
V21: game-specific scoring event and player selectors; reviewed event creation, owner replacement/removal. Browser and live REST relationship validation pending.

V22: named qualified participant invitation selector and playoff team checkboxes. Browser integration untested.

V23: named draft-order selectors loaded from qualified participant status; season changes clear selections. Browser interaction not tested.

V27: Owner-only separate intermediate and final publication previews, explicit confirmation, exact snapshot and required reason. Browser/live RPC testing pending.

V28: read-only automatic postseason scoring review, using migration 133. ESPN live access and recipient evidence remain unverified. No imports.
V31 uses only V3 or V4 server previews. Unknown yardage blocks import. Scoring credits require independent recipient evidence. Imports require an explicit review and separate approval.
