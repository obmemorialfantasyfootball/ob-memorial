import {normalizeScoringCredits} from './scoring.mjs';
import {lookupPlayers} from './mapping.mjs';
import {normalizePlayers} from './players.mjs';
import {canonicalTeam} from './teams.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export async function importReviewedScoring({rows,players=[],home,away,week,game,teamIds,rpc,enabled=false,reviewed=false}){
 if(enabled!==true||reviewed!==true||!uuid(week)||!uuid(game)||typeof rpc!=='function'||!(teamIds instanceof Map))throw Error('Reviewed scoring import required');
 const credits=normalizeScoringCredits(rows,home,away);
 if(credits.length>200)throw Error('Scoring batch exceeds 200 credits');
 const h=teamIds.get(canonicalTeam(home)),a=teamIds.get(canonicalTeam(away));
 if(!uuid(h)||!uuid(a)||h.toLowerCase()===a.toLowerCase())throw Error('Invalid team mapping');
 const required=new Set(credits.map(c=>c.player_id).filter(x=>x!==null));
 if(required.size&&(!Array.isArray(players)||!players.length))throw Error("Missing scoring player identity");
 const identities=required.size?normalizePlayers(players).filter(p=>required.has(p.external_id)):[];
 if(identities.length!==required.size)throw Error('Missing scoring player identity');
 const ids=required.size?await lookupPlayers({rows:identities,rpc,enabled}):new Map();
 const payload=credits.map(c=>({external_id:c.external_id,event:c.event_type,team_id:teamIds.get(c.team),player_id:c.player_id===null?null:ids.get(c.player_id),yards:c.yards}));
 const expected=new Map(payload.map(c=>[JSON.stringify([c.external_id,c.event]),true]));
 const uncertain=()=>Error('Uncertain scoring import outcome; review database before retry');
 let result;try{result=await rpc('admin_import_scoring_batch',{p_week:week,p_game:game,p_source:'espn',p_credits:payload});}catch{throw uncertain();}
 const d=result?.data;if(result?.error||d?.processed!==payload.length||!Array.isArray(d.credits)||d.credits.length!==payload.length)throw uncertain();
 const used=new Set();for(const c of d.credits){if(!c||!uuid(c.event_id)||used.has(c.event_id.toLowerCase())||!expected.delete(JSON.stringify([c.external_id,c.event])))throw uncertain();used.add(c.event_id.toLowerCase());}
 return d;
}
