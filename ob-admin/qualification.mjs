export function qualificationState(preview,locked,active){
 const rows=locked?.candidates??preview.candidates;
 if(!Array.isArray(rows))throw Error('Qualification unavailable');
 if(locked)return {rows,message:'Qualification locked. These are the approved participants.'};
 if(!active)return {rows,message:'Only an active season can be approved.'};
 if(preview.unpublished_weeks>0)return {rows,message:'Regular weeks still unpublished · '+preview.unpublished_weeks};
 if(preview.cutoff_tie||rows.length>10)return {rows,message:'A tie crosses the 10-player cutoff. No participant has been removed. Qualification remains open.'};
 if(rows.length<10)return {rows,message:'Need '+(10-rows.length)+' more participants with published results.'};
 if(preview.status!=='preview_ready'||preview.unpublished_weeks!==0||preview.candidate_count!==10||
    new Set(rows.map(r=>r.participant_id)).size!==10||rows.some(r=>!r.participant_id||!r.participant_name||!Number.isFinite(r.total_points)))throw Error('Recheck qualification data.');
 return {rows,ready:true,message:'10 qualifying participants. Confirm the regular season is complete before locking.'};
}
export function qualificationTable(state){
 const el=(tag,t='')=>{const n=document.createElement(tag);n.textContent=t;return n};
 const wrap=el('section'),grid=el('div'),table=el('table');
 wrap.className='qualification';grid.className='weekly-table';
 wrap.append(el('h3','Postseason qualification'),el('p',state.message),grid);
 if(!state.rows.length)return wrap;
 grid.append(table);
 const head=table.insertRow();
 for(const title of ['Rank','Participant','Weeks','Picks','Bonus','Total'])head.append(el('th',title));
 for(const r of state.rows){
  const row=table.insertRow();
  for(const v of [r.provisional_rank,r.participant_name,r.weeks_played,r.pick_points,r.bonus_points,r.total_points])row.append(el('td',v));
 }
 return wrap;
}
