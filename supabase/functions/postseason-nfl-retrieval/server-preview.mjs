import {automaticPreview} from './espn-assignments.mjs';
import {extractYardage} from './yardage.mjs';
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

// Only the authenticated requirements RPC supplies the approved matchup and roster.
export function playoffPreview(r,payload,page){
 const expected={external_game_id:r.external_game_id,home:r.home_team,away:r.away_team,kickoff_at:new Date(r.kickoff).toISOString()};
 const date=new Date(expected.kickoff_at);
 if(date.getUTCMonth()>1)throw Error('Check playoff date');
 const approved={...expected,year:date.getUTCFullYear()-1,round:r.round};
 if(!r.rosters_published||r.scoring_approved!==false||r.external_source!=='espn'||!r.roster.length||
    r.roster.some(x=>x.external_source!=='espn'))throw Error('Check roster');
 const roster=r.roster.map(x=>({external_id:x.external_player_id,player_id:x.player_id,team:x.team}));
 const mapped=new Map(roster.map(x=>[x.external_id,x]));
 const ids=new Set(roster.map(x=>x.player_id));
 if(ids.size!==roster.length||mapped.size!==roster.length||!Array.isArray(r.required_players)||
    new Set(r.required_players).size!==r.required_players.length||r.required_players.some(id=>!ids.has(id)))throw Error('Missing drafted player');
 const final=inspectSummary(payload,expected);
 if(final.home_score===final.away_score)throw Error('Tied playoff game');
 const scored=automaticPreview({payload,page,expected,roster},approved);
 const credits=scored.credits.map(c=>({...c,player_id:c.player_id===null?null:mapped.get(c.player_id).player_id}));
 // ESPN lists non-rostered players too. Only retain registered game players for yardage.
 const groups=payload.boxscore.players.map(t=>({...t,statistics:t.statistics.map(c=>
  ['passing','rushing','receiving'].includes(c.name)?{...c,athletes:c.athletes.filter(x=>mapped.has(x.athlete.id))}:c)}));
 const {rows,issues}=extractYardage({expected,roster,payload:{...payload,boxscore:{players:groups}}});
 const missing=rows.filter(x=>[x.passing,x.rushing,x.receiving].includes(null));
 const canReview=!issues.length;
 for(const row of missing)issues.push({player_id:row.player_id,reason:'Verify missing yardage'});
 const {home,away,home_score,away_score}=final;
 return {final:{home,away,home_score,away_score},credits,yardage:rows,issues,requiredPlayerCount:r.required_players.length,
  readyForReview:canReview,complete:!issues.length,requiresHumanReview:true,readyForImport:false};
}
