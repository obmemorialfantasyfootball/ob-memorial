import {invitation} from './connection.mjs';
const form=document.querySelector('form'),note=document.querySelector('#status'),button=form.querySelector('button');
const fragment=location.hash;
history.replaceState(null,'',location.pathname);
async function request(picks={}){
 button.disabled=true;
 try{
  const r=await fetch('https://tzjxlyllodwhuypzmmfa.supabase.co/functions/v1/ob-super-bowl',{
   method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({...invitation(fragment),...picks}),signal:AbortSignal.timeout(15000)
  });
  if(!r.ok)throw Error();
  const data=await r.json();
  if(data.status==='open'){
   document.querySelector('#game').textContent=data.away+' vs. '+data.home;
   note.textContent='Submit before kickoff on '+new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(data.kickoff))+'.';
   form.hidden=false;button.disabled=false;return;
  }
  const message={saved:'Predictions saved. You’re all set.',submitted:'Your predictions are already on file. No changes were made.',closed:'Predictions are closed.'}[data.status];
  if(!message)throw Error();
  form.reset();form.hidden=true;note.textContent=message;
 }catch{
  form.hidden=true;note.textContent='Unable to confirm your status. Reopen your original private link or contact the organizer.';
 }
}
form.onsubmit=e=>{
 e.preventDefault();
 if(button.disabled)return;
 const total=form.elements.total.valueAsNumber,margin=form.elements.margin.valueAsNumber;
 if(margin>total){note.textContent='The winning margin cannot exceed the combined score.';return;}
 if(confirm('Lock in '+total+' total points and a '+margin+'-point margin? This is final.'))request({total,margin});
};
request();
