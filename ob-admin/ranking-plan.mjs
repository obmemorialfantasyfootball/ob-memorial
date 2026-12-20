import {localTime,easternInstant} from './week-window.mjs';
const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n};
const stamp=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export function rankingTimes(opens,deadline,now=Date.now()){
 const p_opens=easternInstant(opens),p_deadline=easternInstant(deadline);
 if(Date.parse(p_opens)<=now||p_deadline<=p_opens)throw Error('Choose a future opening and a later deadline.');
 return {p_opens,p_deadline};
}
export function rankingStep(p){
 if(p.scheduled)return p.closed?'Window closed. Review submission status.':Date.parse(p.deadline_at)<=Date.now()?'Deadline passed. Close the elapsed window.':'Scheduled. Check invitation delivery under Communications.';
 if(p.season==='draft')return 'You can save dates now. Activate the season after reviewing contest rules.';
 if(p.season!=='active')return 'This season is no longer active.';
 if(!p.qualified)return 'Review final standings and lock qualification.';
 if(!p.initialized)return 'Initialize the postseason draft.';
 if(p.teams!==14)return 'Approve all 14 playoff teams.';
 if(!p.pool_locked)return 'Verify roster evidence and lock the candidate pool.';
 return p.revision?'Check the saved times and schedule rankings.':'Save the opening and deadline first.';
}
export function renderRankingPlan({panel,season,rpc,authorize,current,invalidate}){
 const section=el('section'),load=el('button','Review draft setup and dates'),body=el('div'),notice=el('p');
 load.type='button';notice.setAttribute('role','status');section.append(load,notice,body);panel.append(section);
 let seq=0;
 season.addEventListener('change',()=>{seq++;body.replaceChildren();notice.textContent='';load.disabled=false});
 season.addEventListener('pool-updated',()=>{
  if(!body.childElementCount||load.disabled)return;
  notice.textContent='Pool updated. Review draft setup again to refresh position counts. Save any unsaved dates first.';
 });
 async function run(change){
  if(!current()||load.disabled)return;
  const s=season.value,n=++seq,valid=()=>current()&&n===seq&&s===season.value;
  if(!s){notice.textContent='Choose a season first.';return}
  load.disabled=true;body.replaceChildren();notice.textContent='Checking draft setup…';
  try{
   const access=await authorize();if(!valid()||access.role!=='owner')return;
   if(change)invalidate();
   const p=await rpc(change?'owner_update_ranking_plan':'owner_ranking_plan',{p_season:s,...change});
   if(!valid())return;
   show(p);
   notice.textContent=change?(change.p_schedule?'Ranking window scheduled. No invitations sent.':'Private plan saved. Rankings are not scheduled.'):'';
   if(change?.p_schedule)season.dispatchEvent(new Event('draft-refresh'));
  }catch{if(valid()){body.replaceChildren();notice.textContent='Could not confirm the latest plan. Reload draft setup before trying again.'}}
  finally{if(valid())load.disabled=false}
 }
 load.onclick=()=>run();
 function show(p){
  const summary=el('div');summary.className='metrics';
  for(const [title,value] of [['Qualification',p.qualified?'Locked':'Unlocked'],['Playoff teams',p.teams+' of 14'],['Player pool',p.pool_locked?'Locked':'Unlocked'],['Draft order',p.order_type||'Pending']]){
   const card=el('article');card.append(el('strong',title),el('div',value));summary.append(card);
  }
  const box=el('div'),table=el('table');box.className='weekly-table';box.append(table);
  const head=table.insertRow();
  for(const title of ['Position','Minimum','Added','Verified','Still needed'])head.append(el('th',title));
  for(const key of ['QB','RB','WR','TE','K','DST']){
   const r=p.positions[key],row=table.insertRow();
   for(const v of [key,r.needed,r.added,r.verified,Math.max(0,r.needed-r.verified)])row.insertCell().textContent=v;
  }
  body.replaceChildren(el('h3','Draft setup'),el('p',rankingStep(p)),summary,box,el('h3','Ranking window · Eastern time'));
  const dates=(a,b)=>stamp.format(new Date(a))+' to '+stamp.format(new Date(b));
  if(p.opens_at)body.append(el('p',(p.scheduled?'Scheduled':'Private plan')+' · '+dates(p.opens_at,p.deadline_at)));
  if(p.scheduled||!['active','draft'].includes(p.season))return;
  const form=el('form'),hint=el('p'),save=el('button','Save private dates'),schedule=el('button','Schedule preference window');
  function field(label,value){
   const l=el('label',label),i=el('input');i.type='datetime-local';i.required=true;i.value=localTime(value);l.append(i);form.append(l);return i;
  }
  const a=field('Rankings open (Eastern)',p.opens_at),b=field('Rankings due (Eastern)',p.deadline_at);
  schedule.type='button';hint.setAttribute('role','status');form.append(hint,save,schedule);body.append(form);
  function check(){
   save.disabled=schedule.disabled=true;
   if(!a.value||!b.value){hint.textContent='Saving a plan does not open rankings or send invitations.';return}
   try{
    const times=rankingTimes(a.value,b.value);
    const same=p.revision>0&&Date.parse(p.opens_at)===Date.parse(times.p_opens)&&Date.parse(p.deadline_at)===Date.parse(times.p_deadline);
    save.disabled=same;schedule.disabled=!(same&&p.pool_locked&&p.season==='active');
    hint.textContent=dates(times.p_opens,times.p_deadline)+' · '+(same?'Saved':'Unsaved');
    return {...times,p_revision:p.revision};
   }catch(e){hint.textContent=e.message}
  }
  form.oninput=check;check();
  form.onsubmit=e=>{e.preventDefault();const args=check();if(args&&!save.disabled)run({...args,p_schedule:false})};
  schedule.onclick=()=>{
   const args=check();
   if(args&&!schedule.disabled&&confirm('Schedule participant rankings for '+dates(args.p_opens,args.p_deadline)+'? This fixes the window. No invitations will be sent.'))run({...args,p_schedule:true});
  };
 }
}
