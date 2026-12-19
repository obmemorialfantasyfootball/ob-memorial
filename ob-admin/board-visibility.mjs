export function visibility(panel,seasons,rpc,authorize,current){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node};
 const box=el('section'), season=el('select'), people=el('select'), alias=el('input'), save=el('button','Show on public standings'), hide=el('button','Hide from public standings'), msg=el('p');
 msg.setAttribute('role','status');
 season.add(new Option('Choose a season',''));
 for(const s of seasons)season.add(new Option(String(s.year),s.id));
 alias.maxLength=40;
 box.append(el('h3','Public standings visibility'),el('p','Everyone starts hidden. An approved name appears on all published regular-season boards for that season. Hiding a name preserves private scores.'));
 for(const [label,input] of [['Standings season',season],['Participant and current visibility',people],['Public display name',alias]]){
  const l=el('label',label);l.append(input);box.append(l);
 }
 box.append(save,hide,msg);panel.append(box);
 let roster=[],busy=false;
 const selected=()=>roster.find(p=>p.id===people.value);
 function sync(){
  season.disabled=busy;people.disabled=busy||!roster.length;
  alias.disabled=busy||!selected();save.disabled=alias.disabled||!alias.value.trim();
  hide.disabled=busy||!selected()?.alias;
 }
 function pick(){alias.value=selected()?.alias||'';msg.textContent='';sync()}
 async function update(mode){
  if(busy)return;
  const id=people.value,p_season=season.value,p_alias=mode==='hide'?null:alias.value.trim();
  if(mode&&(!selected()||!confirm(p_alias?'Show '+selected().name+' publicly as '+p_alias+' for this season?':'Hide '+selected().name+' from this season’s public results?')))return;
  busy=true;sync();msg.textContent='Loading…';
  try{
   await authorize();if(!current())return;
   if(mode)await rpc('owner_set_board_alias',{p_season,p_participant:id,p_alias});
   roster=p_season?await rpc('owner_board_roster',{p_season}):[];
   if(!current())return;
   people.replaceChildren(new Option('Choose a participant',''));
   for(const p of roster)people.add(new Option(p.name+' · '+(p.alias||'Hidden')+' · '+p.id.slice(0,8),p.id));
   if(mode)people.value=id;
   pick();msg.textContent=mode?'Visibility saved.':p_season&&!roster.length?'No entries this season.':'';
  }catch{
   roster=[];people.replaceChildren();alias.value='';
   msg.textContent='Could not verify visibility. Reload Seasons and check for a unique name using letters, numbers, spaces or simple punctuation.';
  }finally{busy=false;sync()}
 }
 season.onchange=()=>update();people.onchange=pick;alias.oninput=sync;
 save.onclick=()=>update('show');hide.onclick=()=>update('hide');sync();
}
