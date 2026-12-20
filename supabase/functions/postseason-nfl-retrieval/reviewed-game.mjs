import {inspectSummary} from './espn-summary.mjs';
import {reconcile} from './reconcile.mjs';
import {extractScoringPlays} from './extraction.mjs';
import {shutoutCredits} from './final-score.mjs';
import {normalizeScoringCredits} from './scoring.mjs';
import {checkApprovedGame} from './game-preview.mjs';
import {normalizeSchedule} from './schedule.mjs';

// Bind independently checked IDs to the original scoring play. No name guessing.
export function reviewedGame({payload,expected,roster,assignments},approved){
 const summary=inspectSummary(payload,expected);
 const [game]=normalizeSchedule([{id:expected.external_game_id,home:expected.home,away:expected.away,kickoff:expected.kickoff_at}]);
 if(approved){
  checkApprovedGame({expected},approved);
  if(payload.header.season?.type!==3||payload.header.season.year!==approved.year||!Number.isInteger(approved.year))throw Error('Playoff season mismatch');
 }else if(!game.eligible)throw Error('Outside weekly schedule');
 const check=reconcile(summary,payload);
 if(!check.reconciled)throw Error(check.issues.join(', '));
 const ids=new Map(roster.map(p=>[p.external_id,p.team]));
 const byPlay=new Map(assignments.map(a=>[a.id,a]));
 if(ids.size!==roster.length||byPlay.size!==assignments.length||byPlay.size!==check.events.length)throw Error('Check roster or play count');
 const plays=[];
 for(const e of check.events){
  const a=byPlay.get(e.id);
  if(!a||a.team!==e.team||a.description!==e.description||a.yards!==e.yards||a.points!==e.points)throw Error('Stale scoring review');
  const roles=({'Kickoff Return Touchdown':['return_td','returner'],'Interception Return Touchdown':['return_td','returner'],'Punt Return Touchdown':['return_td','returner'],'Passing Touchdown':['passing_td','passer','receiver'],'Rushing Touchdown':['rushing_td','rusher'],'Field Goal Good':['field_goal','kicker']})[e.type];
  if(!roles||e.conversion===2)throw Error('Manual play review required');
  const [kind,...keys]=roles,participants={};
  if(e.conversion===1)keys.push('pat');
  const values=keys.map(k=>a[k]);
  if(values.some(id=>typeof id!=='string'||!id.trim()||ids.get(id)!==e.team)||new Set(values).size!==values.length)throw Error('Check player assignments');
  for(const k of keys)if(k!=='pat')participants[k]=a[k];
  plays.push({id:e.id,team:e.team,kind,yards:e.yards,participants});
  if(e.conversion===1)plays.push({id:e.id+'-pat',team:e.team,kind:'extra_point',participants:{kicker:a.pat}});
 }
 const result=extractScoringPlays({...summary,plays});
 if(result.issues.length)throw Error('Scoring extraction incomplete');
 const rows=[...result.rows,...shutoutCredits(summary)];
 return {credits:normalizeScoringCredits(rows,summary.home,summary.away),totals:check.totals,requiresHumanReview:true,readyForImport:false};
}
