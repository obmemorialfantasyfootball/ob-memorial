const el=(tag,t='')=>{const n=document.createElement(tag);n.textContent=t;return n};
const button=(title,action)=>{const b=el('button',title);b.type='button';b.onclick=action;return b};
const stamp=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const gates={
 preview:'Practice only. Qualification is unlocked. Changes here are not saved.',
 roster:'Check the active season and ten locked participants.',
 pool:'Lock the player pool before issuing invitations.',
 window:'Schedule rankings before issuing invitations.',
 closed:'The ranking window has closed.',
 early:'Return within 14 days of the ranking deadline to prepare invitations.',
 none:'No new invitations available. Review existing links individually under Invitation email delivery.',
 ready:'Only people with a valid address and no prior link, delivery or submission can be selected.'
};
export function initialOrder(people,reverse=false){
 if(people.length!==10||new Set(people.map(p=>p.participant_id)).size!==10||people.some(p=>!p.participant_id||!p.participant_name))throw Error('Check qualifiers');
 const list=[...people].sort((a,b)=>(a.standing??99)-(b.standing??99));
 return reverse?list.reverse():list;
}
export function turns(slot,mode){
 if(!Number.isInteger(slot)||slot<1||slot>10||!['snake','fixed'].includes(mode))throw Error('Check order');
 return Array.from({length:9},(_,i)=>10*i+(i%2&&mode==='snake'?11-slot:slot));
}
export function canInvite(r){return r.state==='New'&&!!r.contact}
export function renderDraftGroup({panel,season,authorize,rpc,current,invalidate}){
 const root=el('section'),open=button('Review draft order and invitations',()=>refresh()),status=el('p'),view=el('div');
 root.className='draft-group';status.setAttribute('role','status');root.append(open,status,view);panel.append(root);
 let seq=0;
 function clear(){seq++;open.disabled=false;status.textContent='';view.replaceChildren()}
 season.addEventListener('change',clear);
 season.addEventListener('draft-refresh',clear);
 async function refresh(action){
  if(!current()||open.disabled)return;
  clear();const s=season.value,n=seq,valid=()=>current()&&season.value===s&&seq===n;
  if(!s){status.textContent='Choose a season first.';return}
  open.disabled=true;status.textContent='Checking the participant list…';
  let receipt='';
  try{
   const a=await authorize();if(!valid()||a.role!=='owner')return;
   if(action){
    invalidate();
    const result=await rpc(action.fn,action.args);
    if(!valid())return;
    if(action.count&&result!==action.count)throw Error();
    receipt=action.count?result+' invitations queued. Check delivery status before retrying.':'Draft order approved.';
    season.dispatchEvent(new Event('group-updated'));
   }
   const info=await rpc('owner_draft_group',{p_season:s});
   if(!valid())return;
   status.textContent=receipt;
   if(info.people?.length!==10){view.textContent='A full group of ten participants is required. Check Qualification.';return}
   draw(info,valid);
  }catch{if(valid())status.textContent=receipt||'Could not confirm the current group. Refresh before trying again.'}
  finally{if(valid())open.disabled=false}
 }
 function draw(info,valid){
  const approved=!!info.mode;
  let rows=approved?[...info.people].sort((a,b)=>a.draft_slot-b.draft_slot):initialOrder(info.people);
  const selected=new Set(),tools=el('div'),wrap=el('div'),mode=el('select'),reason=el('input'),review=el('div'),orderBox=el('div');
  const tie=rows.some((r,i)=>!r.standing||i>0&&r.standing===rows[i-1].standing);
  const summary=el('p'),queue=button('Review selected invitations',showInvites);
  wrap.className='weekly-table';mode.setAttribute('aria-label','Preview round order');
  mode.add(new Option('Choose round order',''));mode.add(new Option('Snake · reverse every other round','snake'));mode.add(new Option('Fixed · same order every round','fixed'));
  const title=el('h3',approved?'Approved draft order':'Draft order preview');
  view.append(title,el('p',gates[info.gate]||'Review unavailable.'));
  if(!approved){
   const order=button('Standings order',()=>{rows=initialOrder(info.people);render()});
   const reverse=button('Reverse standings',()=>{rows=initialOrder(info.people,true);render()});
   tools.append(order,reverse,el('p','Change a draft slot to swap two people. Pick numbers cover all nine rounds.'));
   if(tie)tools.append(el('strong','Tied or missing ranks require your decision. The displayed sequence is only a starting point.'));
   view.append(tools);
  }
  mode.value=info.mode||'fixed';mode.disabled=approved;mode.onchange=render;
  view.append(mode,wrap);
  if(!approved&&info.locked&&info.gate!=='roster'){
   reason.placeholder='Reason for this order';reason.setAttribute('aria-label','Group draft order reason');reason.maxLength=1000;
   orderBox.append(reason,button('Review order for approval',()=>{
    if(!valid())return;
    if(!mode.value||!reason.value.trim()){review.textContent='Choose a round order and enter the reason first.';return}
    const names=rows.map((r,i)=>(i+1)+'. '+r.participant_name).join('\n');
    if(!confirm('Approve this '+mode.value+' order for all nine rounds?'+(tie?' Confirm you have resolved any ties.':'')+'\n'+names))return;
    refresh({fn:'admin_approve_postseason_draft_order',args:{p_season:info.season,p_mode:mode.value,p_order:rows.map(r=>r.participant_id),p_reason:reason.value.trim()}});
   }));
   view.append(orderBox);
  }
  if(info.gate==='ready'){
   const dates='Rankings · '+stamp.format(new Date(info.opens))+' to '+stamp.format(new Date(info.deadline));
   view.append(el('p',dates),button('Select all new recipients',()=>{for(const r of rows)if(canInvite(r))selected.add(r.participant_id);render()}),
    button('Clear recipients',()=>{selected.clear();render()}),summary,queue);
  }
  view.append(review);
  function update(){summary.textContent=selected.size+' of '+info.available+' new recipients selected';queue.disabled=!selected.size;review.replaceChildren()}
  function render(){
   const table=el('table'),head=table.insertRow();
   for(const name of ['Slot','Participant','Rank','Email','Invitation',...(mode.value?['Picks']:[])])head.append(el('th',name));
   rows.forEach((r,i)=>{
    const tr=table.insertRow(),cell=tr.insertCell();
    if(approved)cell.textContent=i+1;
    else{
     const slot=el('select');slot.setAttribute('aria-label','Slot for '+r.participant_name);
     for(let k=1;k<=10;k++)slot.add(new Option(k,k));
     slot.value=i+1;
     slot.onchange=()=>{const j=Number(slot.value)-1;[rows[i],rows[j]]=[rows[j],rows[i]];render()};
     cell.append(slot);
    }
    for(const text of [r.participant_name,r.standing??'—',r.contact||'Check address'])tr.insertCell().textContent=text;
    const state=tr.insertCell();
    if(info.gate==='ready'&&canInvite(r)){
     const label=el('label'),check=el('input');check.type='checkbox';check.checked=selected.has(r.participant_id);check.setAttribute('aria-label','Invite '+r.participant_name);
     check.onchange=()=>{if(check.checked)selected.add(r.participant_id);else selected.delete(r.participant_id);update()};
     label.append(check,' Invite');state.append(label);
    }else state.textContent=r.state==='New'?'Not issued':r.state;
    if(mode.value)tr.insertCell().textContent=turns(i+1,mode.value).join(', ');
   });
   wrap.replaceChildren(table);update();
  }
  function showInvites(){
   const people=rows.filter(r=>selected.has(r.participant_id)&&canInvite(r));
   if(!people.length||!valid())return;
   const list=el('ul');for(const p of people)list.append(el('li',p.participant_name+' · '+p.contact));
   const send=button('Queue '+people.length+' invitations',()=>{
    if(!valid()||!review.contains(send)||!confirm('Queue ranking emails for these '+people.length+' participants? Delivery can begin when rankings are open and the mail worker is enabled.'))return;
    refresh({fn:'owner_queue_draft_group',args:{p_season:info.season,p_expected:info,p_selected:people.map(r=>r.participant_id)},count:people.length});
   });
   review.replaceChildren(el('h4','Confirm recipients'),list,el('p','This queues private ranking links. It does not approve the draft order.'),button('Back to selection',update),send);
  }
  render();
 }
}
