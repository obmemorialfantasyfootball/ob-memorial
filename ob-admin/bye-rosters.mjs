const messages={
 inactive:'Activate the season first.',
 schedule:'Approve the 14 playoff teams and six Wild Card games. Each conference needs six distinct teams playing and one team on a bye.',
 locked:'The draft pool is locked.',
 limited:'Roster lookup limit reached. Try again in ten minutes.',
 expired:'Roster review expired. Check bye teams again.',
 failed:'Could not verify both ESPN rosters for this season. Wait 30 seconds and try again.',
 pending:'Still waiting for ESPN. Check bye teams again shortly.'
};
export async function lookupByes(season,rpc,current,pause=()=>new Promise(resolve=>setTimeout(resolve,1250))){
 for(let i=0;i<12&&current();i++){
  if(i)await pause();
  if(!current())return;
  const data=await rpc('owner_bye_rosters',{p_season:season,p_fetch:i===0});
  if(!current())return;
  if(data.status==='pending')continue;
  if(data.status!=='ready')return {message:messages[data.status]||'Check the playoff schedule and try again.'};
  const clubs=[...new Set(data.rows.map(r=>r.team))].sort();
  if(clubs.length!==2||data.rows.some(r=>!r.external_id||!r.team||!r.requested||!['QB','RB','WR','TE','K'].includes(r.position)))throw Error('Invalid bye roster');
  return {rows:data.rows,message:'First-round byes · '+clubs.join(' and ')+' · '+data.rows.length+' players on active rosters'};
 }
 return {message:messages.pending};
}
