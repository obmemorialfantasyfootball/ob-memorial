const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export function importArgs({season,game,result,teams,reason,reviewed}){
 const r=result?.requirements,p=result?.preview;
 if(!uuid(season)||!uuid(game)||r?.game_id!==game||r.external_source!=='espn'||r.rosters_published!==true||r.scoring_approved!==false||r.existing_event_count!==0||r.existing_yardage_count!==0||reviewed!==true||p?.complete!==true||p.issues?.length!==0||!p.final||typeof reason!=='string'||!reason.trim()||reason.trim().length>1000)throw Error('Complete clean reviewed game required');
 const {home_score:h,away_score:a}=p.final;
 if(![h,a].every(x=>Number.isInteger(x)&&x>=0&&x<=999)||h===a||p.final.home!==r.home_team||p.final.away!==r.away_team)throw Error('Invalid final score or teams');
 const ids=new Set(),roster=new Map(r.roster.map(x=>[x.player_id,x.team]));
 if(!Array.isArray(p.yardage)||p.yardage.length>200||!Array.isArray(p.credits)||p.credits.length>500)throw Error('Invalid batch');
 const yardage=p.yardage.map(x=>{if(!uuid(x.player_id)||!roster.has(x.player_id)||ids.has(x.player_id)||!['passing','rushing','receiving'].every(k=>Number.isInteger(x[k])&&Math.abs(x[k])<=999))throw Error('Invalid yardage');ids.add(x.player_id);return {player_id:x.player_id,passing:x.passing,rushing:x.rushing,receiving:x.receiving}});
 if(!r.required_players.every(x=>ids.has(x)))throw Error('Missing required player');
 const keys=new Set();const events=p.credits.map(c=>{const team_id=teams.find(t=>t.abbreviation===c.team)?.id;const key=JSON.stringify([c.external_id,c.event_type]);if(!uuid(team_id)||![r.home_team,r.away_team].includes(c.team)||typeof c.external_id!=='string'||!c.external_id.trim()||keys.has(key)||typeof c.event_type!=='string'||(c.player_id!==null&&(!uuid(c.player_id)||roster.get(c.player_id)!==c.team)))throw Error('Invalid scoring credit');keys.add(key);return {external_id:c.external_id,event_type:c.event_type,distance_yards:c.yards??null,player_id:c.player_id,team_id}});
 return {p_season:season,p_game:game,p_source:'espn',p_home:h,p_away:a,p_yardage:yardage,p_events:events,p_reason:reason.trim()};
}
export async function saveReviewed(rpc,args){const d=await rpc('admin_import_reviewed_postseason_scoring',args);if(d?.approved!==false||d.yardage_count!==args.p_yardage.length||d.event_count!==args.p_events.length)throw Error('Import outcome not confirmed');return d;}
