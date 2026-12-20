import {proposeAssignments} from './structured-identification.mjs';
import {normalizeSchedule} from './schedule.mjs';
import {shutoutCredits} from './final-score.mjs';
import {normalizeScoringCredits} from './scoring.mjs';
// Read-only orchestration; never writes or claims approval.
export function previewGame(args){
 const {expected}=args;
 const [schedule]=normalizeSchedule([{id:expected.external_game_id,home:expected.home,away:expected.away,kickoff:expected.kickoff_at}]);
 if(!schedule.eligible)throw Error('Ineligible Sunday game');
 return previewApprovedGame(args);
}
function previewApprovedGame(args){
 const proposal=proposeAssignments(args);
 if(!proposal.readyForReview)return {...proposal,credits:[],readyForReview:false};
 const {summary,rows}=proposal.preview;
 try{
 const combined=[...rows,...shutoutCredits(summary)];
 const credits=combined.length?normalizeScoringCredits(combined,summary.home,summary.away):[];
 return {...proposal,final:summary,rows:combined,credits,readyForReview:true,requiresHumanReview:true};
 }catch(e){return {...proposal,issues:[...proposal.issues,{reason:e.message}],credits:[],readyForReview:false};}
}

// Approved schedule evidence must come from the administrator database, not the provider.
export function checkApprovedGame(args,approved){
 const e=args.expected;
 if(!approved || !['wild_card','divisional','conference','super_bowl'].includes(approved.round) || approved.external_game_id!==e.external_game_id || approved.home!==e.home || approved.away!==e.away || !Number.isFinite(Date.parse(e.kickoff_at)) || Date.parse(approved.kickoff_at)!==Date.parse(e.kickoff_at))throw Error('Approved playoff game required');
}
export function previewPostseasonGame(args,approved){
 checkApprovedGame(args,approved);
 return previewApprovedGame(args);
}
