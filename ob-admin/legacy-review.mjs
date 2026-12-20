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
   const season=select.value;
   const contacts=await rpc('owner_legacy_contacts',{p_season:season});
   if(!current())return;
   if(!contacts||contacts.through_week!==through_week)throw Error();
   const {people,suggestions}=contacts;
   out.append(el('h4','Entry contacts · '+people.filter(p=>p.state==='Matched').length+' of '+people.length+' matched'),
    el('p','Matches use names and entry addresses. They do not verify email ownership.'));
   const box=el('div'),list=el('table');box.className='weekly-table';box.append(list);out.append(box);
   const labels=list.insertRow();
   for(const k of ['Participant','Last entry week','Email','Check'])labels.append(el('th',k));
   for(const p of people){
    const tr=list.insertRow();
    for(const v of [p.name,p.last_week??'—',p.contact??'—',p.state])tr.insertCell().textContent=v;
   }
   for(const pair of suggestions){
    const review=el('button','Review name match');review.type='button';
    const note=pair.source+' ('+pair.extra+') + '+pair.target+' ('+pair.existing+') = '+pair.total+' points';
    out.append(el('p',note),review);
    review.onclick=async()=>{
     if(!current()||button.disabled||select.value!==season||!out.contains(review))return;
     if(!confirm(note+'. Count these names as one person? This permanently links historical scores. No invitations will be sent.'))return;
     button.disabled=select.disabled=true;
     try{
      const access=await authorize();
      if(!current()||access.role!=='owner')return;
      await rpc('owner_confirm_legacy_name',{p_season:season,p_expected:contacts,p_pair:pair});
     }catch{
      if(current())out.textContent='Could not verify the link. Check historical scores again before retrying.';
      return;
     }finally{button.disabled=select.disabled=false}
     if(current())button.click();
    };
   }
  }catch{out.textContent='Could not load historical standings. Refresh Seasons to retry.'}
  finally{button.disabled=select.disabled=false}
 };
}
