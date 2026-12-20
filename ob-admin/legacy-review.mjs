const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n};
export function legacyReview(panel,seasons,rpc,authorize,current){
 const root=el('section'),select=el('select'),button=el('button','Check historical scores'),out=el('div');
 root.className='legacy-review';
 button.type='button';select.setAttribute('aria-label','Historical season');
 for(const s of seasons)select.add(new Option(s.year+' · '+s.name,s.id));
 out.setAttribute('role','status');select.onchange=()=>out.replaceChildren();
 root.append(el('h3','Historical standings'),el('p','Compare published weekly scores with the season standings. This review does not qualify players or send invitations.'),select,button,out);
 panel.append(root);
 button.onclick=async()=>{
  if(!current()||button.disabled||!select.value)return;
  button.disabled=select.disabled=true;out.textContent='Checking scores…';
  try{
   const a=await authorize();if(!current()||a.role!=='owner')return;
   const data=await rpc('owner_legacy_review',{p_season:select.value});
   if(!current())return;
   if(!data){out.textContent='No historical scores staged for this season.';return}
   const {weeks,records,rows,through_week}=data;
   const issues=rows.filter(r=>!r.matched);
   out.replaceChildren(el('h4','Through Week '+through_week+' · '+weeks+' weeks · '+records+' scores'),
    el('p',data.matched?'All published totals match.':issues.length+' names need review. Check missing weeks or different spellings before using these totals.'));
   const wrap=el('div'),table=el('table');wrap.className='weekly-table';wrap.append(table);out.append(wrap);
   const head=table.insertRow();
   for(const k of ['Participant','Weeks','Calculated','Published','Check'])head.append(el('th',k));
   for(const row of [...issues,...rows.filter(r=>r.matched)]){
    const tr=table.insertRow(),details=el('details');
    details.append(el('summary',row.name));
    for(const g of row.games||[])details.append(el('p','Week '+g.week+' · '+g.points+' pts'+(g.name!==row.name?' · '+g.name:'')));
    if(!row.games)details.append(el('p','No weekly scores under this name.'));
    tr.insertCell().append(details);
    for(const v of [row.played??0,row.calculated??'—',row.published??'—',row.matched?'Match':'Review'])tr.insertCell().textContent=v;
   }
  }catch{out.textContent='Could not load historical standings. Refresh Seasons to retry.'}
  finally{button.disabled=select.disabled=false}
 };
}
