const normalize=text=>text.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g,'');
const make=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
export function playerFinder(pool,rankings,names,place){
 const dialog=document.querySelector('#finder'),search=dialog.querySelector('input[type=search]');
 const results=dialog.querySelector('.matches'),message=dialog.querySelector('[role=status]');
 const rows=pool.map(p=>({...p,terms:[p.name,p.position,p.team].map(normalize)}));
 function filter(){
  const words=search.value.trim().split(/\s+/).map(normalize).filter(Boolean);
  const matches=rows.filter(p=>words.every(w=>p.terms.some(t=>t.includes(w))));
  message.textContent=matches.length?matches.length+' found · Choose a player to change their rank.':'No matches. Try a last name or team abbreviation.';
  results.replaceChildren();
  for(const p of matches){
   const list=rankings[p.position],i=list.indexOf(p.id);
   const pick=make('button','');pick.type='button';
   pick.append(make('span',names.get(p.id)),make('strong',p.position+' #'+(i+1)));
   pick.onclick=()=>{
    const label=make('label','New '+p.position+' rank (1–'+list.length+')');
    const target=document.createElement('input');
    Object.assign(target,{type:'number',min:1,max:list.length,step:1,required:true,inputMode:'numeric',value:i===0?2:1});
    label.append(target);
    const apply=make('button','Move player'),back=make('button','Back to matches');
    back.className='secondary';back.type='button';back.onclick=filter;
    const form=document.createElement('form');
    form.append(label,apply,back);
    form.onsubmit=e=>{
     e.preventDefault();const to=target.valueAsNumber-1;
     if(to===i){message.textContent='Already ranked here. Choose a different rank.';return}
     dialog.close();place(p.position,list,i,to,true);
    };
    message.textContent=names.get(p.id)+' · Currently '+p.position+' #'+(i+1);
    results.replaceChildren(form);target.focus();target.select();
   };
   results.append(pick);
  }
  results.scrollTop=0;
 }
 search.oninput=filter;
 document.querySelector('#findPlayer').onclick=()=>{
  search.value='';filter();dialog.showModal();search.focus();
 };
 dialog.querySelector('.close').onclick=()=>dialog.close();
}
