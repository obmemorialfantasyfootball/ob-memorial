# NFL schedule staging V1
Node 18+; run `node test.mjs`. Provider-neutral normalized input array: id, home, away, kickoff (ISO timestamp with explicit offset). Retrieval is disabled by default. No live provider chosen, no credentials, no database writes. Eligibility is Sunday at or after 13:00 America/New_York; slate date is Eastern local date. Team abbreviations require authoritative mapping before import. Mock fetch tests only. Before production add provider-specific schema adapter, bounded response size, strict calendar validation, trusted host allowlist, reconciliation and database staging.

V2: canonical current 32-team mapping, explicit aliases, 500-game and 1 MiB limits, strict calendar validation. Historical franchise aliases intentionally unsupported. Provider responses simulated; no database writes. Run node test.mjs and node hardening-test.mjs.

## V3 experimental ESPN adapter
Run `node espn-test.mjs`. Uses a fixed ESPN scoreboard endpoint and synthetic fixtures. No live validation, service agreement, or provider selection is implied. Retrieval disabled by default; no database writes.

V4: importSchedule accepts an explicitly enabled, authenticated administrator RPC callback. No credentials, live calls or automatic imports. All schedule records are imported; contest eligibility remains separate. Run node import-test.mjs for mocked RPC tests.

V5: players.mjs validates normalized provider player records and game roster records. player-import.mjs exposes disabled-by-default authenticated RPC adapters for migrations 78 and 80. Roster imports require trusted provider-specific player UUID mappings and canonical team UUID mappings supplied by the caller. No live provider parser, mapping retrieval, browser integration, or deployment is included. Test with node players-test.mjs.

## V6 experimental roster parser
`parseTeamRoster` accepts synthetic ESPN-style grouped team roster payloads. Live schema and provider terms are unverified. Current team membership is not game-specific evidence. `prepareReviewedGameRoster` requires explicit review of separate game assignments; it does not verify their factual accuracy. No network retrieval or deployment added. Run `node espn-roster-test.mjs`.

## V7
Exact player lookup via migration 81 and explicitly reviewed roster import. Missing or conflicting identities block writes. Team UUIDs must still be supplied from trusted database records. Synthetic RPC tests only. Run node --test mapping-test.mjs.

V8: scoring.mjs normalizes reviewed structured credits only. No provider extraction, scoring calculation or database writes. Stable credit IDs distinguish player recipients; 100+ yard TDs require rule clarification. Field goal maximum 100 is a provisional input bound.

V9: Reviewed scoring import adapter. Mock RPC tests only; no live provider or database writes. Maximum 200 credits per batch.

V10: final-score.mjs validates reviewed final scoreboard data against expected game identity and Sunday eligibility, imports final score through existing RPC, and proposes (does not write) shutout credits. 0–0 requires manual review; score cap 999 is provisional. Mock fixtures only. Run node --test final-score-test.mjs.

V11: review.mjs combines reviewed structured credits with final-score-derived shutouts, rejects reserved IDs and credits for scoreless teams, and requires independent completeness review. No database writes. Synthetic provider fixtures only. Maximum 199 supplied credits reserves one batch slot for a shutout.

V12: structured scoring-play extraction and NFL score reconciliation. Synthetic adapter contract only; raw ESPN mapping not implemented. Review required; issues block readiness.

V13: Experimental ESPN summary retrieval and identity inspection. Raw plays are review evidence only; recipient mapping remains unimplemented. Synthetic fixtures, no live provider validation.

## V14
Reviewed recipient mapping binds source play evidence to roster IDs and reconciles NFL points. Manual mapping is required; no live ESPN schema validation or automatic identity inference.

## V15
Adds structured-identification.mjs, a conservative proposal adapter for explicit normalized role/ID evidence. This is not a verified raw ESPN participant schema. Human review is still required.

V16: Read-only game preview combines eligible schedule, structured evidence, reconciliation and shutout credits. Live ESPN retrieval attempt blocked by DNS; no live compatibility claim.

V17: postseason preview requires matching administrator-approved schedule evidence; no Sunday restriction. Read-only, no live provider verification.

V18: Experimental boxscore yardage extraction with exact roster mapping, signed yards, and explicit null for missing statistics. No automatic zero fill or database writes. Synthetic fixtures only.

V19: Combined read-only postseason scoring preview; missing yardage remains null, scoring recipient IDs mapped to database UUIDs. No automatic import or approval. Run node postseason-scoring-test.mjs.

## V20
Read-only completeness gate checks independently supplied required drafted player IDs, missing or incomplete yardage and tied playoff finals. No import authorization. Provider evidence and required roster list must still be obtained from trusted sources.

V22: server-preview.mjs adapts authoritative database requirements to the existing processor. No provider evidence inferred; no writes or deployment.
