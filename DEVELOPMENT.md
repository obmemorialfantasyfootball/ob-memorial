# OB Memorial development log • December 19, 2026

The development branch is admin-portal-development. Never merge its root index over the live site. The branch began at a Week 14 snapshot. Main and the live site already link to Week 15 Jotform. Release requires a separate review of the files to publish and explicit cutover approval.

## Recovery and implementation

- Reconstructed MASTER-TRACKER.csv from the 80 supplied tasks. Dependencies are working estimates. A task marked not started has no confirmed implementation in this review. The earlier 2,843 checks and completion percentages could not be verified. Supabase listed 136 migrations.
- Restored admin V30, processor V22, weekly V11, draft V6, public postseason V2 and invitation worker V2. Commit 5b9cb68 contains the integrated development sources.
- Deployed postseason-nfl-retrieval V3 then V4. Verified JWT enforcement setting and all 17 source files after each deployment. V4 cross-checks scoring plays against drives and running scores. Chicago at Green Bay showed a failed two-point attempt with value 2. V4 uses the scoreboard change. Punt return distance and recipients require independent evidence. No blank statistic becomes zero.
- Admin V31 displays server previews. Unknown yardage, unresolved credits or a conflicting score prevent automatic import. Reviewed imports remain separate from approvals. No live game exists in Supabase. Test a signed-in owner with a synthetic, approved schedule and published test rosters before activation.
- Verified the first owner by email, wrote an audited owner grant, and checked get_admin_access under the authenticated database role. A non-admin was denied the scoring requirements, retrieval limiter and administrator mutation. The verification link failed to land on a usable page. Confirm the Auth site URL and allowlist in the dedicated dashboard before sending more links. The website login still needs a usable credential and a hosted callback.
- Staged ob-weekly-entry and ob-postseason-preferences V1. These participant endpoints do not require an admin JWT. They deny submissions by default. Weekly requires OB_WEEKLY_ACTIVATED, ENTRY_ENABLED, ENTRY_RATE_SECRET and Turnstile credentials plus the browser flag and site key. Draft requires OB_DRAFT_ACTIVATED and OB_DRAFT_RATE_SECRET. Leave flags off until abuse protection, privacy and end-to-end checks pass. Use the server secret store. Never publish server directories or tests.
- Draft menus move selections to any earlier rank without duplicating players. Verify the nine slots and all position orders before confirming. Reopen the private invitation to check an uncertain receipt.
- No participant communications, payments, schedule activation, production scoring or Jotform changes. No historical data import. No service keys in browser code.

## Reproduction

Run from the development branch with Node 24, Python, Playwright and Chromium. Use a local static server for development only.

1. Run `bash tests/check.sh` for 74 module scripts and the mocked handler suite. Run `python package.py` to emit the 17-file deployment JSON to standard output.
2. Run `python tests/browser.py` with CHROMIUM pointing to the browser binary if needed. The tests use synthetic data, mocked requests and 390 and 1366 pixel widths.
3. Run `python tests/probe.py` only while both gateways are closed. It checks the live disabled responses, origin denial, preflight, missing JWT and public contest list.
4. For historical replay fetch the fixed ESPN NFL summary URL in the handler with event IDs 401671827, 401671840, 401671844, 401671880, 401671881 and 401671883. Pass the six local JSON paths to `node tests/edge.mjs`. The first three exercise Sunday scoring and the other three exercise the postseason handler with synthetic database mappings. On December 19 all six matched. Changed playoff finals failed reconciliation as expected. Direct ESPN access from the deployed function remains untested.
5. For a rollback, restore the previous development commit. The previous standalone V2 source is in tests/retrieval-v2.ts. Keep JWT verification enabled for NFL retrieval. Reverting to V2 also requires reverting the portal preview consumer. Do not roll back the live site.

## Database regression

On December 19, tests/regular-rollback.sql ran under the verified owner database identity inside an explicit rollback. It created a synthetic season, regular contest, 58 rules, week and 14 groups. All 600 distance cases and four fixed values matched the supplied rules. The incomplete sheet returned errors. The bonus policy in the database is five points within seven inclusive. The supplied rules PDF does not specify that tolerance. The one-entry-per-household requirement needs a separate enforcement decision. The database uniqueness constraint is by participant and week.

## Portal password setup and contest simulations

The OB Auth dashboard had http://localhost:3000 as the site URL and no redirect allowlist. The new reset screen uses a PKCE challenge. Only the temporary verifier is saved. Open the most recent password email in the same browser. Administrator access is checked before a password change. After a change, sign in again.

Use python tests/build-portal.py /tmp/index.html with ESBUILD set to the esbuild path. This emits a self-contained client with content security hashes. Both source and bundle passed mocked setup, password mismatch, replay rejection, login and review checks.

The weekly test targets Sunday Dec 20, 2026. Update to an available future Sunday before later runs. The scoring test uses a separate closed fixture because a submitted week has locked dates. These SQL simulations use isolated rollbacks. They exercise the database separately from the browser.

## December 19 • Admin preview and schedule recovery

Owner confirmed live password setup and login at https://obmemorialfantasyfootball.github.io/ob-admin-preview/. Migration 137 blocks championship publication until the latest 13-game results are public. Migration 138 builds the standard groups for an empty draft only. Draft, scoring and schedule fixtures roll back.

The first authenticated schedule request returned HTTP 502 after the limiter. V1 did not log the provider cause. V2 logs bounded failure categories and explicitly authorizes a browser lookup on a provider error only. The client requests the fixed ESPN scoreboard URL without credentials, validates the date and games, then requires separate import confirmation. The January 5, 2025 test returned 14 games. Browser tests used simulated authorization and provider failure, with live data delivered via curl because the local Chromium proxy certificate was untrusted. A signed-in retry remains necessary. Production Jotform remains in place.
Signed-in retest passed. The January 5, 2025 preview displayed 14 eligible games. Supabase logged HTTP 200 on the schedule POST. No matching draft season, no import.

## On-demand NFL roster preview

Preview commit 854e3b0 adds Dashboard → NFL roster → Find players. The browser requests the selected ESPN team directly. Active QB, RB, WR, TE and K listings require administrator review and do not guarantee game participation. Directory import requires selection and confirmation. Game assignment is optional. No recurring job was enabled.

With the captured Colts response, browser tests at 390 and 1366 pixels showed 16 players and exercised cancellation and a mocked import. Signed-in preview verification is pending. Check IND without importing.

## Saved player assignment

Owner confirmed 16 IND results and saved three players. Preview 5940973 adds Select saved for exact ESPN ID, name and position matches. Directory only remains the default. An upcoming team game must be imported first for a persistent assignment.

The phone and desktop tests cover selection and a simulated game import. tests/roster-rollback.sql requires the three saved Colts. It verified three assignments, three unchanged on repeat and three players available through the scoring roster join. After rollback there were three players, no seasons, games or assignments. No real scoring run yet.

## Draft season and scoring check

Saved OB Memorial 2026 as draft with ESPN 401873131, IND at TEN on December 20 at 1 PM Eastern. Three directory players are linked for testing. Membership does not establish participation. The pre-kickoff check rejected an early final on December 19. Run kickoff-rollback.sql only before kickoff with this draft.

Separate rollback tests verified 8, 14 and 14 simulated points for the three players plus 10 for a synthetic kicker. Weekly entry, duplicate rejection, closing, corrected scores and publication locks passed in isolated seasons. No scores retained. Next check is a completed ESPN game through the scoring preview and administrator review.

## Completed game replay

ESPN 401873114, IND at PHI, December 13, 2026. Reviewed player IDs against the box score and NFL gamebook 2026/REG/14/60378. Five scoring plays reconciled to 27–0. The reviewed-game module splits successful kicks from bundled touchdowns and includes the shutout. It requires explicit assignments and does not enable import or publication. The module is in development source only.

Run node tests/ind-phi.mjs with the ESPN summary JSON path and execute its SQL output only on the OB development database with the 2026 draft and saved Colts. This transaction rolls back. It checks 12 credits and 72 OB points including 10 defense points. The bonus fixture and unrelated group slots are synthetic. No participant standings are inferred.

## ESPN participant IDs

Development source only. ESPN Core plays with limit=400 provide structured role IDs. The preview checks scoring roles, game references, season, team, yardage, scores and roster. It requires admin review and does not import. Unsupported conversions, incomplete pages or uncertain matches stop the preview.

Pass the summary and Core page JSON paths to node tests/ind-phi.mjs (401873114) or node tests/nyg-ind.mjs (401873088). The former emits rollback SQL. Automatic assignments equaled the gamebook-reviewed fixture and the database reproduced 72 points. The second replay used box-score IDs as a test roster and verified 21 credits including a 67-yard punt return. Connect the module to a read-only administrator preview using approved game rosters before enabling any writes.

## NFL games administrator integration

Preview 90810dc adds Automatic NFL scoring. Retrieve scoring defaults to the read-only IND at PHI replay. No draft or sample roster edits are required. Imported past games use assigned player IDs and require a matching closed regular week, note and confirmation to save. Verification and publication are separate. Standard OB point estimates are displayed per credit.

Browser tests at 390 and 1366 px used captured ESPN summary and play data with mocked sign-in and save. The actual admin_import_reviewed_game_scoring database function processed all 12 credits in a rollback and the result totaled 72. Signed-in live replay remains to be checked. For the optional browser test set GAME_FILES to a directory containing ESPN 401873114 JSON files phi (summary) and plays (Core play page).

## Weekly scoring review

Owner confirmed the live 72-point replay. Preview ba0fd60 adds Weekly contests → Weekly scoring and standings. Closed weeks display required games and verification status. All games must be verified before the panel shows picks, bonus points and provisional rankings. Confirmation calculates scores. Position approval and publication remain separate.

Phone and desktop browser tests used mocked responses. Both variants of tests/multi-week-rollback.sql ran in the OB development database. Two games and three synthetic entries produced 25, 20 and 16 points. Reopening, approval, publication and lock passed. Tie mode produced ranks 1/1/3 and blocked untied approval. No test records retained. No scheduled retrieval or live participant week yet.

## Weekly entry receipts

The development participant form now displays a printable receipt for a confirmed submission with the week, participant, all 14 picks and bonus. Clearing the receipt resets the shared device form. No automatic retry follows an uncertain response. The mobile and desktop receipt tests intercept the challenge and submission endpoints locally. The OB database rollback accepted separate addresses, rejected a duplicate after trimming and case normalization, and verified 28 picks and two email log records. Live submission and delivery remain disabled. Concurrent database submissions and the real verification gateway still need testing.

## Submission limits

Database rollback verified 10 allowed requests per bucket, two denied, another bucket unaffected and no direct anonymous or authenticated execution. Weekly entries stay disabled pending a dedicated OB Turnstile widget and live verification.

## Turnstile public key

Weekly development form configured with the supplied public key. Submission remains disabled. Verify server secret, hostname and rate-limit secret before testing.

## Turnstile test page

Preview check.html calls ob-entry-check V1 with action entry_check. No database or email path. Supabase rejected the invalid token with 422. User verification pending. Entry activation stays off. Confirm ENTRY_RATE_SECRET before enabling weekly intake.

## Owner verification passed

Owner confirmed the live Turnstile check passed. Next verify ENTRY_RATE_SECRET and test the weekly form with synthetic data before opening submissions. No public cutover.

## Practice entry and rate configuration

Saved ENTRY_RATE_SECRET in OB Edge Function Secrets. The readiness response changed from false to true. The anonymous practice handler accepts synthetic options only, uses its own shared bucket and issues a temporary receipt without entering the contest. The deployed service returned 429 on an invalid token. The browser exposed a Turnstile initialization error. Both forms now call render directly after script load. The production submission gates remain closed.

## Live practice receipt verified

Cloudflare verification and practice submission passed. The receipt displayed all 14 selections and a bonus prediction of 42. The OB database contained zero entries and zero email log rows afterward. ENTRY_RATE_SECRET readiness was verified separately. Live weekly intake remains disabled.

## Weekly submission and scoring rehearsal

The rollback test in tests/weekly-continuity.sql verified three receipts, rejected repeat and late submissions, and replayed all 42 picks and three bonus predictions in a historical week. The separate weeks preserve the kickoff and schedule locks. Weekly and season totals matched at 25, 20 and 16. Signed-in results passed. Signed-out access stays disabled pending review of public participant exclusions.

The entry form now accepts the database's number field and the practice form's group_number field. The mocked browser test verifies all 14 receipt labels with reversed database groups at 390 and 1366 pixels. Live intake and email delivery remain off.

## Public standings and identity controls

Applied public_regular_boards and guard_private_week_names to OB. The Seasons panel lets the owner list or hide each regular participant per season. Visibility is opt-in and retroactive across published weeks in that season. Public ranks count listed players only. Private standings and qualification are unchanged. Active administrators retain access to original weekly names.

The rollback test exercised default hiding, duplicate and email alias rejection, unpublished data, private and public rankings, removal, and non-admin restrictions. The existing draft, game, three roster assignments and zero entries remained intact. Browser tests with mocked requests passed for source and bundled preview at 360 and 1366 pixels. Run tests/build-portal.py with two output paths (index.html and results.html) to generate the preview pair. Preview commit d314abf. No historical import, real aliases, real scores, production site changes or email delivery.

## Confirmation queue and delivery rehearsal

Three synthetic weekly entries produced exactly three jobs in the OB rollback test. The test simulated early and repeated notifications, a bounce followed by stale delivery, retry delay, stale attempts and an uncertain send held for review. The admin counts matched. Node replay against mocked database and provider transports matched all three receipt numbers, recipients, predictions and 42 picks. No test data persisted.

Both V1 confirmation functions were deployed to the OB project. Both live /status checks returned enabled=false. Provider delivery, sender verification, scheduling and live intake remain off. The worker claims one job at a time and stops on recording failure. Node and Deno tests passed. The public standings preview also returned the expected empty state in a signed-out browser.

## Gmail confirmation path

The organizer selected the existing OB Gmail account. A private Apps Script polls the locked ob-gmail-confirmations V1 function. No public web app, shared password, or service key in Apps Script. MailApp records a successful handoff as sent only. No inbox delivery or bounce tracking. The separate Resend workers stay disabled.

Install ob-gmail/Code.gs and appsscript.json under the OB account. Run checkSetup to confirm quota and read only the public client ID for OB_SCRIPT_CLIENT_ID. Keep delivery locked until an authorized owner test. Never copy a Google identity token to logs. After approval and activation, startConfirmations installs a five-minute trigger and stopConfirmations removes it. The script checks quota before each claim and leaves excess jobs pending. Never enable both transports.

Node tests/gmail-flow.mjs with the synthetic confirmation rollback array on stdin verified 42 selections, recipient checks, quota deferral and uncertain send handling. Deno type check passed using local jose 6.3.1. The development database was empty of entries and email jobs after testing.

## Google authorization verified

The OB account authorized the private script. V2 pins the public OAuth audience in gmail-index.ts and uses the separate owner-check queue only. checkSetup reported 100 recipients remaining and owner-check. A manual processConfirmations execution with no jobs completed successfully. No trigger started. No participant jobs, contest entries or probe rows were present. The SQL rollback and handler tests verify a single claim, fixed OB destination and single acknowledgment. A live owner email requires explicit authorization and a single private probe row.

## Owner delivery verified

After explicit approval, one OB Gmail self-test completed through Apps Script and the isolated V2 owner-check function. The unique receipt ID matched an unread inbox result and the singleton recorded accepted. The consumed test row remains in place to prevent a repeat. Zero contest entries and zero participant email records. No participant delivery or scheduler enabled. Delivery to external addresses remains untested.

The organizer confirmed receiving the one owner test. tests/gmail-schedule.mjs checks the five-minute schedule in simulation, including the owner-mode lock, duplicate starts, overlapping runs, 288 idle ticks, 101 synthetic jobs across a simulated quota reset, and stopping without removing unrelated triggers. No live trigger installed and no further email sent.

## Weekly submission windows

Admin approval promotes a validated regular-season draft to open. The existing public form and submission checks enforce the time window. The new private job ob-close-expired-regular-weeks runs once a minute in OB. It locks expired open regular weeks, skips busy rows for the next run, and changes only their status to closed. Existing audit logging records changes. No score publication, email, or intake activation. The first live run succeeded on an empty queue.

For a privileged rollback rehearsal concatenate weekly-continuity.sql up to but excluding its first set local role anon line with tests/weekly-window.sql. Verified early rejection, access to 14 groups, exact cutoff rejection, repeat safety, draft isolation and audit history. Preview 086fc5a displays scheduled and elapsed windows with Eastern timestamps. Node daylight saving tests and bundled mocked browser regressions passed at 390 and 1366 pixels.

## Eastern draft forms

Weekly contests now uses date and time controls in Eastern time. A new Sunday suggests 1 PM Eastern as the editable deadline. Draft editing loads saved values. The validation rejects nonexistent or ambiguous local times and deadlines beyond the official cutoff. Tests covered a Pacific browser at 360 and 1366 pixels with mocked requests, Node in Tokyo and an OB database rollback across the November transition. The 2026 draft remained intact.

## Draft roster builder

Selection groups now has a draft builder for the standard OB template. It queries eligible imported rosters for the chosen Sunday, filters by group position or defense conference, and stages choices until one confirmed save. The batch RPC locks the editable week, checks assignment and duplicates, and calls the existing option validator for each item. No automatic publication. Use the individual tools for custom position labels, removals and the bonus.

Deployed the OB migration and ran tests/weekly-continuity.sql with transactional batch inserts. Wrong conference and duplicate cases left no partial data. Three receipts, privacy and 25/20/16 results passed. tests/sheet-browser.py passed against the bundled portal with mocked requests at 360 and 1366 pixels. The existing broader browser regression passed at 390 and 1366. No real draft was created.

## Two-team game roster review

Dashboard → Game roster review loads upcoming Sunday matchups from OB. Find both rosters uses the existing bounded ESPN lookup and counts each team against the retrieval limit. Review selections before saving. Active roster status does not establish game participation. The existing single-team tool remains available.

The new admin-only transaction checks the expected season, game time, teams and player identities before committing directory and roster additions together. Synthetic rollback covered both clubs, repeat import, stale kickoff and a late conflict without partial writes. The OB lookup returned IND at TEN with the original three assignments. Mocked browser checks at 360 and 1366 pixels covered locked existing players, cross-team duplicates, a season mismatch and a reviewed batch. Real assignments and the public site were unchanged.

## Scheduled Sunday previews

OB cron checks every five minutes for one due upcoming Sunday schedule or one saved matchup. Refresh successful previews after six hours and retry failures after one hour. Server dispatch uses a two-minute single-use job credential and a fixed Supabase destination. The handler validates the job before fetching fixed ESPN endpoints and stores only preview data. The worker does not import games, assign players, open contests, send mail or publish scores.

Live dispatch returned 12 eligible Dec 20 games and 16 IND plus 17 TEN players. Both worker calls returned 204. Immediate repeat idle. Saved game and three assignments unchanged. The dashboard uses fresh results, offers manual refresh and shows schedule conflicts. A rollback check simulated a missing game and a roster error. Replayed actual data through mocked browser calls at 360 and 1366 pixels with zero provider calls or import requests. All 77 local suites and edge checks passed. Preview commit 1abc4b5.

For deployment of ob-nfl-previews bundle the index with ob-admin espn, schedule, teams, players, espn-roster and load-team modules. The dashboard deployment uses tests/build-portal.py with admin and results output paths. The preview browser fixture is a JSON object with game from admin_upcoming_matchups and schedule and roster from admin_nfl_preview, supplied through PREVIEW_FILE. No private exports committed.
Verified first scheduled dispatch check succeeded at 00:05 UTC. All seven deployed worker files matched the local package.

## Scheduled scoring review

OB preview worker v2 includes the scoring dependencies. Build the complete upload list using tests/package-nfl-preview.py with ESBUILD set. The existing five-minute dispatcher selects one due job. Eligible saved Sunday ESPN games start three hours after kickoff and expire after four days. Only scheduled games without recorded scores, scoring plays or player results qualify. Unfinished or unsupported games retry after an hour. Success refreshes every six hours. Only fresh successful evidence is returned through the admin RPC.

In NFL games choose the matchup and Retrieve scoring. Check the timestamp, totals and individual credits. Fetch fresh from ESPN bypasses stored evidence. Review missing player assignments on the game roster before retrying. Saving needs a matching closed week, note and confirmation. Verification and publication are separate. Ambiguous plays require manual review.

Live server replay of 401873114 returned HTTP 204. Admin RPC evidence reproduced IND 27 PHI 0, 12 credits and 72 projected points. Simulating Dec 20 at 22 UTC in a rolled-back transaction selected 401873131 once then returned idle. No real scoring data changed. Supply the scoring:replay RPC response as SCORE_CACHE for tests/check.sh and tests/browser.py. The browser tests mock data and writes.

## Verified weekly projections • preview 4f2634e

Open Weekly contests to load the newest closed week automatically. Choose a different week or use Review week after changes. Once every required game is currently verified, admin_week_projection calculates picks, bonus, shared ranks and season totals in one read. Season totals use published regular weeks plus only the selected week. A dash indicates a missed week. Projections are computed on access and never published by a scheduler.

Calculate official scores submits the reviewed snapshot to admin_finalize_reviewed_week. The transaction locks the slate and week, rejects mismatches, uses the existing scoring engine and compares the saved weekly totals before committing. Approval and publication remain separate. A reopened week requires new verification.

The weekly continuity rollback on OB used three practice entries and a second published fixture with an absent participant and a returning player. Ranks 1, 2, 2, 4, stale review rejection, re-verification, privacy and published totals passed. No weeks or results persisted. Browser mocks at 390 and 1366 pixels checked automatic display, cancellation and confirmed calculation. All 77 suites and edge checks passed.

## Weekly approval and publication • preview cac8c3a

1. In Weekly contests choose the scored week. Check private results and the separate public preview. Ranks on public boards count visible aliases only. Check the visible count before approving.
2. Use Seasons → Public standings visibility to manage approved display names. Each change also affects previously published boards for the season. Everyone starts hidden. Return to Weekly contests after a change.
3. The owner enters an approval note and confirms finishing positions. Results remain private. For errors use Reopen unpublished scoring and repeat game verification. Equal totals share the same weekly finishing position. Approve all positions together.
4. Check the refreshed public preview again. An authorized administrator enters a separate note and confirms Publish reviewed results. Publication locks the week. Confirm the public weekly and season standings under View public standings. If publication is unconfirmed, reload Weekly contests before retrying.

The server checks the full reviewed snapshot, including aliases and projected totals, before each operation. It compares published weekly and season rows to the preview within the same transaction. The existing database approval and publication functions still enforce role, status and audit requirements. The preview portal uses the new wrapper for both steps.

Before the shared-place update, OB rollback verified tied-week blocking, skipped approval, stale visibility rejection and exact agreement with published standings. Anonymous access to both new functions was denied. Browser tests with mocked writes exercised cancellation and both confirmations at 390 and 1366 pixels, plus visibility and history at 360 and 1366. No contest results retained.

## Shared weekly places • preview a1e4652

For regular weekly results an equal total earns the same place. Two leaders share first and the next player is third. There is no secondary sorting criterion for awards. Owner approval and separate publication remain required. Use admin_confirm_week_release for both actions. The older untied-only RPC remains for legacy callers. Public ranks use visible aliases only. Every public leader receives the same highlight. No prize distribution or postseason qualification changes.

OB transactional tests covered ordinary results, 1/1/3 including public aliases, 1/1/1 and 1/2/2. All fixtures rolled back. Admin and public browser mocks tested shared leaders at phone and desktop widths.

## Postseason qualification • preview c2b22a6

Select the active season in Postseason. Use Qualification to inspect cumulative points from published regular weeks. The private list includes entrants hidden from public standings. The existing cutoff is ten people. Shared weekly places remain independent of season qualification. An unresolved tie spanning tenth place shows everyone affected and blocks locking. No tiebreaker is inferred.

The owner uses Preview qualification for approval after checking that all intended regular weeks have been created and published. Review all ten names, enter an approval reason and confirm the lock. The portal reads back the stored field. Invitations remain separate. For event scoring use Load approved rules and select by contest, rule name and version. Changing season clears the rules and team selections.

The weekly continuity rollback exercised insufficient participation, an unpublished week, an 11-person cutoff tie, a changed review and an exact ten-person lock using synthetic results. No locks or weeks remained. Browser mocks exercised cancellation, readback and season filtering at 390 and 1366 pixels. All 78 local suites and edge checks passed.

## Postseason draft order and allocation • preview 3e9d519

Under Postseason choose a season and load qualified participants. Choose a different entrant for each of ten positions. The counter shows positions filled and submitted rankings separately. Review the full order and confirm snake (reverses each round) or fixed (repeats every round). No seeding decision is made automatically.

After the submission window closes, simulate the draft for approval. Expand each participant to see nine picks, including overall pick number, position, name and team. The preview checks round order, submissions, unique selections, individual roster evidence and position counts before approval. A depleted ranking list stops the review. Approval submits the exact simulation for server recomputation. Building and publishing rosters are separate steps.

OB rollback used seven evidence games to verify 80 players and 10 team defenses with the existing eligibility controls. The pool lock rejected missing evidence. Altered simulation rejected. Snake and fixed tests passed through all 13 playoff games. No draft results persisted. To replay the browser test with DRAFT_DATA, capture the synthetic draft-rollback.sql transaction immediately before simulation as a JSON object with draft, entrants and pool from admin_simulate_postseason_draft, admin_postseason_submission_status and admin_list_postseason_candidates respectively. Roll back afterward. Mocked browser approval and cancellation passed at 390 and 1366 pixels. All 79 local suites and edge tests passed.

## Communications review • preview c2900ee

Choose Communications and select a draft season to see the submission count, remaining qualifiers, invitation expiration, delivery state and ranking receipt times. Times in the review are Eastern. Refresh after changes. Under Postseason, expand Delivery controls for an individual invitation. A queued or previously processed invitation requires delivery review instead of manual token rotation. A submitted participant keeps the existing receipt link. No automatic mail was enabled.

Select a confirmation week to inspect weekly email counts and review failed, bounced or sending attempts. Interrupted sends need provider review before any retry. Sent and provider accepted are distinct from confirmed delivery. The Gmail sender does not independently verify inbox delivery. A postseason ranking receipt indicates a saved submission only.

OB rollback tested ten invitation links, pending delivery and protected rotation, all ten submission receipts, and the weekly delivered, bounced and interrupted counts. Both queues were empty afterward. Admin browser mocks passed at 390 and 1366 pixels. All 80 local suites and edge tests passed. Live participant delivery remains disabled.

## Gmail V3 • preview 22c0770

The deployed ob-gmail-confirmations V3 replaces the consumed owner probe. All sending is disabled. GET status returned disabled and POST claim returned 503. The five deployed source files matched the development copy. The existing private Apps Script passes opaque job IDs unchanged and needs no source change for V3. No scheduler was activated.

Before any authorized activation verify the public HTTPS draft form URL and gateway, select the active season and set the UTC activation time before queueing invitations. The server requires explicit flags for the overall worker, draft mode, invitation, receipt and weekly processing. Keep unused modes off. Only pending invites created after the configured start and submitted preferences since that start qualify for draft processing. Invite claims rotate the link, so do not distribute an earlier manual token for a queued participant. No automatic historical backfill. Receipt jobs are unique per confirmation. No participant tokens are stored in the mail tracking table. Review interrupted or uncertain sends manually. There is no automatic resend or inbox delivery verification.

The draft rollback test confirmed one invitation claim, ten unique receipts, nine simulated acceptances, one uncertain result, rejected duplicate outcomes and no older backlog. All three queues empty afterward. Tests used mocked MailApp, including a fragment parsed by the actual draft client. Deno type checking used local jose 6.3.1 after registry access failed. All 81 local suites plus edge and two browser widths passed. Actual recipient delivery, the draft URL and live scheduling remain unverified.

## Participant test portal • preview 4e7494e

Build the four static pages together with tests/build-portal.py and both output arguments. The participant routes are entry.html, draft.html and results.html. Entry loads the OB open-week list. Both submission gateways returned 503 with the approved origin while disabled. Weekly participant intake also remains disabled in the client. Before enabling weekly submissions the build policy must explicitly allow the configured Turnstile script and frames. Verify the correct form and host before any live cutover.

Try the Week 15 practice sheet to choose from the December 20, 2026 printable form, edit selections and print a sample receipt. The draft page without an invitation offers a local exercise using the same sample players. These are not playoff eligibility decisions. An invitation fragment takes the private path, including when the browser is already on the sample page. Neither practice flow sends inputs. The receipt is marked PRACTICE ONLY and clears from the page on reset.

Bundled browser checks with PARTICIPANT_PATH=testbundle/boards/ passed at 390 and 1366 pixels with mocked data and synthetic invitation. A 360 pixel offline test in tests/practice-browser.py verified a single printable page with all 14 groups, 107 draft and priority selectors, and only a contest list request. Real entry submission, live draft submission and production launch remain disabled.
Verified HTTP 200 and expected practice controls on both GitHub Pages routes, plus the new entry link on results.html.

## Participant navigation • preview dca1df1

Weekly entry, standings and postseason draft share a navy and gold header, active page links, and responsive form controls. Use the bundled pages in the same directory. The build includes participant.mjs and styles.css in each static participant page. The private draft shortcut selects a roster section or final review without writing over the invitation fragment. It moves keyboard focus to the relevant control. Results filters stay hidden when no years are available.

Three-page navigation at 360 pixels, WR and final review focus, offline practice and a one-page receipt passed. Public boards passed at 360 and 1366 pixels. The bundled browser regression checked the weekly and invitation paths at 390 and 1366 pixels. No production cutover or participant delivery.

## Postseason pilot target • December 26 • admin preview dfc25e2

The official public season page through Week 14 was read without modifying main. The reviewed source blob ed498f1718486b36b0c53d50b121582acd7d9586 supplied 133 weekly scores and 10 season totals. Staged separately in OB private tables. The staging script accepts the original HTML bytes and emits SQL for review. Keep generated SQL outside public repositories. Source names remain distinct unless confirmed. A proposed name mapping reconciled all 12,915 points in rollback only. No original picks, email addresses or nonpublic participants inferred.

Owner path is Seasons → Check historical scores. Expand a name for weekly detail. This private review cannot create participants, lock qualification or affect the live leaderboard. The pilot still needs approved identities and contact details, finalized eligibility and rules, gateway configuration and a controlled submission and receipt rehearsal. Keep Jotform active.

## December 19 • Historical contacts and invitation checks

Owner preview c9142ef, Seasons → Check historical scores. The 2026 review covers 133 published scores through Week 14. Private staging contains 14 contact observations from Weeks 14–15 limited to names in published scoring records. Nine standings rows match an entry address and published total. A proposed name link would reconcile the tenth in rollback. Leave separate until the owner confirms identity. Review name match shows both point contributions. Accepting permanently records a mapping and audit event. The original scores stay intact. No account, qualification, email job or public listing is created. Do not treat an address match as proof of ownership. Confirm the eligibility scope and final weeks before promoting records.

The OB database passed contact-review-rollback.sql. The owner review at 360 and 1366 pixels passed with mocked cancellation and approval, and all 81 regression suites passed. The hosted preview returned 200 with the review code. The draft rollback rejected expired, unknown, malformed and missing credentials for both viewing and submitting while a valid control remained open. Ten synthetic receipts, 90 picks and 13 game approvals through the championship passed. No live mail or real results. Browser-to-service acceptance with an owner test invitation remains outstanding.

## December 19 • Website-only postseason roster

Owner confirmed the historical name link and specified exactly the ten published participants. Applied the audited link and checked 133 weekly scores, 12,915 points and ten matching totals through Week 14. Imported ten distinct private participant records with no email or invitation jobs. Website eligibility is pinned to participant IDs for 2026. The website-import-rehearsal script records the one-time import without contacts. Do not rerun on the imported database.

Preview 80b2217, Postseason → select 2026 → Qualification. Historical totals are provisional, with no invented breakdown or draft order. Subsequent historical imports must cover all weeks through the latest week and match the approved ten. Final standings still need owner review before lock. The season remains in draft. No contest, draft configuration, eligible teams, pool, ranking window or invitations are active. The regular qualification path is unchanged for other seasons.

Verified exclusion of an additional participant and blocked missing roster in rollback. Browser tests at 360 and 1366 using mocked records, 81 regression suites, weekly continuity and the full ten-team draft-to-championship rollback passed.

## December 19 • Private ranking plans

Preview defd7b2. Open Postseason, select a season, then Review draft setup and dates. Review team count, qualification, roster coverage and order. Save private dates in Eastern time. Refresh after setup changes. Save checks the current revision so a stale tab must reload. Only a separate confirmation schedules the saved dates after activation and pool lock. Scheduling does not issue invitations. Manually issued invitation expiration also uses Eastern time. No dates or draft order were selected for the owner.

Applied owner_ranking_plans and tested restricted access, concurrent edits, invalid times, early scheduling, mismatched dates and duplicate scheduling. Tests at 360 and 1366 pixels in Pacific time verified saved Eastern dates, disabled scheduling, cancellation and confirmation with a mocked active season. All 82 regression suites passed. The synthetic ten-participant database test used the new scheduling path through 90 picks and 13 games. A separate rollback rehearsed the actual ten approved website IDs through qualification lock and draft initialization. Verified that 2026 remained draft with zero contests, locks, configurations, ranking plans and invitations. Do not persist that rehearsal. Actual season activation requires rules review and the lock requires final standings.

## December 19 • Bulk playoff player selection

Preview c17dadf. Owner workflow under Postseason → select season → Draft eligibility and allocation → Load playoff rosters. Requires an active season, initialized draft, 14 approved teams and unlocked pool. Under NFL games, Game roster review → Find both rosters can save multiple players per matchup. Bulk selection uses the latest saved game for each player within the selected season, including the date, and lists all approved defenses under DST. Check actual availability independently. A more recent saved appearance for a non-playoff team supersedes the old one. Conflicting same-time appearances are unavailable.

Filter by team, position and name. Select visible keeps earlier selections. Review selections lists the full batch, including filtered-out choices. Edit selections returns to the list. The final Add button rechecks the exact selections, adds the eligible players and defenses, attaches matching game evidence and logs the batch in one transaction. Existing candidates are disabled. If a request is interrupted, reload the list before retrying. Refresh draft setup to check remaining needs. No automatic pool lock or invitation.

OB rollback fixture added 79 players and 10 defenses alongside one existing player, then locked and completed 90 picks and 13 playoff games. Non-owner, stale traded player, duplicate, unapproved team, replay and locked writes rejected. Mocked Chromium at 360 and 1366 passed selection across filters, disabled existing entry, review/edit, confirmation, refreshed results and season reset. All 83 regression suites passed. Real 2026 season remains draft with three saved game-roster records and zero pool entries.

## December 19 • All-team playoff roster retrieval

Preview f165fa9. Owner → Postseason → select active season → Bulk draft pool selection → Fetch all 14 ESPN rosters. Requires an initialized draft, 14 approved teams and an unlocked pool. A single action retrieves three teams at a time under the existing 20-lookups-per-ten-minutes limit. Retry missing teams reuses successful lookups within ten minutes. Refreshing clears the selection after confirmation. Saved game roster selection remains available independently.

Review active QB, RB, WR, TE and K options, and approved defenses. The latest matching saved roster is reused. Otherwise check the proposed opponent and date against the next saved scheduled game. Only confirm assignments for players whose membership you have reviewed. No game is created. A team without either source needs saved evidence or a future game before its players can be included. Duplicate IDs, identity mismatches and conflicting clubs require review. The owner confirmation saves new directory records, approved assignments and pool selections atomically. It does not lock the pool, publish results or send invitations.

84 regression suites passed. Live read-only ESPN sample returned 16 eligible IND players for 2026. Mocked 360 and 1366 browsers recovered a 502 in 15 total club lookups, reviewed and submitted 14 assignments, then reloaded pool status. OB rollback verified 14 defenses, 12 new assignments and one saved player, missing games, duplicate, stale kickoff, season mismatch and replay. The real pool was unchanged. No live 14-team acceptance until actual teams are approved.

## December 19 • First-round bye eligibility

Preview 73e230d. Postseason → Bulk draft pool selection → Check bye teams. Requires a configured active season, 14 approved clubs and six approved Wild Card games with 12 distinct teams playing within conference. The remaining AFC and NFC clubs are inferred from that schedule. No bye teams have been selected for 2026.

Server-side ESPN requests are limited to those two teams. Responses must match the season, team ID, abbreviation, active status and draft positions. The owner can select and approve players within ten minutes of retrieval. A separate private record preserves the approved team, ESPN identity, player, time and reviewer. This evidence covers draft eligibility only. It never creates a game, game assignment, appearance or points. Qualification, publication and scoring procedures are unchanged. The pool lock checks that the source still matches the candidate and that the team still has a bye. Existing game evidence remains valid.

Verified 85 regression suites, 360 and 1366 browser flows with simulated pending responses, and OB rollback including two bye quarterbacks, missing evidence refusal, stale and tampered submissions, locked pool and unchanged assignment count. Live ESPN samples from IND and GB yielded 16 active players each and rejected mismatched years. No live Wild Card approval or real 2026 player import. Full ten-team draft and all-team rollback repeated successfully.

## December 19 • Wild Card setup

Preview e7acde7. Owner opens Postseason, selects a season and clicks Check playoff field. The private lookup checks the ESPN standings and first postseason week, with a 30-second refresh interval and 10-minute approval lifetime. During the regular season the screen shows projected seeds and projected byes only. Actual 2026 lookup returned provisional. The scoreboard still has six placeholder games with unconfirmed times.

Approval requires an active initialized draft and unlocked pool. The automatic route expects 32 distinct teams with 17 completed regular games each, complete conference seeds and six distinct dated January games with confirmed times and matching 2–7, 3–6 and 4–5 pairings. Check Eastern kickoffs and confirm. Exact existing records are reused. A mismatch rolls back the batch. Unusual schedule exceptions require owner review through existing separate controls. The setup does not open rankings, issue invitations or import scores.

The historical 2025 season replay produced 14 clubs, 6 games and DEN/SEA byes. OB rollback verified the owner restriction, stale preview, conflicting sixth game, replay refusal and no partial writes. Wrong season, missing game, invalid time and mismatched pair failed closed. Mobile and desktop tested with simulated projection, review, cancel and approve flows. All 86 regression suites passed. Actual season remained draft with no approved NFL teams, playoff games or invitations.

## December 19 • Group order and invitation review

Owner preview 83da98e. Postseason → choose 2026 → Review draft order and invitations. Until qualification locks, the ten website records are a practice list. The owner can preview standings or reverse standings, swap two slots, and compare all nine rounds in fixed or snake order. The first view uses standings as a starting point only. Resolve any tied slots explicitly. Refreshing discards unapproved changes. Once locked and initialized, review the ten names, enter the reason and confirm the chosen order. The saved order appears on reload.

After pool lock and ranking scheduling, the group review offers initial invitations when the deadline is within 14 days. Masked addresses do not prove ownership. Verify recipients before queueing. Already-issued links, delivery records, invalid contacts and submitted rankings are excluded. Existing individual controls remain available for exceptional cases. Review the selected names and confirm separately. Queueing does not prove delivery. The existing worker must be enabled and the ranking window open to claim messages. Keep participant sends disabled until separately authorized. No order or queue was created for the real season.

Database rehearsal used synthetic recipients in rollback. Queued 3 then 7 and claimed exactly 10, with non-owner, outsider, duplicate, stale and existing-invitation checks. Full draft and championship simulation passed. Authenticated 2026 read returned ten masked contacts in preview mode. Mocked browser tests at 360 and 1366 verified swaps, pick numbers, order approval, recipient exclusion, cancellation and a group of eight. 87 regression suites passed.

## December 19 • Participant ranking and receipt recovery

Preview 0436487, draft.html. Open Try a practice draft to exercise rankings without sending data. Final review shows nine priorities and six expandable lists containing every candidate. Official invitations show Eastern deadlines and a printable confirmation number. A valid reopened link displays the saved receipt without returning preferences. Private link fragments are removed from the address bar.

If submission is interrupted, stay on the page and choose Check submission status. Only an open form with an identical candidate pool and a future deadline restores the editor. Choices remain in memory and must be confirmed again. The browser never automatically resends rankings or persists invitation credentials. Closing the page loses unsent edits.

tests/rank-session.py uses the actual bundled draft page, private link and receipt message builders and gateway handler, with synthetic storage and no network delivery. 104 candidates, normal submission, offline request and lost success response, print and reopen passed at 390/1366/360 respectively. Practice regression and 88 suites passed. The OB database separately passed a rolled-back queue → claim → form → ranked submission → matching recipient/receipt → reopening rehearsal. Earlier random ID ordering sometimes produced a synthetic championship tie. Stable fixture sorting by player name and team fixed this without modifying scoring. The complete database test passed twice. No real email, activation or participant data changes. Live owner invitation acceptance remains outstanding.

## December 19 • Owner invitation and ranking receipt verified

One owner-only Gmail invitation arrived. The browser did not open a new tab on the Gmail click, so the exact received link was opened directly in a new tab. The deployed preview accepted 98 practice rankings and nine priorities. Storage confirmed WR first and Justin Jefferson first at WR. Reopening showed the same receipt without a second form. The owner received the matching 36-character confirmation. Both manual sender runs recorded accepted delivery. No recurring trigger was added.

This exercised the live browser, hosted gateway and Gmail with temporary isolated database storage. Normal participant queues and storage still require a separate release check. Both functions returned to their original source at version 5. Draft unavailable (503) verified. Temporary storage and function removed. Contest invitations, deliveries and preferences all remained at zero.

## December 19 • Simultaneous postseason submissions

The hosted OB preferences gateway was temporarily restricted to a random test season. A service-only adapter routed requests to an isolated schema with copies of the deployed PostgreSQL submission, window, invitation and readback functions, table checks and unique indexes. No participant queues or emails were used. The test did not exercise production foreign keys, user devices or scoring.

- Sent ten HTTP requests in one pg_net batch with distinct rankings for 126 candidates and nine priorities each. The first write held its lock an extra second to force contention. Peak overlap was ten PostgreSQL sessions. All ten returned 200 with different confirmation IDs. Each ID, ranking and priority order matched the intended record. The 1.084 second database interval includes the artificial hold.
- Reset two synthetic entries and raced two conflicting payloads per invitation. Four sessions overlapped. Each invitation retained one complete choice set, with one success and one unique constraint rejection. All ten status reads matched the current stored receipts.
- Replayed all ten saved submissions. All ten repeats were rejected. The ten stored IDs still matched the earlier status responses.
- Duplicate writes surfaced as 503 through the adapter. A second tab must use Check submission status. Clarify that only the first accepted choices count. Do not automatically resubmit.
- Restored the original gateway source at version 7, verified Draft unavailable, removed the temporary function and schema, and confirmed zero contest invitations and preferences.

## December 19 • Duplicate feedback and postseason scoring corrections

The draft page now makes one read-only status check after an uncertain submission. An existing receipt explains that the first submission counts. An open, unchanged pool requires a fresh confirmation. If the status check fails, the page keeps the choices and offers a manual check. No automatic resubmission. Bundled browser tests passed with two conflicting tabs at 390 and 1366 px, a lost response at 360, an offline check at 1366 and normal submission at 390. Practice and navigation regression passed.

The OB rollback test verified the example fractional rates with 25/10/10 yards (3 points) corrected to 50/15/10 (4.5). The entire rest of the preview remained identical. Approved data required reopening. Unauthorized reopening, stale reopening, stale yardage edits, stale approval and post-championship reopening were rejected. The corrected game was approved and all 13 games carried through championship publication in the transaction. No live scores or rules changed.

## December 19 • Historical playoff scoring replay

Compared ESPN summaries, scoring drives and Core scoring participants against NFL gamebooks for LAC at NE (401772978), SF at SEA (401772984), and SEA vs NE (401772988). Source inputs were projected to the fields needed for scoring and yardage. Non-scoring Core plays were represented by their non-scoring flag. Replay with tests/playoff-history.mjs in the file's documented argument order. The generated SQL creates a practice rule set and always rolls back.

The scorer recognizes kickoff and interception returns, checks a failed conversion against the score and Core evidence, and allows an approved playoff schedule on Saturday. The approval must come from a trusted schedule. The regular-season path still enforces Sunday eligibility. All 23 scoring plays reconciled, 12 yardage values matched and 39 event credits yielded the expected 20 player/team totals using the OB event rules. Individual returns and defense credits are separate. No yardage bonus assumed. Cached review matched the direct preview.

Development only. The live job and admin UI still need to supply the approved playoff schedule. Verify actual contest rosters and inactive players, confirm scoring policies and test other unusual scoring plays before releasing. No score publication or Edge Function deployment.

## December 19 • Playoff scoring dashboard and service

OB postseason-nfl-retrieval deployment 7 retains response format 4. All 19 files matched and an unauthenticated request returned 401. The approved matchup, published roster and required player IDs come from the administrator RPC. The service reads the ESPN summary and Core plays and checks the January/February playoff schedule. Missing participants, mismatched seasons and incomplete evidence block import. Manual yards stay blank until checked. Each reviewed import needs a reason, and owner approval remains separate from publication.

In Postseason, select the season and approved game, then Retrieve NFL statistics for review. Compare the events to the gamebook and fill verified missing yards. Enter the source in the review reason and import. Preview game points, review named players and defenses, enter an approval reason and approve. To correct an approved game, enter a reason under Reopen approved game. Select a player under Correct player yardage, check the saved values and supply corrections, source and reason. Preview and approve again. Reopening uses the current points snapshot and corrections check the original yardage record.

tests/playoff-service.mjs uses the playoff-history inputs and OB_SAMPLE for a temporary dashboard response. All three game replays reached client review and incomplete play pages blocked import. tests/playoff-dashboard.py exercised the bundled UI with mock requests at 390 and 1366 pixels including missing value rejection, import, approval, reopening and a change from 50 to 75 yards. The 88 suites passed. Separate database rollback verified 13 games through championship with correction safeguards. Authenticated live acceptance with real approved game rosters is pending. No actual results were changed.

## December 19 • Missing yardage and published playoff results

The scoring review groups missing fields by player with existing values alongside, drafted players first, progress and an unresolved-only filter. After gamebook verification, the organizer can confirm blanks as zero for players with at least one reported yardage value. Rows with all three fields missing remain manual. Undo restores only untouched bulk fills. The import still requires a source in the review reason, explicit confirmation and separate approval. Mocked admin tests at 390 and 1366 passed for protected blanks, undo, retained manual edits and the entire scoring workflow.

The preview results page supports results.html?view=postseason. Select a season, then standings, game scores or drafted rosters. The postseason_boards RPC returns only previously released snapshots for active or archived seasons with published rosters. A single request reads all parts consistently. No change to production GitHub Pages or Jotform.

Anonymous API returned 200 with no published seasons. The rollback covered hidden draft, roster-only, intermediate and championship releases. The captured synthetic snapshot passed at 360 and 1366 pixels with 90 picks, 13 games, 130 participant scores, year switching, error recovery and regular-season navigation. Existing boards tests and 88 suites passed. No real results published.

## December 19 • Original OB letter and administrator walkthrough

Source IMG_8372.jpeg, the original playoff letter. The fixed slot repeats every round. Each of the ten website participants gets 1 QB, 2 RB, 3 WR, 1 TE, 1 K and 1 DST. Points accumulate through the Super Bowl. Apply regular scoring plays and add passing yards divided by 20 and rushing and receiving yards divided by 10. Keep fractions. Kicker and defense event scoring is unchanged. The weekly prediction is outside the playoff roster calculation. The original letter does not specify the standings direction for assigning slots or a first-place tie rule. The owner must review slot assignments. Championship publication is blocked for an unresolved tie.

Postseason → Playoff walkthrough opens the embedded guide. Its shortcuts only move focus. Choose the season, verify final qualification and lock it, initialize the draft, approve the correct event table and fractional yardage, and confirm seeding. Verify all 14 rosters including byes and lock the pool. Set Eastern dates, review fixed order, verify ten contacts and check delivery configuration before any authorized invitations. Close after the deadline and receipt review. Simulate, review 90 unique picks, approve, create rosters and publish separately. Verify each game, import, approve and publish interim standings. Correct errors before publishing the championship. Verify the final standings and game snapshots before using the separate final publication control.

Tested 2026 website qualification and initialization in rollback. The synthetic fixed-order test uses the original letter's quarterback example (242/20 + 32/10 + 6 + 8 = 29.3) and a receiver (15/10 + 10 = 11.5). All 600 distance combinations, 4 fixed event types and 58 rule records checked. Kicker yardage excluded. A random correction target initially produced a championship tie and the database blocked publication. The test now selects a consistent QB by name so repeated corrections lead to the same scenario. Repeated 13-game rollback through final publication passed. No real contests changed.

At 390 and 1366 pixels all 15 navigation shortcuts, the scoring policy request, corrections, early championship and tie blocks, and publication order passed with simulated responses. Additional browser suites and 88 code suites passed. Real owner acceptance and activation remain pending.

## Super Bowl predictions and final standings · December 19, 2026

The 16-step walkthrough covers fixed picks 1 through 10 each round. Resolve shared regular-season finishes by reviewing the order within each tied group before approving it. Weekly ties are unchanged. The new predictions are independent of draft invitations. Do not collect them in the draft.

After both conference games are final, register and approve the scheduled Super Bowl game with its actual teams and check the Eastern kickoff. With the season active and rosters published, open Postseason → Review Super Bowl predictions. Verify both teams and the deadline. Generate and privately share one link at a time for all ten website qualifiers. Copy it before leaving the screen. Replacing an unused link invalidates it. Check outstanding submissions before kickoff. There are no automatic sends. The database stores only the hash of the link, and locks the first accepted pair. The owner sees submission status only.

After 13 approved games review standings, publish the game results and standings, then publish the championship. Equal points sort by smallest absolute error in combined final score including overtime, then smallest absolute error in winning margin regardless of team, then approved regular-season slot. A missing pair ranks behind a submitted pair on tied points. The public projection contains no predictions or private links. Neither guesses nor draft order add points.

OB migration 20261220033031 and ob-super-bowl v2 use the restricted service RPC, existing entry limiter and preview origin. The separate draft submission switch remains disabled. Build all five preview pages with tests/build-portal.py. Before any production release update the allowed origin, private link destination and deployment together. No real participant invitations or predictions were created. Rerun tests/super-bowl-rollback.sql only as a complete transaction. The historical clock and tied game totals inside that test are synthetic. Browser acceptance uses mocked requests. Hosted check used an invalid invitation only.

## Full ten-participant postseason rehearsal · December 19, 2026

Two OB database runs produced identical rosters, game scores and final standings. The fixture starts with ten simulated qualifiers in a locked snapshot. It initializes the draft through the owner function, approves 14 teams, verifies the bulk pool and opens the ranking window. The same ten simulated private invitation claims carry through distinct rankings, ten receipts, close, fixed draft, roster publication, scoring and championship. Delivery acknowledgments are simulated within the transaction. No outbound mail or live activation is involved.

The rehearsal corrects the first game, checks early publication rejection and publishes standings at 1, 6, 10, 12 and 13 games. All ten submit private predictions after the conference finals. The simulated Super Bowl ends 27–24. The title follows the final standings release and blocks a subsequent correction. The anonymous board was checked for private fields. Participant 6 won with 244.10. The separate super-bowl-rollback.sql fixture covers tied totals and a missed deadline.

To repeat, run python tests/postseason-rehearsal.py and submit the complete emitted SQL as ONE rollback transaction in the isolated OB test window. It temporarily simulates the historical kickoff clock. Never execute fragments or commit. Save only the returned anonymous board object to a temporary JSON file. Run python tests/postseason-rehearsal.py /tmp/fullboard.json to recompute scores directly from synthetic game inputs and published rosters using integer twentieths. Set OB_BOARD to that file when running tests/postseason-boards.py against the built results page. No live participant records are needed.

Verified all 90 picks, 130 participant-game scores, 10 totals and both published ranking lists. The public snapshot rendered at 360 and 1366 pixels, and mocked owner and prediction controls passed at 390 and 1366 pixels. All 89 regression suites and the handler checks passed. After rollback the 2026 season remained draft with zero synthetic entrants, predictions or published rosters. Real email delivery, the enabled hosted submission path and owner acceptance are separate launch checks.

## Guided administrator practice · December 19, 2026

Open practice.html on the test portal. It is available without login from the login screen or the playoff walkthrough. Choose the 2025 practice season and use the nine steps. Enter a review reason each time one is requested. The gamebook exercise expects 15 rushing yards and a corrected total of 4.5. The last screen shows Participant 6 with 244.1 points. Start over or reload to clear the exercise.

The standalone page uses the actual Postseason controls with a local adapter, a synthetic qualification list and the anonymous practice-board.json from the December 19 full rehearsal. It cannot connect to the database or send emails. The full test build now emits six pages. Run tests/admin-practice.py after tests/build-portal.py with both output arguments. At 360 and 1366 pixels, all nine steps, cancellation, empty reason, incorrect yardage, correct yardage, title display and reset passed with zero external requests. The owner dashboard and results regression checks also passed. Keep the synthetic JSON separate from live results.

The exercise covers key approvals. It preloads the player pool, invitations, ranked submissions, game imports and Super Bowl predictions. Owner acceptance of the real portal, release communications and final production approval remain separate. The 2026 season was still draft with no locks, published rosters or predictions at this check.

## ESPN postseason yardage review · December 19, 2026

Select the season and approved ESPN game in Postseason. Use Open ESPN box score to inspect the source. For a previously approved game, reopen it first. Retrieve NFL statistics for review runs the existing authenticated game preview and then checks ESPN individual game reports for drafted players and players with box-score stats. The portal checks event, team, player and full-game split identifiers. It sends no portal credentials to ESPN. The secondary reads use four workers and a 12-second overall timeout. If a report is unavailable, review missing fields manually. These are two views from the same provider.

On the first import, use the suggested yardage buttons or verify conflicts with the gamebook. Suggested and disputed fields are excluded from bulk zero fill. Missing activity alone does not establish zero. Resolve every required field and confirm the import separately. For saved rows, compare the current values with the proposed changes. Approve ESPN correction applies the displayed player changes only, preserving any unsupported fields. Owner access, unapproved scoring, matching final scores, clean event reconciliation and a current row snapshot are required. Conflicting feeds require manual review. Preview game points again, approve and republish separately. The new read-only admin_postseason_yardage_review RPC returns the same saved rows as the individual record function in one request. Existing audited writes are unchanged.

Practice link practice.html#yardage opens the simulated Step 7 directly. Use 15 resolves the sample rushing error and shows 4.5 points in one click. Tested practice at 360 and 1366 pixels and the simulated owner dashboard at 390 and 1366 pixels. The parser was checked against two historical ESPN player-game responses. OB rollback checked bulk read parity, approvals, stale corrections and publication. All 90 local suites passed. Real in-season owner acceptance and inactive player verification remain open.

## Final owner-only live invitation and submission · December 19, 2026

The OB Gmail account received the new invitation from a manual processConfirmations run. Opening the exact emailed URL in the browser loaded the hosted draft. Submitted all 98 practice rankings and nine priorities, with RB first and Joe Burrow first at QB. The isolated database contained one record with these choices. Reopening returned the same receipt and zero ranking editors. A second manual run delivered the matching confirmation number to the owner. Both delivery outcomes were accepted. No recurring trigger was added.

The temporary test used a single authorized owner, copies of the current invitation, readback, submission and receipt routines, and isolated storage. This verifies Gmail, the hosted browser flow and the saved choices. It does not verify participant-specific deliverability, live contest foreign keys or unattended scheduling. Original source restored and compared for both functions. Gmail v7 returned disabled, preferences v9 returned 503 Draft unavailable, and the temporary schema and all six public test functions were removed. The 2026 season remained draft. Contest invitations, deliveries, submissions and receipt jobs all remained zero.

## Participant mobile draft controls · December 19, 2026

The draft toolbar includes Jump to, Find player and Undo. Search the whole pool by name, team abbreviation or position. Select a player, enter their new rank within that position, and choose Move player. Remaining choices keep their relative order. The position menus and up arrows still work. Undo reverses moves, including changes to roster priorities, in the current tab. Every change clears the final submission checkbox and refreshes the review. Closing the tab loses unsent edits. No storage, server or mail configuration changed.

tests/draft-finder.py passed at 320, 390 and 1366 pixels. Tested a no-match search, combined terms, invalid rank, moving a receiver to first and last, no duplication, two undos, review refresh, confirmation reset, keyboard dismissal and zero external requests during practice. tests/rank-session.py submitted a move from WR 40 to 1 through the local gateway with synthetic storage. Duplicate tabs, interrupted calls, retry, printable receipt and reopening passed. tests/practice-browser.py passed all 107 menus and navigation. 90 regression suites passed. No new real participant submissions or emails.

## Scheduled owner check and participant release candidate · December 19, 2026

The private OB Apps Script had zero triggers before testing. An isolated copy of the OB submission and receipt routines held one synthetic 98-player owner submission. The temporary sender could only claim receipts for the synthetic season and enforced the OB owner recipient. Invitation and weekly sends were off. Running startConfirmations installed one five-minute trigger. Without manually running processConfirmations, Google claimed and acknowledged the receipt at 11:24 PM Eastern. Exactly one message arrived in the OB inbox with the matching full confirmation ID. This proves scheduled owner receipt delivery. Invitation delivery was previously tested manually. External mailbox delivery and unattended invitation delivery are still unverified.

Restored the original Gmail source as v9, compared the deployed files, ran stopConfirmations and verified zero triggers. Removed the isolated schema and six temporary functions. Gmail status disabled, draft requests closed (503), 2026 season draft, zero contest invitations, deliveries, preferences and receipt jobs.

To stage the postseason pages, set ESBUILD and CHROMIUM and run from the development branch in a clean shell.

    export OB_POSTSEASON_BUILD="$(mktemp -d)"
    python tests/build-postseason.py "$OB_POSTSEASON_BUILD"
    python tests/postseason-launch.py "$OB_POSTSEASON_BUILD"
    python tests/rank-session.py

The proposed path is /ob-memorial/postseason/ under the existing GitHub Pages site. Only draft.html, results.html and super-bowl.html belong in that folder. The candidate links Home to ../, defaults to playoff standings and omits the preview label and weekly entry navigation. The public homepage, Jotform, Pages settings and active release destinations were not changed. All six preview pages and the existing public homepage returned 200. Staged checks used intercepted requests at 360 and 1366 pixels for public boards, ten rosters, prediction submission and replay. Synthetic private sessions passed normal, duplicate, offline, receipt print and reopen paths. No live draft or email activation is part of the build.

After explicit release authorization, check the destination branch for path collisions, add only the three pages and approved homepage links, then verify the hosted pages. Update the sender draft URL and the administrator Super Bowl link destination together before issuing private links. Verify participant contacts, final standings, season, approved NFL field, pool and Eastern window. Activate draft intake and scheduling only for an authorized release. Keep weekly delivery disabled. Stop scheduling after the authorized window and confirm no outstanding receipts.

### Homepage integration rehearsal

Use a fresh copy of the public main index.html as base.html in a private staging directory. Build the three participant pages under its postseason directory as described above. Run `python tests/postseason-home.py "$STAGING"` with CHROMIUM configured. The script inserts one card before Weekly Winners and writes index.html only after the weekly form and both navigation paths pass. Never publish base.html. The Week 15 source blob ed498f1718486b36b0c53d50b121582acd7d9586 passed at 320, 390 and 1366 pixels. Removing the card restores the original bytes. The anonymous postseason board returned no published years. No submissions or invitations are needed for this check.

### Public postseason pages published, intake closed

Main 5b067d9bc6ccee2e9f40bfeda90346f4ddf78811 added the homepage card and three pages under postseason/. GitHub Pages succeeded. The canonical homepage, draft.html, results.html and super-bowl.html each returned 200 and matched the staged bytes. Week 15 and Jotform remain in place. Preserve the card on weekly refreshes. The private prediction page requires a participant link. Administrator build 359f2aa5b9f976e7b9fae1f2849dd0b8f6e9f0d0 uses the public prediction destination. Mock private link and replay tests passed at 390 and 1366 px.

The sender source now records the public draft destination for a future release. Deployed Gmail v9 remains untouched with no destination configured and status disabled. The draft gateway returned 503 Draft unavailable. Zero invitation, delivery, receipt, preference and window records. Do not enable sending or submissions without separate approval. Before activation, verify the season and deadlines, approved participant contacts, draft order, player pool, rate limiter and sender deployment. Keep weekly Jotform independent.

### Official Postseason Rules

Public homepage commit be62e579bf5e8533445172e5cf6cae93a221473a adds a native, initially collapsed disclosure immediately below Official Rules. Keep it in weekly updates. The text follows the original playoff letter, fixed first-through-tenth order, fractional scoring and three approved tiebreakers. Historical prizes and dates are omitted. The regular rules, weekly entry and existing links are unchanged. For the original insertion only, run python tests/postseason-rules.py BEFORE.html AFTER.html from development with CHROMIUM set. The test checks exact preservation, screen fit, expansion and keyboard collapse at 320, 390 and 1366 px. The source fragment is tests/postseason-rules.html.

### December 20, 2026 • Postseason administrator readiness review

Decision — ready for setup and practice. Keep participant release closed. The 2026 season is draft. The single active owner is confirmed. All ten distinct participant addresses match the historical entries after merging Kam and Kameron. Matches do not establish inbox delivery. No qualification lock, draft policy, pool, games, ranking window, invitations, delivery rows, submissions, receipts or predictions were present.

The Gmail v10 sender now contains the reviewed invitation and public draft destination. All five deployed files matched source. The sender reported disabled and its ready route returned 503. Weekly mail, draft invitations and receipts remain off. The draft gateway returned 503 for an empty request. The published administrator and participant form hashes match the bundles. No mail sent. Use the form’s Eastern deadline because token expiry can extend past the ranking deadline.

All 90 local suites passed. Both mobile and desktop completed the isolated nine-step walkthrough, 90 picks, unpublished and published standings, and prediction replay. Five private-link sessions with 104 mock candidates covered duplicate, lost response, offline, receipt and reopen behavior. The mock sender tested interruption and quota recovery. No live administrator session or participant inbox delivery was tested in this review.

Before opening, use the Postseason walkthrough in the administrator portal.

1. Verify final standings for the ten, resolve tied slots, lock qualification, initialize and approve scoring. Check first through tenth each round.
2. Confirm all 14 NFL teams including both byes, six Wild Card matchups and kickoff times. Check available players and lock the pool. Minimum counts are 10 QB, 20 RB, 30 WR, 10 TE, 10 K and 10 DST.
3. Set an Eastern window that closes before kickoff with time to resolve missing entries. Review all ten addresses and approve the order separately. Do not queue invitations until separately authorized.
4. At authorized release, verify the dedicated OB_DRAFT_RATE_SECRET and gateway settings before opening. Match sender season and activation timestamp to the queue window. Verify remaining Gmail quota and scheduler, leave weekly mail off, then review delivery status before any retry. Never treat an uncertain send as a confirmed failure.
5. Confirm ten receipts, close the elapsed window, simulate and review 90 unique picks before approving permanent rosters. Publish separately. Review scoring exceptions each round. Once both Super Bowl teams are known, distribute private prediction links before kickoff. Verify 13 approved games and resolve ties before final publication.

### December 20 • Four-person family draft development

Separate folder ob-family. Only family-practice.html was published to ob-admin-preview (22aae60). HTTP 200 and matching local bytes confirmed. Practice runs locally with no network calls, uses synthetic points and puts the tester first. No family identities are embedded. Family-admin and family participant builds are staged only. No family tables installed. Official contest untouched.

The owner selects four distinct display names in draft order and enters an Eastern deadline. Fixed order each round is provisional. The family contest reads the locked pool and approved game points. It keeps private links, 36 selections and standings separate. Only release after owner review. Equal scores currently share rank. No automatic mail or separate tiebreaker. Check real game coverage for family-only picks and agree on rules and cutoff before enabling. The private link remains valid for checking the board, so replace any disclosed links.

From dev with ESBUILD and CHROMIUM set, run python ob-family/build.py in the form below. Install @electric-sql/pglite locally or set PGLITE to its absolute dist/index.js path.

    python ob-family/build.py /tmp/family
    node ob-family/test.mjs
    python ob-family/browser.py /tmp/family

The browser test runs the SQL against local fixture data at 360 and 1366 px. Owner setup, four private submissions, release and reopening passed. Database tests include expired forms, replaced links, invalid rankings, different slot priorities, duplicate protection, private release, scoring and correction. Live database compatibility and the real deployment remain pending.

### December 20 • Family database deployed closed

Migration 20261220055242_isolated_family_draft_closed installed in the dedicated OB project. This supersedes the staged database note above. Family page and administrator builds remain staged. Both family tables have row-level security and no direct participant access. Owner actions to open, issue a link, close or publish require a separately authorized per-season release. Form execution is also revoked from participant roles. The owner cannot switch release on through the portal. No live family contest exists.

The complete ob-family/rollback.sql transaction used a synthetic season and 90 candidates. It confirmed the default lock, four unique receipts, repeat protection, 36 unique picks, private review and 12.35 points for a simulated player. No participant permissions were granted. The rehearsal rolled back. A separate isolated copy processed eight requests and saved four rows with four matching receipt pairs. Pair timings did not overlap. Temporary schema removal confirmed. A local Unix socket was unavailable for the concurrent runner, so overlapping PostgreSQL writes remain unverified. On a socket-enabled machine with pg, initdb and pg_ctl available, node ob-family/concurrent.mjs checks that all eight wait before releasing locks. It only uses a disposable local database.

The local database and browser tests passed again at 360 and 1366 px. Anonymous form calls and non-owner administration were denied in the deployed database. Final checks showed zero family contests and entries, official season draft, no invitations or preferences, Gmail disabled and draft gateway 503. Real playoff scoring coverage, private UI release, order and tiebreaks remain separate decisions.

### December 20 • Family owner controls and championship

Migration 20261220060023 and preview c408ff49. The two preview pages family-admin.html and family.html returned 200 and matched the staged bytes. In the family admin preview, sign in as owner, select Postseason, select the season, expand Private family draft and click Review family draft. The current season reports no locked pool and no release. Once the pool is locked, enter four names manually in final family standings order and save an Eastern deadline. First through fourth repeats each round. Opening, issuing private links and submitting remain disabled. No family names are embedded in the preview. Do not activate without separate approval.

After activation and private roster publication, participants reopen their own links for predictions. The shared matchup check requires published official rosters, two confirmed conference winners, an approved matchup, an active season and an upcoming scheduled kickoff. No cross-contest predictions are shared. Owner sees completion by slot. After all 13 approved games and a final Super Bowl result, sort by fantasy points, closest total, closest margin and then earlier slot. Missing guesses lose to submitted ones on equal points. Current family standings follow approved corrections.

Local 360 and 1366 tests covered the owner controls, prediction validation, save, reopen and count. Run ob-family/rollback.sql as one transaction only. Live database rehearsal with a temporary 2027 fixture passed 36 picks, four entries, 13 games, three tiebreakers and late rejection. The form remained revoked throughout. No test contest or entry persisted. Simultaneous overlapping writes and family-only player coverage in the live scoring feed remain to verify.

### December 20 • Family scoring coverage and concurrent entries

Migration 20261220060634 combines official picks and released, published family picks only for scoring requirements and approval. The helper returns unique candidate IDs. No family participant names, order or private rankings appear in official rosters. Publish both sets of rosters before reviewing the first game. Run python ob-family/coverage.py to generate a single rollback transaction for a historical synthetic game. The test passed against the installed functions. A family-only QB was required after publication. Missing data blocked both import and approval. With 242 passing yards, 32 rushing yards and a one-yard rushing TD, the family team earned 23.3. Putting the same player on an official team then gave each team exactly 23.3. The 13-game rollback also passed.

In an isolated private schema, eight PostgreSQL workers ran the deployed inner form logic against synthetic data for four slots. Each competing request used the opposite position order. All four duplicate pairs overlapped by server timestamps inside the transaction, with the first writer holding the lock for an extra 1.3 seconds. Eight completions, no errors, four distinct receipts and four saved entries. Each pair received the same receipt. All eight one-time jobs were removed and the temporary schema was dropped. This verifies database contention independently of live Web requests. The anonymous endpoint and sender remain closed.

## Week 15 private score review · December 21, 2026

The existing Jotform contest uses the December 20 Sunday slate in ob-public-entry/practice.mjs. The Week 15 player scores tab renders a frozen review copy via admin_weekly_score_preview. Migration 20261221051916 creates the private storage and administrator read path. The report is loaded separately and excluded from public code. No active season, entry window, invitations or publication are required. This review does not import entries, approve results or update standings.

The initial report reconciled 93 ESPN scoring plays to 12 final scores and checked individual TD, FG and PAT counts against box scores. Count an extra point once per score change, including the repeated Giants kick annotation. Review conversions separately. Use regular season scoring. Recheck ESPN for changes before scoring Jotform entries. The report does not refresh automatically.

To test, build the preview with tests/build-portal.py and run tests/weekly-player-review.py against the output directory with a private report.json fixture containing groups, games and plays. Mobile and desktop checks passed. The hosted preview at c183cdd6 matched the tested build.
