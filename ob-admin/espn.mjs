import {normalizeSchedule} from './schedule.mjs';
// Experimental ESPN scoreboard adapter; no live requests by default.
export function parseScoreboard(payload){
 if(!payload || !Array.isArray(payload.events)) throw Error('Missing scoreboard events');
 if(payload.events.length>500) throw Error('Too many games');
 return normalizeSchedule(payload.events.map(e=>{
 if(!e || !Array.isArray(e.competitions)||e.competitions.length!==1) throw Error('Invalid competition');
 const c=e.competitions[0]; if(!Array.isArray(c.competitors)||c.competitors.length!==2) throw Error('Invalid competitors');
 const h=c.competitors.filter(x=>x.homeAway==='home'),a=c.competitors.filter(x=>x.homeAway==='away');
 if(h.length!==1||a.length!==1) throw Error('Invalid home/away assignment');
 if(typeof e.date!=='string') throw Error('Missing kickoff');
 return {id:e.id,home:h[0].team?.abbreviation,away:a[0].team?.abbreviation,kickoff:e.date.replace(/T(\d\d:\d\d)Z$/,'T$1:00Z')};
 }));
}
export async function retrieveScoreboard({date,enabled=false,fetcher=fetch}){
 if(!enabled) throw Error('Retrieval disabled');
 if(typeof date!=='string'||!/^\d{8}$/.test(date)) throw Error('Invalid date');
 const iso=date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6,8); const d=new Date(iso+'T00:00:00Z'); if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==iso) throw Error('Invalid date');
 const url='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='+date;
 // Bound the response before parsing.
 const res=await fetcher(url,{signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!res.ok) throw Error('Scoreboard retrieval failed');
 const reader=res.body?.getReader();if(!reader)throw Error('Missing response body');let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1048576){await reader.cancel();throw Error('Scoreboard too large');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return parseScoreboard(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
}
