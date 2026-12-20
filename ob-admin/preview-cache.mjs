const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export async function cachedPreview(rpc,key,game){
 const row=await rpc('admin_nfl_preview',{p_key:key}).catch(()=>null);
 const t=row?.target;
 if(!row?.data||row.error||!Number.isFinite(Date.parse(row.refreshed)))return null;
 if(game){
  if(t?.kind!=='roster'||t.game!==game.id||t.home!==game.home||t.away!==game.away||t.year!==game.year||
    Date.parse(t.kickoff)!==Date.parse(game.kickoff)||row.data.rosters?.length!==2||
    row.data.rosters.some(r=>r.year!==game.year||!Array.isArray(r.players)||!r.players.length))return null;
 }else if(t?.kind!=='schedule'||'schedule:'+t.date!==key||t.date!==row.data.date)return null;
 return {data:row.data,stamp:'ESPN preview from '+eastern.format(new Date(row.refreshed))+'. '};
}

export function refreshPanel({panel,rpc,current}){
 const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
 const box=el('section'),heading=el('h2','Sunday previews'),status=el('p'),changes=el('div'),details=el('details'),check=el('button','Refresh status');
 box.className='nfl-refresh';
 status.setAttribute('role','status');changes.setAttribute('role','alert');
 box.append(heading,status,changes,details,check);panel.append(box);
 check.onclick=async()=>{
  check.disabled=true;
  try{
   const info=await rpc('admin_nfl_refresh_status',{});
   if(!current())return;
   if(!Array.isArray(info?.items)||!Array.isArray(info.changes))throw Error();
   box.hidden=!info.items.length;
   const ready=info.items.filter(x=>x.state==='ready').length;
   const failed=info.items.filter(x=>['overdue','failed'].includes(x.state));
   heading.textContent='Sunday previews · '+info.date;
   status.textContent=ready+' of '+info.items.length+' ready for review. Saved games and assignments only change after you approve an import.';
   changes.replaceChildren();
   for(const x of info.changes)changes.append(el('p',x.label+' · '+x.reason+'. Check NFL games before building the sheet.'));
   for(const x of failed)changes.append(el('p',x.name+' · Refresh '+x.state+'. Use the latest lookup below or wait for the automatic retry.'));
   details.replaceChildren(el('summary','Refresh times and pending matchups'));
   for(const x of info.items)details.append(el('p',x.name+' · '+x.state+(x.refreshed?' · Last success '+eastern.format(new Date(x.refreshed)) :'')));
  }catch{
   if(!current())return;
   details.replaceChildren();changes.replaceChildren();
   status.textContent='Refresh status unavailable. Manual lookups are still available.';
  }finally{check.disabled=false}
 };
 check.onclick();
}
