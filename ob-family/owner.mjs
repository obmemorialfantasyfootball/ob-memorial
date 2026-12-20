import {board,el} from './board.mjs';
import {easternInstant,localTime} from '../ob-admin/week-window.mjs';
const hex=data=>Array.from(new Uint8Array(data),n=>n.toString(16).padStart(2,'0')).join('');
export function family({panel,season,authorize,current,rpc}){
 const d=el('details'),out=el('div'),msg=el('p');
 const button=(text,handler)=>{const b=el('button',text);b.type='button';b.onclick=handler;return b};
 msg.setAttribute('role','status');
 const refresh=button('Review family draft',()=>run());
 d.append(el('summary','Private family draft · 4 participants'),el('p','Independent from the official ten. Uses the locked player pool and approved scores. Enter family standings from first through fourth. That order repeats every round. No emails are sent.'),refresh,msg,out);
 panel.append(d);let revision=0;
 season.addEventListener('change',()=>{revision++;refresh.disabled=false;out.replaceChildren();msg.textContent=''});
 async function run(op='review',args={}){
  const s=season.value;if(!s){msg.textContent='Select the season first.';return}
  const version=++revision,valid=()=>current()&&version===revision&&season.value===s;
  refresh.disabled=true;msg.textContent='Checking family draft…';out.replaceChildren();
  try{
   await authorize();let token;
   if(op==='link'){
    token=hex(crypto.getRandomValues(new Uint8Array(32)));
    args.hash=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
   }
   if(!valid())return;
   const data=await rpc('ob_family_owner',{s,op,args});if(!valid())return;
   if(!data?.poolLocked){msg.textContent='Family draft closed. Lock the shared playoff player pool before setting up the four family picks.';return}
   if(!data.enabled)out.append(el('p','Invitations and submissions are disabled. You can save a private setup.'));
   msg.textContent=data.state!=='unconfigured'?data.state+' · '+data.players+' candidates · '+data.people.filter(x=>x.saved).length+' of 4 submitted · '+localTime(data.deadline)+' ET':'Ready for private setup.';
   if(token){
    const field=el('input');field.readOnly=true;field.value=new URL('family.html',location.href).href+'#season='+s+'&token='+token;
    const caption=el('label','Private link for '+args.label+' · Copy before continuing');caption.append(field);
    out.append(caption,button('Select link',()=>field.select()));
   }
   if(['unconfigured','draft'].includes(data.state)){
    const names=[1,2,3,4].map(i=>{
     const label=el('label','Pick '+i),input=el('input');input.maxLength=40;input.value=data.people[i-1]?.label||'';label.append(input);out.append(label);return input;
    });
    const clock=el('input'),label=el('label','Family deadline · Eastern time');clock.type='datetime-local';clock.value=localTime(data?.deadline);label.append(clock);
    const settings=()=>({order:names.map(x=>x.value.trim()),deadline:easternInstant(clock.value)});
    function save(op){
     try{
      const a=settings();
      if(a.order.some(n=>!n)||new Set(a.order.map(n=>n.toLowerCase())).size!==4)throw Error('Enter four distinct names.');
      if(Date.parse(a.deadline)<=Date.now())throw Error('Choose a future deadline.');
      if(op==='open'&&(Date.parse(a.deadline)!==Date.parse(data.deadline)||a.order.some((v,i)=>v!==data.people[i].label)))throw Error('Save the changed order and deadline before opening.');
      if(op==='open'&&!confirm('Open family rankings and lock this order every round? '+a.order.join(' → ')))return;
      run(op,a);
     }catch(e){msg.textContent=e.message}
    }
    out.append(label,button('Save private setup',()=>save('setup')));
    if(data.enabled&&data.state==='draft')out.append(button('Open saved family draft',()=>save('open')));
    return;
   }
   if(data.state==='published')out.append(el('p',data.game?data.away+' vs. '+data.home+' · '+localTime(data.kickoff)+' ET · '+data.predicted.length+' of 4 predictions received. '+(data.predicting?'Use the existing private links.':'Predictions closed.'):'Predictions wait for both confirmed conference winners and the approved Super Bowl matchup.'));
   for(const p of data.people){
    const row=el('p',p.slot+'. '+p.label+' · '+(p.saved?'Received':p.issued?'Link issued':'Waiting')+' ');
    if(data.game)row.append(el('span',data.predicted.includes(p.slot)?' · Prediction received ':' · No prediction '));
    if(data.enabled&&(data.state==='open'||data.state==='published'))row.append(button(p.issued?'Replace link':'Create link',()=>{
     if(!p.issued||confirm('Deactivate the previous link for '+p.label+'?'))run('link',{slot:p.slot,label:p.label});
    }));
    out.append(row);
   }
   if(data.enabled&&data.state==='open'&&data.people.every(p=>p.saved))out.append(button('Review all 36 picks',()=>run('close')));
   board(out,data.board);
   if(data.enabled&&data.state==='closed')out.append(button('Release to family only',()=>{if(confirm('Show all four rosters to family link holders?'))run('publish')}));
  }catch{if(valid())msg.textContent='Family draft unavailable. Refresh and check the locked pool, deadline and saved order.'}
  finally{if(valid())refresh.disabled=false}
 }
}
