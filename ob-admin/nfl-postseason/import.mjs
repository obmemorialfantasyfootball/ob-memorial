import {normalizeSchedule} from './schedule.mjs';
export async function importSchedule({rows,season,source='espn',enabled=false,rpc}){
 if(!enabled) throw Error('Import disabled');
 if(typeof rpc!=='function'||typeof season!=='string'||!/^\w{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(season)||!/^[0-9a-f-]+$/i.test(season)) throw Error('Invalid import configuration');
 if(source!=='espn') throw Error('Unsupported source');
 if(!Array.isArray(rows)||rows.length===0||rows.length>500) throw Error('Invalid batch');
 const games=normalizeSchedule(rows.map(r=>({id:typeof r.external_game_id==='string'?r.external_game_id.trim():null,home:r.home,away:r.away,kickoff:r.kickoff_at}))).map(r=>({external_id:r.external_game_id,home:r.home,away:r.away,kickoff:r.kickoff_at}));
 if(games.some(g=>g.external_id.length>200)) throw Error('Invalid game identifier');
 const {data,error}=await rpc('admin_import_schedule_batch',{p_season:season,p_source:source,p_games:games});
 if(error) throw Error('Schedule import failed');
 const keys=['inserted','unchanged','conflicts'];
 if(!data||keys.some(k=>!Number.isInteger(data[k])||data[k]<0)||keys.reduce((n,k)=>n+data[k],0)!==games.length||!Array.isArray(data.games)||data.games.length!==games.length) throw Error('Uncertain import outcome; review database before retry');
 const ids=new Set(games.map(g=>g.external_id));const counts={inserted:0,unchanged:0,conflict:0};
 for(const g of data.games){if(!g||!ids.delete(g.external_id)||!Object.hasOwn(counts,g.status)||typeof g.game_id!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(g.game_id))throw Error('Uncertain import outcome; review database before retry');counts[g.status]++;}
 if(counts.inserted!==data.inserted||counts.unchanged!==data.unchanged||counts.conflict!==data.conflicts)throw Error('Uncertain import outcome; review database before retry');
 return data;
}
