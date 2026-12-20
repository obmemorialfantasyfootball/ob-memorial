import {cachedPreview} from './preview-cache.mjs';
import {loadTeam} from './team-lookup.mjs';
const when=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export function matchupPanel({panel,rpc,authorize,current}){
 const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
 const root=el('section'),menu=el('select'),label=el('label','Upcoming Sunday matchup'),refresh=el('button','Refresh matchups'),load=el('button','Find both rosters'),msg=el('p'),list=el('div');
 const fresh=el('button','Fetch latest rosters');
 root.className='schedule-panel matchup';msg.setAttribute('role','status');label.append(menu);
 root.append(el('h2','Game roster review'),el('p','Review both teams before adding players to the weekly sheet. ESPN’s active roster does not guarantee game-day availability.'),label,refresh,load,fresh,msg,list);
 panel.append(root);
 let games=[],busy=false;
 function lock(value){
  busy=value;refresh.disabled=value;menu.disabled=value||!games.length;fresh.disabled=load.disabled=value||!menu.value;
 }
 function clear(){list.replaceChildren();msg.textContent='';fresh.disabled=load.disabled=!menu.value}
 menu.onchange=clear;
 async function update(){
  if(busy)return;
  const previous=menu.value;
  clear();lock(true);menu.replaceChildren();games=[];
  try{
   await authorize();if(!current())return;
   games=await rpc('admin_upcoming_matchups',{});
   if(!current())return;
   menu.add(new Option('Choose a game',''));
   for(const g of games)menu.add(new Option(g.away+' at '+g.home+' · '+when.format(new Date(g.kickoff))+' · '+g.assigned.length+' saved',g.id));
   if(games.some(g=>g.id===previous))menu.value=previous;
   else if(games.length===1)menu.value=games[0].id;
   if(!games.length)msg.textContent='Import an upcoming Sunday game first, then refresh matchups.';
  }catch{msg.textContent='Could not load games. Refresh matchups to retry.'}
  finally{lock(false)}
 }
 refresh.onclick=update;
 fresh.onclick=load.onclick=async event=>{
  const g=games.find(x=>x.id===menu.value);
  if(!g||busy)return;
  lock(true);list.replaceChildren();msg.textContent='Checking '+g.away+' and '+g.home+'…';
  try{
   await authorize();if(!current())return;
   if(Date.parse(g.kickoff)<=Date.now())throw Error('Kickoff has passed. Refresh matchups.');
   const teams=[g.away,g.home];
   const cache=event.target===fresh?null:await cachedPreview(rpc,'roster:'+g.id,g);
   if(!current())return;
   if(!cache)for(const club of teams){
    if(await rpc('admin_consume_nfl_retrieval_limit',{})!==true)throw Error('Lookup limit reached. Try again in ten minutes.');
    if(!current())return;
   }
   const rosters=cache?.data.rosters??await Promise.all(teams.map(t=>loadTeam(t)));
   if(!current())return;
   if(rosters.some(r=>r.year!==g.year))throw Error('The ESPN season does not match this game. Check the schedule.');
   const players=rosters.flatMap((r,i)=>r.players.map(p=>({...p,club:teams[i]})));
   const ids=players.map(p=>p.external_id);
   const directory=await rpc('admin_lookup_player_ids',{p_source:'espn',p_ids:[...new Set(ids)]});
   if(!current())return;
   const fields=el('div'),save=el('button'),summary=el('p'),choices=[];
   fields.className='matchup-teams';
   const selected=()=>choices.filter(x=>x.box.checked).map(x=>x.p);
   const count=()=>{save.disabled=busy||!selected().length;save.textContent='Save reviewed players ('+selected().length+')'};
   let saved=0,conflicts=0;
   for(const club of teams){
    const field=el('fieldset'),all=el('button','Select available'),none=el('button','Clear team');
    field.append(el('legend',club),all,none);
    for(const p of players.filter(p=>p.club===club)){
     const prior=g.assigned.find(a=>a.external_id===p.external_id);
     const existing=directory.find(a=>a.external_id===p.external_id&&a.player_id);
     const conflict=ids.indexOf(p.external_id)!==ids.lastIndexOf(p.external_id)||prior&&prior.team!==club||
      [existing,prior].some(a=>a&&(a.name!==p.name||a.position!==p.position));
     const row=el('label'),box=el('input');box.type='checkbox';
     if(conflict){box.disabled=true;conflicts++}
     else if(prior){box.disabled=true;saved++}
     else choices.push({box,p});
     row.append(box,' '+p.position+' · '+p.name+(conflict?' · Check identity':prior?' · Already saved':''));field.append(row);
    }
    for(const btn of [all,none])btn.onclick=()=>{for(const c of choices)if(c.p.club===club)c.box.checked=btn===all;count()};
    field.onchange=count;fields.append(field);
   }
   msg.textContent=(cache?.stamp||'')+players.length+' found · '+saved+' already saved · '+conflicts+' need review';
   list.append(fields,save,summary);summary.setAttribute('role','status');
   lock(false);count();
   save.onclick=async()=>{
    const rows=selected();
    if(busy||!current()||!rows.length||menu.value!==g.id)return;
    if(!confirm('Confirm '+rows.length+' reviewed game assignments for '+g.away+' at '+g.home+'? Existing assignments will stay in place.'))return;
    lock(true);save.disabled=true;
    for(const f of fields.children)f.disabled=true;
    try{
     await authorize();if(!current())return;
     const result=await rpc('admin_save_matchup',{p_game:g.id,p_year:g.year,p_kickoff:g.kickoff,p_players:rows});
     if(!current())return;
     if(result.added+result.unchanged!==rows.length)throw Error();
     lock(false);await update();
     if(current())msg.textContent=result.added+' added · '+result.unchanged+' unchanged. Open Selection groups to build the weekly sheet.';
    }catch{
     lock(false);summary.textContent='Save could not be confirmed. Refresh matchups and review current assignments before retrying.';
    }
   };
  }catch(e){msg.textContent='Roster review unavailable. '+e.message}
  finally{lock(false)}
 };
 update();
}
