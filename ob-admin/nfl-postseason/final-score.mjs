import {canonicalTeam} from './teams.mjs';
import {parseScoreboard} from './espn.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const score=v=>{if(typeof v==='string'&&/^\d{1,3}$/.test(v))v=Number(v);if(!Number.isSafeInteger(v)||v<0||v>999)throw Error('Invalid final score');return v;};
export function parseFinalScore(payload,expected){
 if(!expected||typeof expected.external_game_id!=='string'||!expected.external_game_id.trim())throw Error('Expected game required');
 const rows=parseScoreboard(payload);const matches=rows.filter(r=>r.external_game_id===expected.external_game_id);if(matches.length!==1)throw Error('Game not uniquely identified');
 const r=matches[0];if(r.home!==canonicalTeam(expected.home)||r.away!==canonicalTeam(expected.away)||r.kickoff_at!==expected.kickoff_at||!r.eligible)throw Error('Game identity or eligibility mismatch');
 const e=payload.events.find(e=>e.id===expected.external_game_id),c=e.competitions[0],s=c.status?.type??e.status?.type;
 if(s?.completed!==true||s.state!=='post'||s.name!=='STATUS_FINAL')throw Error('Game not confirmed final');
 return {...r,home_score:score(c.competitors.find(x=>x.homeAway==='home').score),away_score:score(c.competitors.find(x=>x.homeAway==='away').score)};
}
export function shutoutCredits(final){
 const h=score(final.home_score),a=score(final.away_score),home=canonicalTeam(final.home),away=canonicalTeam(final.away);if(home===away||h+a===0)throw Error('Ambiguous shutout result');
 return a===0?[{play_id:'final-shutout',event_type:'shutout',team:home}]:h===0?[{play_id:'final-shutout',event_type:'shutout',team:away}]:[];
}
export async function importReviewedFinalScore({payload,expected,week,game,rpc,enabled=false,reviewed=false,reason}){
 if(enabled!==true||reviewed!==true||!uuid(week)||!uuid(game)||typeof rpc!=='function'||typeof reason!=='string'||!reason.trim()||reason.trim().length>1000)throw Error('Reviewed final score import required');
 const final=parseFinalScore(payload,expected);const credits=shutoutCredits(final);
 let result;try{result=await rpc('admin_record_final_game_score',{p_week:week,p_game:game,p_home:final.home_score,p_away:final.away_score,p_reason:reason.trim()});}catch{throw Error('Uncertain final score import; review database before retry');}
 if(!result||result.error||result.data!==null)throw Error('Uncertain final score import; review database before retry');
 return {final,proposedShutoutCredits:credits};
}
