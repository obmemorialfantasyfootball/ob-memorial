// Keep draft choices local until a single transaction saves the whole batch.
export function sheetBuilder({panel,weeks,rpc,authorize,current}){
 if(!weeks.length)return;
 const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
 const root=node('section'),week=node('select'),search=node('input'),group=node('select'),body=node('div'),choices=node('div'),review=node('div'),save=node('button','Save draft options'),note=node('p'),summary=node('p'),feedback=node('p');
 root.className='sheet-builder';
 note.setAttribute('role','status');feedback.setAttribute('role','status');
 function label(text,control){const l=node('label',text);l.append(control);return l}
 week.add(new Option('Choose a draft',''));
 for(const w of weeks)week.add(new Option(w.name+' · '+w.slate_date,w.id));
 search.type='search';search.placeholder='Player name or team abbreviation';
 root.append(node('h3','Build the weekly sheet'),label('Sheet draft',week),note,body);
 panel.append(root);
 body.hidden=true;
 body.append(summary,label('Target group',group),label('Search eligible options',search),choices,node('h4','Review draft options'),review,save,feedback);
 choices.className='sheet-choices';
 let draft='',data=null,pending=[],busy=false;
 const identity=p=>p.player?'p'+p.player:'t'+p.team;
 const staged=g=>pending.filter(p=>p.grp===g.id);
 function showChoices(){
  choices.replaceChildren();
  const g=data.groups.find(x=>x.id===group.value);
  if(!g?.category){choices.append(node('p','Use the standard group labels or the individual option tools below.'));return}
  const used=new Set([...data.groups.flatMap(x=>x.saved),...pending].map(identity));
  const q=search.value.trim().toLowerCase();
  const matches=data.candidates.filter(c=>c.category===g.category&&!used.has(identity(c))&&
   [c.name,c.club,c.matchup].some(s=>s.toLowerCase().includes(q)));
  if(!matches.length)choices.append(node('p','No unused matches. Check the search, Sunday games and imported rosters.'));
  for(const c of matches){
   const add=node('button','+ '+c.name+' · '+c.club+' · '+c.matchup);
   add.disabled=busy||pending.length>=150;
   add.onclick=()=>{if(busy)return;pending.push({...c,grp:g.id});feedback.textContent='';render()};
   choices.append(add);
  }
 }
 function render(){
  const selected=group.value;
  group.replaceChildren();review.replaceChildren();
  let populated=0;
  for(const g of data.groups){
   const added=staged(g),count=g.saved.length+added.length;
   if(count)populated++;
   const title='Group '+g.number+' · '+g.label;
   group.add(new Option(title+' ('+count+')',g.id));
   const line=node('div');line.append(node('strong',title+'  '));
   line.append(node('span',g.saved.map(s=>s.name).join(', ')||(!added.length?'Empty':'')));
   for(const p of added){
    const remove=node('button','Undo '+p.name+' · '+p.club);
    remove.disabled=busy;
    remove.onclick=()=>{if(busy)return;pending=pending.filter(c=>c!==p);feedback.textContent='';render()};
    line.append(remove);
   }
   review.append(line);
  }
  if(selected&&data.groups.some(g=>g.id===selected))group.value=selected;
  summary.textContent=populated+' of 14 groups have options · '+pending.length+' unsaved. Save before leaving this section. Add the bonus separately, then validate the sheet.';
  week.disabled=group.disabled=search.disabled=busy;
  save.disabled=busy||!pending.length;
  showChoices();
 }
 async function load(){
  data=null;body.hidden=true;week.disabled=true;note.textContent='Loading Sunday rosters…';
  search.value='';group.replaceChildren();
  try{
   await authorize();if(!current())return;
   data=await rpc('admin_sheet_builder',{p_week:draft});
   if(!current())return;
   if(!data.groups.length){note.textContent='Create the 14 groups below first.';return}
   note.textContent='Choose a group, then add players or defenses. Only eligible Sunday games are listed.';
   render();body.hidden=false;
  }catch{note.textContent='Could not load the sheet. Refresh Selection groups and try again.'}
  finally{week.disabled=false}
 }
 week.onchange=()=>{
  if(pending.length&&!confirm('Discard unsaved options and switch drafts?')){week.value=draft;return}
  draft=week.value;pending=[];feedback.textContent='';
  if(draft)load();else{body.hidden=true;note.textContent=''}
 };
 group.onchange=()=>{search.value='';showChoices()};search.oninput=showChoices;
 save.onclick=async()=>{
  if(!pending.length||busy||!current())return;
  const items=pending.map(({grp,game,player,team})=>({grp,game,player,team}));
  if(!confirm('Save '+items.length+' options to '+week.selectedOptions[0].text+'? The week stays in draft.'))return;
  busy=true;render();feedback.textContent='Saving…';
  try{
   await authorize();if(!current())return;
   const n=await rpc('admin_add_sheet_batch',{p_week:draft,p_items:items});
   if(!current())return;
   if(n!==items.length)throw Error();
   pending=[];busy=false;
   feedback.textContent=n+' saved to draft. Refresh Selection groups before using the individual removal tools.';
   await load();
  }catch{
   busy=false;render();
   feedback.textContent='Save could not be confirmed. Check the saved sheet before retrying. Look for duplicates or roster changes.';
  }
 };
}
