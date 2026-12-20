import {automaticPreview,retrievePlayPage} from '../supabase/functions/postseason-nfl-retrieval/espn-assignments.mjs';
import {retrieveSummary} from '../supabase/functions/postseason-nfl-retrieval/espn-summary.mjs';
import {reviewedGame} from '../supabase/functions/postseason-nfl-retrieval/reviewed-game.mjs';
import {canonicalTeam} from './teams.mjs';

export function boxPlayers(payload){
 return payload.boxscore.players.flatMap(t=>[...new Map(t.statistics.flatMap(s=>s.athletes.map(a=>[a.athlete.id,{team:canonicalTeam(t.team.abbreviation),external_id:a.athlete.id,name:a.athlete.displayName}]))).values()]);
}
export async function prepareScores(expected,fetcher=fetch,approved){
 const id=expected.external_game_id;
 const payload=await retrieveSummary({id,enabled:true,fetcher});
 if(payload.header?.season?.year!==expected.year)throw Error('Season mismatch');
 if(payload.header?.competitions?.[0]?.status?.type?.completed!==true)throw Error('Game not final');
 const page=await retrievePlayPage(id,fetcher),players=boxPlayers(payload);
 const {assignments,credits}=automaticPreview({expected,payload,page,roster:players},approved);
 const evidence={header:payload.header,scoringPlays:payload.scoringPlays,drives:{previous:payload.drives.previous.map(d=>({
  plays:d.plays.filter(p=>p.scoringPlay===true).map(({id,type,scoringType,pointAfterAttempt,statYardage,homeScore,awayScore})=>
   ({id,type,scoringType,pointAfterAttempt,statYardage,homeScore,awayScore,scoringPlay:true}))
 }))}};
 const data={evidence,assignments,players:players.filter(p=>credits.some(c=>c.player_id===p.external_id))};
 reviewScores(data,expected,players,approved);
 if(new TextEncoder().encode(JSON.stringify(data)).length>150000)throw Error('Evidence too large');
 return data;
}
export function reviewScores(data,expected,roster,approved){
 return reviewedGame({payload:data.evidence,assignments:data.assignments,expected,roster},approved);
}
