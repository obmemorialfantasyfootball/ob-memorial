import {validate} from './ranking.mjs';
export function samePool(before,after){
 if(!Array.isArray(after)||before.length!==after.length)return false;
 const map=new Map(after.map(p=>[p.id,p]));
 return map.size===before.length&&before.every(p=>{
  const next=map.get(p.id);
  return next&&['name','position','team'].every(k=>p[k]===next[k]);
 });
}
const el=(tag,t='')=>{const n=document.createElement(tag);n.textContent=t;return n};
export function showReview(container,pool,rankings,priorities,names){
 validate(pool,rankings,priorities);
 container.replaceChildren(el('h2','Review your draft'),el('p','Pick positions in this order'),el('strong',priorities.join(' → ')),
  el('p','Expand each position to check the full list. You can still change your rankings above.'));
 for(const [position,ids] of Object.entries(rankings)){
  const section=el('details'),list=el('ol');
  section.append(el('summary',position+' · '+ids.length+' ranked · First pick '+names.get(ids[0])),list);
  for(const id of ids)list.append(el('li',names.get(id)));
  container.append(section);
 }
}
export function showReceipt(code,returning=false){
 for(const id of ['jump','actions','lists','draftIntro'])document.getElementById(id).hidden=true;
 document.getElementById('lists').replaceChildren();
 document.getElementById('draftReview').replaceChildren();
 const box=document.getElementById('receipt');
 box.hidden=false;
 box.querySelector('h2').textContent=returning?'Rankings already received':'Preferences saved.';
 if(returning)box.querySelector('h2').after(el('p','Only the first submission counts. If you used another tab or device, later choices did not replace those rankings.'));
 document.getElementById('confirmation').textContent=code;
 document.getElementById('printDraft').onclick=()=>window.print();
 box.focus();
 box.scrollIntoView({block:'start'});
}
