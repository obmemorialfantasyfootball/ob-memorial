import {canonicalTeam} from './teams.mjs';
// Provider-neutral schedule staging; no database writes.
const eastern = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function normalizeSchedule(rows){
 if(!Array.isArray(rows)) throw Error('Expected schedule array');
 if(rows.length>500) throw Error('Too many games');
 const ids=new Set();
 return rows.map(r=>{
 if(!r || typeof r.id!=='string'||!r.id.trim()||ids.has(r.id)) throw Error('Invalid or duplicate game ID');
 ids.add(r.id);
 const home=canonicalTeam(r.home),away=canonicalTeam(r.away); if(home===away) throw Error('Invalid teams');
 if(typeof r.kickoff!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(r.kickoff)||!Number.isFinite(Date.parse(r.kickoff))) throw Error('Invalid kickoff');
 const [y,m,d]=r.kickoff.slice(0,10).split('-').map(Number); const calendar=new Date(Date.UTC(y,m-1,d)); if(calendar.getUTCFullYear()!==y||calendar.getUTCMonth()!==m-1||calendar.getUTCDate()!==d||Number(r.kickoff.slice(11,13))>23) throw Error('Invalid calendar date');
 const p=Object.fromEntries(eastern.formatToParts(new Date(r.kickoff)).map(x=>[x.type,x.value]));
 return {external_game_id:r.id,home,away,kickoff_at:new Date(r.kickoff).toISOString(),slate_date:`${p.year}-${p.month}-${p.day}`,eligible:p.weekday==='Sun'&&Number(p.hour)>=13};
 });
}
export async function retrieveSchedule({url,fetcher=fetch,enabled=false}){
 if(!enabled) throw Error('Retrieval disabled');
 const u=new URL(url); if(u.protocol!=='https:'||u.username||u.password) throw Error('HTTPS required');
 const res=await fetcher(u,{signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!res.ok) throw Error('Schedule retrieval failed');
 const reader=res.body?.getReader(); if(!reader) throw Error('Missing response body');
 const chunks=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1048576){await reader.cancel();throw Error('Schedule response too large');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return normalizeSchedule(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
}
