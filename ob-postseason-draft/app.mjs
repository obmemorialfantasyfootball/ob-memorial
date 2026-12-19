import {slots,validate} from './ranking.mjs';
import {invitation,loadForm,submitRankings} from './connection.mjs';
import {endpoint} from './config.mjs';
const statusNode=document.querySelector('#status');
async function start(){
let credential;try{credential=invitation(location.hash);}finally{history.replaceState(null,'',location.pathname+location.search);}
if(!endpoint)throw Error('Private draft is not yet activated.');
const form=await loadForm(endpoint,credential);if(form.status==='submitted'){statusNode.textContent='Your preferences have already been submitted. Confirmation: '+form.receipt;return;}
const pool=form.candidates;
statusNode.textContent='Deadline: '+new Date(form.deadline).toLocaleString();
const rankings=Object.fromEntries(Object.keys(slots).map(p=>[p,pool.filter(x=>x.position===p).map(x=>x.id)]));let priorities=Object.entries(slots).flatMap(([p,n])=>Array(n).fill(p));
const root=document.querySelector('#lists'),confirm=document.querySelector('#confirm'),submit=document.querySelector('#submit'),status=document.querySelector('#status');
const names=new Map(pool.map(x=>[x.id,x.name+' · '+x.team]));
function render(){
 root.replaceChildren();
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
validate(pool,rankings,priorities);confirm.disabled=false;confirm.onchange=()=>submit.disabled=!confirm.checked;submit.onclick=async()=>{if(submit.disabled||!confirm.checked)return;let payload;try{payload=validate(pool,rankings,priorities);}catch(e){status.textContent=e.message;return;}if(!window.confirm('Submit your final rankings? They cannot currently be changed.'))return;submit.disabled=true;confirm.disabled=true;root.querySelectorAll('button,select').forEach(b=>b.disabled=true);status.textContent='Submitting…';try{const receipt=await submitRankings(endpoint,credential,payload);status.textContent='Preferences saved. Confirmation: '+receipt;root.replaceChildren();}catch(e){status.textContent=e.message;}};render();

}
start().catch(e=>{statusNode.textContent=e.message;});
