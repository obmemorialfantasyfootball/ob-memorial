export function el(tag,text=''){const n=document.createElement(tag);n.textContent=text;return n}
export function board(root,teams){
 if(!teams)return;
 const box=el('section');box.className='card';box.append(el('h2','Family standings'),el('p','Totals include approved playoff games. Expand a name to see all nine picks.'));
 if(teams[0]?.finished)box.prepend(el('h2','Family champion · '+teams[0].label));
 let last,rank;
 teams.forEach(({label,points,roster},i)=>{
  if(teams[0]?.finished||points!==last)rank=i+1;
  last=points;
  const d=el('details');d.append(el('summary',rank+'. '+label+' · '+points+' points'));
  for(const p of roster)d.append(el('p',p.round+'. '+p.position+' · '+p.name+' ('+p.team+') · '+p.points+' pts'));
  box.append(d);
 });
 root.append(box);
}
