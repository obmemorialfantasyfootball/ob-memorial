const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export function weekCell(row,key,now=Date.now()){
 const start=Date.parse(row.opens_at),end=Date.parse(row.deadline_at);
 if(key==='opens_at'||key==='deadline_at'){
  const time=key==='opens_at'?start:end;
  return Number.isFinite(time)?eastern.format(time):'—';
 }
 if(key==='status'&&row.status==='open'){
  if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return 'Check dates';
  if(now<start)return 'Scheduled';
  if(now>=end)return 'Deadline passed';
  return 'Open';
 }
 return String(row[key]??'—');
}

const wallClock=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function localTime(value){
 if(!value||!Number.isFinite(new Date(value).getTime()))return '';
 const p=Object.fromEntries(wallClock.formatToParts(new Date(value)).map(t=>[t.type,t.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+(p.second==='00'?'':':'+p.second);
}
export function easternInstant(input){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(input))throw Error('Choose an Eastern date and time.');
 const desired=input.length===19&&input.endsWith(':00')?input.slice(0,16):input;
 // Try both modern Eastern offsets and require an exact wall-clock match.
 const candidates=['-04:00','-05:00'].map(offset=>new Date(input+offset)).filter(date=>localTime(date)===desired);
 if(!candidates.length)throw Error('This time does not exist in Eastern time. Choose a different hour.');
 if(candidates.length>1)throw Error('This hour occurs twice when clocks change. Choose a different hour.');
 return candidates[0].toISOString();
}
export function validateTimes(data){
 const slate=new Date(data.p_slate+'T00:00:00Z');
 if(slate.getUTCDay()!==0||slate.toISOString().slice(0,10)!==data.p_slate)throw Error('Choose a Sunday for the game date.');
 const p_opens=easternInstant(data.p_opens),p_deadline=easternInstant(data.p_deadline);
 if(p_opens>=p_deadline)throw Error('Opening time must be before the deadline.');
 if(p_deadline>easternInstant(data.p_slate+'T13:00'))throw Error('Choose a deadline no later than 1 PM Eastern on game Sunday.');
 return {...data,p_opens,p_deadline};
}
export function bindWeekForm(form,drafts=[]){
 const {p_name,p_slate,p_opens,p_deadline,p_id,p_number}=form.elements;
 if(p_number)p_number.min=1;
 p_opens.step=p_deadline.step=1;
 const hint=document.createElement('p');
 hint.setAttribute('aria-live','polite');
 form.querySelector('button').before(hint);
 function update(){
  for(const el of [p_slate,p_opens,p_deadline])el.setCustomValidity('');
  hint.textContent='Choose a Sunday. The latest deadline is 1 PM Eastern that day.';
  if(!p_slate.value)return;
  try{
   if(new Date(p_slate.value+'T00:00:00Z').getUTCDay()!==0)throw Error('Choose a Sunday for the game date.');
   if(!p_opens.value||!p_deadline.value)return;
   const d=validateTimes(Object.fromEntries(new FormData(form)));
   hint.textContent='Opens '+eastern.format(new Date(d.p_opens))+' · Closes '+eastern.format(new Date(d.p_deadline));
  }catch(err){
   hint.textContent=err.message;
   const target=err.message.includes('game date')?p_slate:p_deadline;
   target.setCustomValidity(err.message);
  }
 }
 if(p_id)p_id.addEventListener('change',()=>{
  const row=drafts.find(r=>r.id===p_id.value);
  if(!row)return;
  p_name.value=row.name;p_slate.value=row.slate_date||'';
  p_opens.value=localTime(row.opens_at);p_deadline.value=localTime(row.deadline_at);
  update();
 });
 let suggested='';
 p_slate.addEventListener('change',()=>{
  if(!p_id&&(!p_deadline.value||p_deadline.value===suggested)&&p_slate.value&&new Date(p_slate.value+'T00:00:00Z').getUTCDay()===0)
   p_deadline.value=suggested=p_slate.value+'T13:00';
  update();
 });
 form.addEventListener('input',update);
 form.addEventListener('change',update);
 update();
}
