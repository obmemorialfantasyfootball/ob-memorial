import './participant.mjs';
import {sampleWeek} from './practice.mjs';
import {config} from './config.js';
const $=id=>document.getElementById(id);let current=null,generation=0,pending=null,busy=false,widget=null,token="";
const status=s=>$('status').textContent=s;
async function rpc(name,args={}){const r=await fetch(`${config.url}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify(args),cache:'no-store'});if(!r.ok)throw Error('Competition information unavailable');return r.json()}
function el(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e}
function option(value,label){const e=el('option',label);e.value=value;return e}
function progress(){const n=[...$('groups').querySelectorAll('select')].filter(x=>x.value).length;$('progress').textContent=`${n} of 14 selections completed`}
function render(data){
 if(Array.isArray(data?.groups)){
  data.groups=data.groups.map(g=>({...g,group_number:g.group_number??g.number})).sort((a,b)=>a.group_number-b.group_number);
  if(data.groups.some((g,i)=>g.group_number!==i+1))throw Error('Check the weekly group numbers with the organizer.');
 }
if(!data||!Array.isArray(data.groups)||data.groups.length!==14||data.groups.some(g=>g.required_picks!==1||!g.options?.length)||data.bonus_questions?.length!==1)throw Error('This competition is not ready for entry');current=data;
 $('identity').hidden=$('name').disabled=$('email').disabled=!!data.practice;
 $('send').textContent=data.practice?'Create practice receipt':'Submit entry';
 $('receipt').querySelector('h2').textContent=data.practice?'Practice receipt · No entry submitted':'Entry received';
 $('heading').textContent=data.name||'Weekly entry';$('deadline').textContent=data.deadline_at?'Deadline: '+new Date(data.deadline_at).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'}):'';$('groups').replaceChildren();$('bonus').replaceChildren();for(const g of [...data.groups].sort((a,b)=>a.group_number-b.group_number)){const f=el('fieldset');f.append(el('legend',`Group ${g.group_number??g.number} — ${g.label}`));const s=el('select');s.required=true;s.dataset.group=g.id;s.setAttribute('aria-label',`Group ${g.group_number??g.number} selection`);s.append(option('','Choose one'));for(const o of g.options)s.append(option(o.id,[o.name,o.position,o.team_abbreviation].filter(Boolean).join(' · ')));s.addEventListener('change',progress);f.append(s);$('groups').append(f)}const b=data.bonus_questions[0];const l=el('label',b.prompt);l.htmlFor='prediction';const input=el('input');Object.assign(input,{id:'prediction',type:'number',min:'0',max:'999',step:'1',required:true});$('bonus').append(l,input);progress();$('entry').hidden=false}
$('week').addEventListener('change',async()=>{const n=++generation;current=null;pending=null;clearDetails();resetChallenge();$('receipt').hidden=true;$('entry').hidden=true;$('review').hidden=true;if(!$('week').value){status('');return}if($('week').value==='practice'){render(sampleWeek());status('Choose one option in each group. No name or email needed.');return}status('Loading competition…');try{const d=await rpc('get_open_entry_form',{p_week_id:$('week').value});if(n!==generation)return;render(d);status('')}catch(e){if(n===generation)status(e.message)}});
$('entry').addEventListener('submit',e=>{e.preventDefault();if(!current||!$('entry').reportValidity())return;if(!current.practice&&!$('name').value.trim()){status('Enter a participant name.');$('name').focus();return}status('');const d=el('dl');const add=(k,v)=>d.append(el('dt',k),el('dd',v));if(!current.practice){add('Name',$('name').value.trim());add('Email',$('email').value.trim())}for(const s of $('groups').querySelectorAll('select'))add(s.getAttribute('aria-label'),s.selectedOptions[0].textContent);add('Bonus prediction',$('prediction').value);pending={week:$('week').value,name:$('name').value.trim(),email:$('email').value.trim(),options:[...$('groups').querySelectorAll('select')].map(s=>s.value),bonus:{[current.bonus_questions[0].id]:Number($('prediction').value)}};$('summary').replaceChildren(d);prepareChallenge();$('entry').hidden=true;$('review').hidden=false;$('review').scrollIntoView()});$('back').onclick=()=>{pending=null;resetChallenge();$('review').hidden=true;$('entry').hidden=false};
(async()=>{try{const weeks=await rpc('get_open_contests');for(const w of weeks)$('week').append(option(w.week_id,`${w.season} · ${w.name}`));if(!$('week').value)status(weeks.length?'Choose an open competition.':'No live competitions are open. You can still try the practice sheet.')}catch(e){if(!$('week').value)status('Live weeks unavailable. Practice is available.')}})();

$('practice').onclick=()=>{
 if(busy)return;
 if($('week').value==='practice'&&!$('receipt').hidden)$('finish').click();
 if($('week').value!=='practice'){
  $('week').value='practice';$('week').dispatchEvent(new Event('change'));
 }
 ($('review').hidden?$('entry'):$('review')).scrollIntoView();
};
const enabled=()=>config.submissionEnabled===true&&config.endpoint===config.url+'/functions/v1/ob-weekly-entry'&&config.url.startsWith('https://')&&!!config.turnstileSiteKey;
function resetChallenge(){token='';$('send').disabled=true;if(widget!==null&&window.turnstile){window.turnstile.remove(widget);widget=null;}$('challenge').replaceChildren();}
let loading;
async function prepareChallenge(){
 resetChallenge();
 const message=$('submitStatus'),snapshot=pending;
 if(current?.practice){$('send').disabled=false;message.textContent='Practice only. Nothing will be sent.';return}
 if(!enabled()){message.textContent='Submission is disabled in this development version.';return}
 message.textContent='Loading verification…';
 const fail=()=>{
  if(snapshot!==pending)return;
  token='';$('send').disabled=true;
  message.textContent='Verification unavailable. Edit your selections and review again to retry.';
 };
 try{
  if(!window.turnstile){
   loading??=new Promise((resolve,reject)=>{
    const script=el('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload=resolve;script.onerror=()=>{script.remove();loading=null;reject()};
    document.head.append(script);
   });
   await loading;
  }
  if(snapshot!==pending)return;
  message.textContent='Complete verification to submit.';
  widget=window.turnstile.render('#challenge',{
   sitekey:config.turnstileSiteKey,action:'entry',size:'flexible',
   callback:t=>{if(snapshot!==pending)return;token=t;$('send').disabled=busy;message.textContent='Verification passed.'},
   'expired-callback':fail,'error-callback':fail
  });
 }catch{fail()}
}
if(enabled())document.querySelector('.notice').textContent='One entry per email address each week. Review all 14 picks and your bonus before submitting.';
function clearDetails(){
 $('entry').reset();
 $('summary').replaceChildren();
 $('confirmation').textContent='';
 $('accepted').replaceChildren();
 $('submitStatus').textContent='';
}
function receipt(snapshot,id){
 const details=el('dl');
 const add=(label,value)=>details.append(el('dt',label),el('dd',value));
 add('Competition',$('week').selectedOptions[0].textContent);
 add('Participant',snapshot.name);
 for(const group of [...current.groups].sort((a,b)=>a.group_number-b.group_number)){
  const choice=group.options.find(o=>snapshot.options.includes(o.id));
  add('Group '+group.group_number,[choice.name,choice.position,choice.team_abbreviation].filter(Boolean).join(' · '));
 }
 add(current.bonus_questions[0].prompt,Object.values(snapshot.bonus)[0]);
 clearDetails();
 $('confirmation').textContent=id;
 $('accepted').append(details);
 $('review').hidden=true;
 $('receipt').hidden=false;
 $('receipt').scrollIntoView();
}
$('print').onclick=()=>window.print();
$('finish').onclick=()=>{
 $('week').value='';
 $('week').dispatchEvent(new Event('change'));
 $('week').focus();
};
$('send').onclick=async()=>{
 if(current?.practice&&pending?.week==='practice'){
  receipt({...pending,name:'Practice participant'},'PRACTICE ONLY');pending=null;$('send').disabled=true;return;
 }
 if(!enabled()||!pending||!token||busy)return;
 const snapshot=pending;
 busy=true;
 $('send').disabled=$('back').disabled=$('week').disabled=true;
 $('submitStatus').textContent='Submitting…';
 let message='Confirmation unavailable. Check with the organizer before trying again.';
 try{
  const r=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
   credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000),body:JSON.stringify({...snapshot,token})});
  if(r.status===409)message='Entry not accepted. Check the competition and whether you already entered this week. Contact the organizer if unsure.';
  if(r.status===429)message='Verification failed or too many attempts. Wait before trying again.';
  if(r.status!==201)return;
  const data=await r.json();
  if(typeof data.confirmation!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.confirmation))return;
  receipt(snapshot,data.confirmation);
  pending=null;
 }catch{
  // A lost response may follow a successful write. Never replay automatically.
 }finally{
  if(pending)$('submitStatus').textContent=message;
  resetChallenge();
  busy=false;
  $('back').disabled=$('week').disabled=false;
 }
};
