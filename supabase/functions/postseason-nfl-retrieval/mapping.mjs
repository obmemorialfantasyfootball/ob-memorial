import {normalizePlayers,normalizeRoster} from './players.mjs';
import {importRoster} from './player-import.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export async function lookupPlayers({rows,rpc,enabled=false,source='espn'}){
 if(enabled!==true||source!=='espn'||typeof rpc!=='function')throw Error('Lookup unavailable');
 const players=normalizePlayers(rows), expected=new Map(players.map(p=>[p.external_id,p])), ids=new Map(), used=new Set();
 const result=await rpc('admin_lookup_player_ids',{p_source:source,p_ids:[...expected.keys()]});
 if(result?.error||!Array.isArray(result?.data)||result.data.length!==expected.size)throw Error('Invalid lookup response');
 for(const row of result.data){const p=expected.get(row?.external_id);if(!p)throw Error('Unexpected lookup identifier');expected.delete(row.external_id);if(row.player_id===null)throw Error('Missing player mapping');if(!uuid(row.player_id)||used.has(row.player_id.toLowerCase()))throw Error('Invalid player mapping');if(row.name!==p.name||row.position!==p.position)throw Error('Player identity conflict');used.add(row.player_id.toLowerCase());ids.set(row.external_id,row.player_id.toLowerCase());}
 return ids;
}
export async function importReviewedRoster({rows,players,home,away,game,teamIds,rpc,enabled=false,reviewed=false}){
 if(enabled!==true||reviewed!==true||!uuid(game)||!(teamIds instanceof Map))throw Error('Reviewed import required');
 const roster=normalizeRoster(rows,home,away), byId=new Map(normalizePlayers(players).map(p=>[p.external_id,p]));
 const selected=roster.map(r=>{if(!byId.has(r.external_id)||!uuid(teamIds.get(r.team)))throw Error('Missing roster reference');return byId.get(r.external_id);});
 const playerIds=await lookupPlayers({rows:selected,rpc,enabled});
 return importRoster({rows:roster,home,away,game,teamIds,playerIds,rpc,enabled});
}
