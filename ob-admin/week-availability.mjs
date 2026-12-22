export function weekAvailabilityPanel({panel,weeks,rpc,authorize,current}){
 if(!weeks.length)return;
 const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 const root=node('section'), select=node('select'), check=node('button','Check player availability'), status=node('p'), result=node('div');
 root.className='sheet-builder';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const label=node('label','Availability check — week');label.append(select);
 for(const w of [...weeks].sort((a,b)=>b.slate_date.localeCompare(a.slate_date)))select.add(new Option(w.name+' · '+w.slate_date,w.id));
 check.type='button';
 root.append(node('h3','Player availability'),node('p','Check the saved players and kickers against the latest ESPN status report. This review does not change the entry sheet; active is provisional until game-day inactives are announced.'),label,check,status,result);
 panel.append(root);
 let busy=false;
 function render(data){
  if(!Array.isArray(data.players))throw Error('Unexpected report');
  result.replaceChildren();
  const players=data.players,flagged=players.filter(p=>p.review);
  const format=d=>{const value=new Date(d);return d&&Number.isFinite(value.valueOf())?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Indiana/Indianapolis',timeZoneName:'short'}).format(value):'Not reported'};
  status.textContent=data.week+' · ESPN feed '+format(data.feed_time)+' · '+players.length+' players checked';
  result.append(node('p',players.filter(p=>!p.review).length+' active (provisional) · '+flagged.length+' need review · '+data.defenses+' team defenses excluded from individual injury checks.'));
  const toggle=node('button','Show all '+players.length+' players');toggle.type='button';
  const wrap=node('div');wrap.className='table-scroll';let all=false;
  const icons={'Active — provisional':'🟢',Questionable:'🟡',Doubtful:'🟠',Out:'🔴','Injured Reserve':'🔴',Suspended:'🔴'};
  function table(){
   wrap.replaceChildren();const rows=all?players:flagged;
   if(!rows.length){wrap.append(node('p','No players flagged by this feed. Final game-day availability still needs review.'));return}
   const t=node('table'), head=t.createTHead().insertRow();
   for(const name of ['Group / player','Team','Status','Latest report','Source'])head.append(node('th',name));
   const body=t.createTBody();
   for(const p of rows){
    const row=body.insertRow();
    row.insertCell().textContent=p.group+' · '+p.player;
    row.insertCell().textContent=p.team||'—';
    row.insertCell().textContent=(icons[p.status]||'⚪')+' '+p.status;
    const latest=row.insertCell();latest.append(node('span',format(p.updated)));if(p.feed_team&&p.feed_team!==p.team)latest.append(node('p','Feed team: '+p.feed_team));if(p.note)latest.append(node('p',p.note));
    const link=row.insertCell();if(typeof p.source==='string'&&/^https:\/\/www\.espn\.com\/nfl\/player\/_\/id\/[0-9]+$/.test(p.source)){const a=node('a','ESPN');a.href=p.source;a.target='_blank';a.rel='noopener noreferrer';link.append(a)}else link.textContent='Not verified';
   }
   wrap.append(t);
  }
  toggle.onclick=()=>{all=!all;toggle.textContent=all?'Show only players needing review':'Show all '+players.length+' players';table()};
  result.append(toggle,wrap);table();
 }
 select.onchange=()=>{status.textContent='';result.replaceChildren()};
 check.onclick=async()=>{
  if(busy||!current())return;
  busy=true;check.disabled=true;select.disabled=true;result.replaceChildren();status.textContent='Checking latest ESPN reports…';
  const week=select.value;
  const messages={inactive:'This week is no longer a draft or open week.',limited:'Lookup limit reached. Please try again in ten minutes.',expired:'The report expired. Run the check again.',failed:'ESPN did not return verified current status data. Try again in one minute.'};
  try{
   await authorize();if(!current())return;
   let data=await rpc('admin_week_availability',{p_week:week,p_refresh:true});
   for(let i=0;i<22&&data?.status==='pending';i++){
    if(!current())return;
    await new Promise(resolve=>setTimeout(resolve,1500));if(!current())return;
    data=await rpc('admin_week_availability',{p_week:week,p_refresh:false});
   }
   if(!current())return;
   if(data?.status==='ready')render(data);
   else status.textContent=messages[data?.status]||'Still waiting for ESPN. Use Check player availability again shortly.';
  }catch{if(current())status.textContent='Unable to verify player availability. No entry-sheet changes were made.'}
  finally{busy=false;check.disabled=false;select.disabled=false}
 };
}
