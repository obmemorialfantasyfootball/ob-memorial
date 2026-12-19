import {clean} from './players.mjs';
import {canonicalTeam} from './teams.mjs';
const distance=new Set(['passing_td','rushing_td','receiving_td','return_td','defense_return_td','field_goal']);
const fixed=new Set(['extra_point','two_point_conversion','safety','shutout']);
const defense=new Set(['defense_return_td','safety','shutout']);
// Input is reviewed structured scoring credits, not raw provider play-by-play.
export function normalizeScoringCredits(rows,home,away){
 home=canonicalTeam(home);away=canonicalTeam(away);
 if(home===away||!Array.isArray(rows)||!rows.length||rows.length>500)throw Error('Invalid scoring batch');
 const seen=new Set();
 return rows.map(r=>{
 const play=clean(r?.play_id,100),event=clean(r?.event_type,40),team=canonicalTeam(r?.team);
 if(team!==home&&team!==away)throw Error('Nonparticipating team');
 if(!distance.has(event)&&!fixed.has(event))throw Error('Unknown scoring event');
 const yards=r.yards??null;
 if(distance.has(event)?(!Number.isSafeInteger(yards)||yards<0||yards>(event==='field_goal'?100:99)):yards!==null)throw Error('Invalid scoring distance');
 const player=defense.has(event)?null:clean(r.player_id,80);
 if(defense.has(event)&&r.player_id!=null)throw Error('Defense credit must not name player');
 const external_id=JSON.stringify([play,event,team,player]);
 if(external_id.length>200)throw Error('Credit identifier too long');
 if(seen.has(external_id))throw Error('Duplicate scoring credit');seen.add(external_id);
 return {external_id,event_type:event,team,player_id:player,yards};
 });
}
