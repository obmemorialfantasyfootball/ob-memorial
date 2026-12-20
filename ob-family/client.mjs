import {config} from '../ob-admin/config.js';
import {board,el} from './board.mjs';
export {invitation} from '../ob-postseason-draft/connection.mjs';
export const endpoint=config.url+'/rest/v1/rpc/ob_family_form';
async function request({season,token},entry){
 const res=await fetch(endpoint,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({s:season,secret:token,entry:entry??null}),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 const value=res.ok?await res.json():null;
 if(!value||!['open','submitted'].includes(value.status))throw Error('This family link is closed or unavailable. Ask the organizer for help.');
 document.querySelector('#familyName').textContent='Private family draft · '+value.label;
 if(value.status==='submitted'){
  const area=document.querySelector('#familyBoard');area.replaceChildren();
  if(value.board){
   if(value.bowl)prediction(area,value.bowl,{season,token});
   else area.append(el('p','Reopen this private link when the Super Bowl matchup is confirmed to submit your tiebreakers.'));
   board(area,value.board);
  }
  else area.append(el('p','Reopen this link after the organizer releases the family rosters.'));
 }
 return value;
}
export function loadForm(_,credentials){return request(credentials)}
export async function submitRankings(_,credentials,entry){
 const result=await request(credentials,entry);
 if(!result.receipt)throw Error('Check submission status.');
 return result.receipt;
}
function prediction(area,bowl,credential){
 const box=el('section');box.className='card';area.append(box);
 const when=new Date(bowl.kickoff).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
 box.append(el('h2','Super Bowl predictions'),el('strong',bowl.away+' vs. '+bowl.home+' · '+when),
  el('p','Tied points go to the closest combined score, then closest winning margin, then higher family regular-season finish. A submitted prediction beats a missing one.'));
 if(bowl.state!=='open'){
  box.append(el('p',bowl.state==='saved'?'Prediction saved.':bowl.state==='review'?'The matchup changed. Contact the organizer.':'Predictions closed at kickoff.'));return;
 }
 box.append(el('p','Submit before kickoff. For a 27–24 game, enter 51 total points and a margin of 3.'));
 const input=(label,max)=>{
  const l=el('label',label),n=el('input');
  n.type='number';n.min='1';n.max=String(max);n.required=true;n.inputMode='numeric';l.append(n);box.append(l);return n;
 };
 const points=input('Combined score',1998),spread=input('Winning margin',999),send=el('button','Save prediction'),note=el('p');
 note.setAttribute('role','status');box.append(send,note);
 send.onclick=async()=>{
  const total=points.valueAsNumber,margin=spread.valueAsNumber;
  if(!points.reportValidity()||!spread.reportValidity())return;
  if(margin>total){note.textContent='The margin cannot exceed the total.';return}
  if(!confirm('Save '+total+' total points and a '+margin+'-point margin? This is final.'))return;
  send.disabled=true;
  try{await request(credential,{prediction:{game:bowl.game,total,margin}})}
  catch{note.textContent='Save unconfirmed. Reopen your private link to check before trying again.'}
 };
}
