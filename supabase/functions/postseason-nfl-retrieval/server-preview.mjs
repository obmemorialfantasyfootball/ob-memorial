import {verifyCompleteness} from './completeness.mjs';
import {inspectSummary} from './espn-summary.mjs';
export function serverPreview(requirements,payload){
 const r=requirements;
 if(!r||r.external_source!=='espn'||!r.rosters_published||r.scoring_approved||!Array.isArray(r.roster)||!r.roster.length||r.roster.some(p=>p.external_source!=='espn'))throw Error('Approved ESPN roster required');
 const expected={external_game_id:r.external_game_id,home:r.home_team,away:r.away_team,kickoff_at:r.kickoff};
 const roster=r.roster.map(p=>({external_id:p.external_player_id,player_id:p.player_id,team:p.team}));
 const final=inspectSummary(payload,expected);
 const preview=verifyCompleteness({expected,payload,roster,evidence:[]},{...expected,round:r.round},r.required_players);
 return {...preview,final:{home:final.home,away:final.away,home_score:final.home_score,away_score:final.away_score},readyForImport:false,requiresHumanReview:true};
}
