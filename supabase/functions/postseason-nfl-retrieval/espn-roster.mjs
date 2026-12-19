import {canonicalTeam} from './teams.mjs';
import {clean,normalizePlayers,normalizeRoster} from './players.mjs';
// Experimental team roster response parser. Team roster is not proof of game participation.
export function parseTeamRoster(payload,expectedTeam){
 const team=canonicalTeam(expectedTeam);
 if(canonicalTeam(payload?.team?.abbreviation)!==team)throw Error('Team mismatch');
 if(!Array.isArray(payload.athletes)||!payload.athletes.length||payload.athletes.length>20)throw Error('Invalid roster groups');
 const rows=[];
 for(const group of payload.athletes){
  if(!Array.isArray(group?.items))throw Error('Invalid roster group');
  for(const athlete of group.items){
   if(rows.length>=200)throw Error('Team roster too large');
   rows.push({external_id:clean(athlete?.id,200),name:athlete?.fullName,position:athlete?.position?.abbreviation});
  }
 }
 return {team,players:normalizePlayers(rows)};
}
// Explicitly reviewed game assignments only; never infer them from current team rosters.
export function prepareReviewedGameRoster({home,away,assignments,reviewed=false}){
 if(reviewed!==true)throw Error('Game roster review required');
 return normalizeRoster(assignments,home,away);
}
