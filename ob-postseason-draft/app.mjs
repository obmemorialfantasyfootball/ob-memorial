import {samePool,showReceipt,showReview} from './review.mjs';
import '../ob-public-entry/participant.mjs';
import {sampleDraft} from '../ob-public-entry/practice.mjs';
import {slots,validate} from './ranking.mjs';
import {invitation,loadForm,submitRankings} from './connection.mjs';
import {endpoint} from './config.mjs';
const statusNode=document.querySelector('#status');
// Opening an invitation while the sample is already open may only change the fragment.
window.addEventListener('hashchange',()=>{if(location.hash)location.reload()});
const demo=document.querySelector('#practiceDraft');
async function start(practice=false){
if(!practice&&!location.hash){
 demo.hidden=false;document.querySelector('#actions').hidden=true;statusNode.textContent='For the official draft, use the private link in your invitation.';
 demo.onclick=()=>{demo.hidden=true;document.querySelector('#actions').hidden=false;start(true).catch(e=>statusNode.textContent=e.message)};
 return;
}
let credential;if(!practice)try{credential=invitation(location.hash);}finally{history.replaceState(null,'',location.pathname+location.search);}
if(!endpoint)throw Error('Private draft is not yet activated.');
const form=practice?{candidates:sampleDraft()}:await loadForm(endpoint,credential);if(form.status==='submitted'){showReceipt(form.receipt,true);return;}
const pool=form.candidates;
const review=document.querySelector('#draftReview'),feedback=document.querySelector('#draftFeedback'),check=document.querySelector('#checkDraft');
const deadline=value=>'Deadline: '+new Date(value).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
let busy=false;

if(practice){
 document.querySelector('#intro').textContent='Practice only · Week 15 sample players, not a playoff roster. Your rankings stay on this device.';
 document.querySelector('#submit').textContent='Review practice rankings';
}
statusNode.textContent=practice?'Set your nine roster priorities, then rank each position.':deadline(form.deadline);
const rankings=Object.fromEntries(Object.keys(slots).map(p=>[p,pool.filter(x=>x.position===p).map(x=>x.id)]));let priorities=Object.entries(slots).flatMap(([p,n])=>Array(n).fill(p));
const root=document.querySelector('#lists'),confirm=document.querySelector('#confirm'),submit=document.querySelector('#submit'),status=document.querySelector('#status');
const names=new Map(pool.map(x=>[x.id,x.name+' · '+x.team]));
const jump=document.querySelector('#jump'),position=document.querySelector('#position');
position.add(new Option('Choose a section',''));
for(const k of ['Roster priorities',...Object.keys(rankings),'Final review'])position.add(new Option(k));
position.onchange=()=>{
 if(position.selectedIndex<1)return;
 const section=root.children[position.selectedIndex-1]||document.querySelector('#actions');
 section.scrollIntoView();if(section.id==='actions')document.querySelector('#confirm').focus({preventScroll:true});
 else section.querySelector('select,input')?.focus({preventScroll:true});
 position.selectedIndex=0;
};

function render(){
 document.querySelector('#actions').hidden=false;
 feedback.textContent='';check.hidden=true;
 showReview(review,pool,rankings,priorities,names);
 jump.hidden=false;root.replaceChildren();
 for(const [key,list] of [['Roster slot priorities',priorities],...Object.entries(rankings)]){
  const section=document.createElement('section'),h=document.createElement('h2'),ol=document.createElement('ol');
  h.textContent=key;section.append(h,ol);
  list.forEach((id,i)=>{
   const li=document.createElement('li'),select=document.createElement('select');
   const label=key+' rank '+(i+1);
   select.setAttribute('aria-label',label);
   const seen=new Set();
   for(let j=i;j<list.length;j++){
    const value=list[j];
    if(seen.has(value))continue;
    seen.add(value);
    select.add(new Option(names.get(value)??value,String(j)));
   }
   const place=(from,to)=>{
    const [item]=list.splice(from,1);list.splice(to,0,item);
    confirm.checked=false;submit.disabled=true;
    render();
    const inputs=root.querySelectorAll('select');
    for(const control of inputs)if(control.getAttribute('aria-label')===key+' rank '+(to+1))control.focus({preventScroll:true});
   };
   select.onchange=()=>place(Number(select.value),i);
   const up=document.createElement('button');
   up.textContent='↑';up.type='button';up.disabled=i===0;
   up.setAttribute('aria-label','Move '+(names.get(id)??id)+' up from '+label);
   up.onclick=()=>place(i,i-1);
   li.append(select,up);ol.append(li);
  });
  root.append(section);
 }
}
validate(pool,rankings,priorities);confirm.disabled=false;confirm.onchange=()=>submit.disabled=!confirm.checked;submit.onclick=async()=>{if(busy||submit.disabled||!confirm.checked)return;let payload;try{payload=validate(pool,rankings,priorities);}catch(e){status.textContent=e.message;return;}if(practice){
 const title=document.createElement('h2');title.textContent='Practice complete · Nothing submitted';
 const summary=document.createElement('section');summary.append(title);
 const line=document.createElement('p');line.textContent='Draft order · '+priorities.join(' → ');summary.append(line);
 for(const [position,list] of Object.entries(rankings)){
  const p=document.createElement('p');p.textContent=position+' · '+list.slice(0,slots[position]).map(id=>names.get(id)).join(', ');summary.append(p);
 }
 const edit=document.createElement('button');edit.textContent='Edit practice rankings';edit.onclick=()=>{confirm.disabled=false;confirm.checked=false;submit.disabled=true;render()};
 jump.hidden=true;document.querySelector('#actions').hidden=true;summary.append(edit);root.replaceChildren(summary);submit.disabled=confirm.disabled=true;
 summary.scrollIntoView();return;
}
if(!window.confirm('Submit your final rankings? They cannot currently be changed.'))return;
busy=true;submit.disabled=confirm.disabled=true;jump.hidden=true;
root.querySelectorAll('button,select').forEach(b=>b.disabled=true);
feedback.textContent='Submitting rankings…';
try{
 const receipt=await submitRankings(endpoint,credential,payload);
 showReceipt(receipt);
}catch{
 // A different tab may have submitted first, or our response may have been lost.
 await checkStatus();
}finally{busy=false}
};
check.onclick=async()=>{
 if(busy||check.hidden||practice)return;
 busy=true;
 try{await checkStatus()}finally{busy=false}
};
async function checkStatus(){
 check.hidden=true;check.disabled=true;feedback.textContent='Checking your private invitation…';
 try{
  const latest=await loadForm(endpoint,credential);
  if(latest.status==='submitted'){showReceipt(latest.receipt,true);return}
  if(!samePool(pool,latest.candidates)){
   feedback.textContent='The player list has changed. Reopen your original invitation to review the new list before submitting.';
   return;
  }
  if(Date.parse(latest.deadline)<=Date.now()){
   feedback.textContent='The deadline has passed. Contact the organizer if you need help confirming your submission.';
   return;
  }
  status.textContent=deadline(latest.deadline);
  confirm.disabled=false;confirm.checked=false;submit.disabled=true;
  render();
  feedback.textContent='No submission was found. Your rankings are still here. Review and confirm them again before submitting.';
  confirm.focus();
 }catch{
  feedback.textContent='We couldn’t verify whether your rankings were saved. Check again before submitting. Your rankings have not been resent.';
  check.hidden=false;
 }finally{check.disabled=false;if(!check.hidden)check.focus()}
};
render();
}
start().catch(e=>{statusNode.textContent=e.message;});
