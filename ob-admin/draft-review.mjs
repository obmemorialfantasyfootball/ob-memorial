const limits={QB:1,RB:2,WR:3,TE:1,K:1,DST:1};
const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
export function draftRosters(draft,entrants,pool){
 const invalid=()=>{throw Error('Draft incomplete or inconsistent. Check submissions and candidate eligibility before approval.')};
 if(draft.status!=='simulation_complete'||draft.assigned_count!==90||draft.picks?.length!==90||entrants.length!==10)invalid();
 const people=new Map(entrants.map(e=>[e.participant_id,e])),players=new Map(pool.map(p=>[p.id,p]));
 if(people.size!==10||players.size!==pool.length)invalid();
 const teams=new Map(),used=new Set(),order=[];
 let mode;
 for(const [i,pick] of draft.picks.entries()){
  const {round,turn,participant_id:id,candidate_id:key,position}=pick;
  const person=people.get(id),p=players.get(key);
  if(round!==1+Math.floor(i/10)||turn!==1+i%10||!id||!key||!person?.participant_name||person.submitted!==true||
     !p?.name||!p.team||p.position!==position||!Object.hasOwn(limits,position)||used.has(key)||
     (position!=='DST'&&p.verified!==true))invalid();
  if(round===1){
   if(teams.has(id))invalid();
   teams.set(id,{name:person.participant_name,picks:[]});order.push(id);
  }
  if(i===10)mode=id===order[0]?'Fixed':'Snake';
  if(id!==order[mode==='Snake'&&round%2===0?10-turn:turn-1])invalid();
  const team=teams.get(id);
  if(team.picks.filter(x=>x.position===position).length>=limits[position])invalid();
  used.add(key);team.picks.push({number:i+1,position,name:p.name,team:p.team});
 }
 return {mode,teams:[...teams.values()]};
}
export function renderRosters(draft,entrants,pool){
 const result=draftRosters(draft,entrants,pool),box=el('section');
 box.className='draft-review';
 box.append(el('h3',result.mode+' draft · 90 picks · 10 rosters'),el('p','Review all nine rounds for each participant. Approval saves the allocation privately. Roster publication is separate.'));
 result.teams.forEach((team,i)=>{
  const details=el('details'),grid=el('div'),table=el('table');
  grid.className='weekly-table';grid.append(table);
  details.append(el('summary',(i+1)+'. '+team.name+' · 9 picks'),grid);
  const head=table.insertRow();
  for(const h of ['Pick','Position','Selection','Team'])head.append(el('th',h));
  for(const p of team.picks){
   const row=table.insertRow();
   for(const v of [p.number,p.position,p.name,p.team])row.append(el('td',v));
  }
  details.open=i===0;box.append(details);
 });
 return box;
}
export function orderPicker({f,el:field,season,current,rpc,authorize}){
 const picks=el('div'),load=el('button','Load qualified participants'),progress=el('p');
 progress.setAttribute('role','status');load.type='button';field.hidden=true;
 let generation=0;
 const clear=()=>{generation++;picks.replaceChildren();field.value='';progress.textContent=''};
 season.addEventListener('change',clear);
 load.onclick=async()=>{
  clear();const n=generation,s=season.value;
  if(!s){progress.textContent='Choose a season first.';return}
  try{
   await authorize();if(!current()||n!==generation)return;
   const rows=await rpc('admin_postseason_submission_status',{p_season:s});
   if(!current()||n!==generation)return;
   if(rows.length!==10||new Set(rows.map(r=>r.participant_id)).size!==10){
    progress.textContent='Lock ten qualifiers before choosing the draft order.';return;
   }
   const choices=[];
   const sync=()=>{
    const values=choices.map(c=>c.value),taken=new Set(values.filter(Boolean));
    for(const c of choices)for(const opt of c.options)opt.disabled=!!opt.value&&opt.value!==c.value&&taken.has(opt.value);
    field.value=taken.size===10?values.join(','):'';
    progress.textContent=taken.size+' of 10 positions filled · '+rows.filter(r=>r.submitted).length+' rankings submitted';
   };
   for(let i=1;i<=10;i++){
    const label=el('label','Draft position '+i),c=el('select');
    c.required=true;c.setAttribute('aria-label','Draft position '+i);
    c.add(new Option('Choose participant',''));
    for(const r of rows)c.add(new Option(r.participant_name,r.participant_id));
    c.onchange=sync;choices.push(c);label.append(c);picks.append(label);
   }
   sync();
  }catch{if(n===generation)progress.textContent='Could not load qualifiers. Check the season and try again.'}
 };
 f.append(load,progress,picks);
}
