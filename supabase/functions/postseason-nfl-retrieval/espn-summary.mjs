import {canonicalTeam} from './teams.mjs';
// Experimental adapter: only unambiguous structured fields are accepted.
export function inspectSummary(payload,expected){
 const h=payload?.header,c=h?.competitions;
 if(h?.id!==expected.external_game_id||!Array.isArray(c)||c.length!==1||c[0].id!==h.id)throw Error('Game identity mismatch');
 const g=c[0],s=g.status?.type;
 if(s?.completed!==true||s.state!=='post'||s.name!=='STATUS_FINAL')throw Error('Game not final');
 if(!Array.isArray(g.competitors)||g.competitors.length!==2)throw Error('Invalid competitors');
 const teams={};for(const side of ['home','away']){const matches=g.competitors.filter(t=>t.homeAway===side);if(matches.length!==1)throw Error('Invalid sides');const t=matches[0];if(canonicalTeam(t.team?.abbreviation)!==canonicalTeam(expected[side])||typeof t.team.id!=='string'||!/^\d+$/.test(t.team.id)||!/^\d{1,3}$/.test(String(t.score)))throw Error('Invalid team or score');teams[side]={id:t.team.id,code:canonicalTeam(t.team.abbreviation),score:Number(t.score)};}
 if(teams.home.id===teams.away.id||teams.home.code===teams.away.code)throw Error('Duplicate teams');
 if(!Number.isFinite(Date.parse(g.date))||Date.parse(g.date)!==Date.parse(expected.kickoff_at))throw Error('Kickoff mismatch');
 if(!Array.isArray(payload.scoringPlays)||payload.scoringPlays.length>200)throw Error('Invalid scoring plays');
 const seen=new Set(),plays=[],issues=[];
 for(const p of payload.scoringPlays){if(typeof p?.id!=='string'||!p.id.trim()||seen.has(p.id))throw Error('Invalid play identity');seen.add(p.id);const t=Object.values(teams).find(t=>t.id===p.team?.id);if(!t)throw Error('Unknown scoring team');
 // ESPN summary descriptions alone cannot reliably identify all credit recipients.
 // Preserve source evidence for review, never guess player IDs or distances.
 plays.push({id:p.id,team:t.code,type:typeof p.type?.text==='string'?p.type.text:null,text:typeof p.text==='string'?p.text.slice(0,1000):null});issues.push({play_id:p.id,reason:'Structured recipient and distance mapping required'});
 }
 return {home:teams.home.code,away:teams.away.code,home_score:teams.home.score,away_score:teams.away.score,plays,issues,readyForReview:false};
}
export async function retrieveSummary({id,enabled=false,fetcher=fetch}){
 if(enabled!==true||typeof id!=='string'||!/^\d{1,20}$/.test(id))throw Error('Retrieval disabled or invalid ID');
 const res=await fetcher('https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='+id,{redirect:'error',signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('Summary retrieval failed');const reader=res.body?.getReader();if(!reader)throw Error('Missing body');let size=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4194304){await reader.cancel();throw Error('Summary too large');}chunks.push(value);}}finally{reader.releaseLock();}const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
