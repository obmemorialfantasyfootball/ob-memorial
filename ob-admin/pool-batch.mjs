import {lookupByes} from './bye-rosters.mjs';
import {fetchPlayoffTeams} from './playoff-fetch.mjs';
const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
const button=(text,click)=>{const b=el('button',text);b.type='button';b.onclick=click;return b};
const positions=['QB','RB','WR','TE','K','DST'];
const states={identity:'Check player details',duplicate:'Duplicate ESPN identity',missing:'No saved evidence or upcoming game',existing:'Already in pool',conflict:'Different team in pool',ambiguous:'Conflicting game records'};
const blocked={inactive:'Activate the season before loading playoff rosters.',setup:'Lock qualification and initialize the draft first.',teams:'Approve all 14 playoff teams first.',locked:'The draft pool is locked. No additions are allowed.'};
export function matching(rows,team,pos,query){
 const q=query.trim().toLowerCase();
 return rows.filter(r=>(!team||r.team===team)&&(!pos||r.position===pos)&&
  (r.name+' '+r.team+' '+r.position).toLowerCase().includes(q));
}
export function breakdown(rows){
 return positions.map(k=>[k,rows.filter(r=>r.position===k).length]).filter(([,n])=>n).map(([k,n])=>n+' '+k).join(' · ');
}
export function renderPoolBatch({root,season,rpc,authorize,current,invalidate}){
 const section=el('section'),out=el('div'),status=el('p'),receipt=el('p');
 section.className='pool-batch';status.setAttribute('role','status');receipt.setAttribute('role','status');
 const load=button('Load playoff rosters',()=>run());
 const fetchAll=button('Fetch all 14 ESPN rosters',()=>run(null,'fresh'));
 const bye=button('Check bye teams',()=>run(null,'bye'));
 const retry=button('Retry missing teams',()=>run(null,'retry'));retry.hidden=true;
 let cache=new Map(),started=0,pending=0;
 section.append(el('h3','Bulk draft pool selection'),el('p','Fetch the active ESPN players for every approved team or load saved game rosters. Review assignments before adding players.'),fetchAll,retry,load,bye,receipt,status,out);
 root.append(section);
 let generation=0;
 season.addEventListener('change',()=>{generation++;cache=new Map();started=pending=0;retry.hidden=true;bye.disabled=fetchAll.disabled=retry.disabled=false;out.replaceChildren();status.textContent=receipt.textContent='';load.disabled=false});
 async function run(batch,mode,year){
  if(!current()||load.disabled)return;
  const s=season.value;
  if(!s){status.textContent='Choose a season first.';return}
  if(!batch&&pending&&!confirm('Reload rosters and clear '+pending+' selections?'))return;
  pending=0;retry.hidden=true;
  const n=++generation,valid=()=>current()&&n===generation&&s===season.value;
  bye.disabled=fetchAll.disabled=retry.disabled=load.disabled=true;receipt.textContent='';out.replaceChildren();
  status.textContent=batch?'Checking and adding selections…':'Checking saved rosters…';
  try{
   const access=await authorize();if(!valid()||access.role!=='owner')return;
   if(mode==='bye'){
    if(batch){
     invalidate();
     const result=await rpc('owner_add_bye_players',{p_season:s,p_rows:batch});
     if(!valid())return;
     if(result.added!==batch.length)throw Error();
     receipt.textContent='Added '+result.added+' from bye teams. No game assignments created.';
     season.dispatchEvent(new Event('pool-updated'));
    }
    status.textContent='Checking the Wild Card schedule and both ESPN rosters…';
    const preview=await lookupByes(s,rpc,valid);
    if(!valid())return;
    status.textContent=preview.message;
    if(preview.rows)picker(preview.rows,'bye');
    return;
   }
   if(batch){
    invalidate();
    if(mode&&Date.now()-started>600000){status.textContent='ESPN review expired. Fetch fresh rosters before adding.';return}
    const result=mode?await rpc('owner_confirm_playoff_rosters',{p_season:s,p_rows:batch,p_year:year}):await rpc('owner_add_pool_batch',{p_season:s,p_rows:batch});
    if(!valid())return;
    if(result.added!==batch.length)throw Error();
    receipt.textContent='Added '+result.added+' to the draft pool · '+result.players+' players verified · '+result.defenses+' defenses.';
    season.dispatchEvent(new Event('pool-updated'));
   }
   let data=mode?await rpc('owner_playoff_rosters',{p_season:s,p_players:[]}):await rpc('owner_pool_options',{p_season:s});
   if(!valid())return;
   if(data.status!=='ready'){status.textContent=blocked[data.status]||'Roster unavailable.';return}
   status.textContent='';
   if(mode){
    if(mode==='fresh'||Date.now()-started>600000){cache=new Map();started=Date.now()}
    const teams=data.rows.filter(r=>r.position==='DST').map(r=>r.team);
    status.textContent='Fetching ESPN rosters…';
    const result=await fetchPlayoffTeams({teams,year:data.year,cache,current:valid,
     consume:async()=>await rpc('admin_consume_nfl_retrieval_limit',{})===true,
     progress:i=>{status.textContent='Checked '+i+' of 14 teams…'}});
    if(!valid())return;
    data=await rpc('owner_playoff_rosters',{p_season:s,p_players:result.players});
    if(!valid())return;
    if(data.status!=='ready'){status.textContent=blocked[data.status]||'Roster unavailable.';return}
    retry.hidden=!result.missing.length;
    status.textContent=(14-result.missing.length)+' of 14 teams loaded · '+result.players.length+' players'+
     (result.missing.length?' · Missing '+result.missing.join(', ')+'. '+(result.limited?'Lookup limit reached. Retry in ten minutes.':'Check season and retry missing teams.'):'');
   }
   picker(data.rows,mode,data.year);
  }catch{
   if(valid())status.textContent=mode==='bye'&&batch&&!receipt.textContent?'Addition not confirmed. Check bye teams again to refresh expired or changed rosters.':batch&&!receipt.textContent?'Addition not confirmed. Reload rosters to check the pool before retrying.':'Could not refresh rosters. Try loading again.';
  }finally{if(valid())bye.disabled=fetchAll.disabled=retry.disabled=load.disabled=false}
 }
 function picker(rows,mode,year){
  const isBye=mode==='bye';
  const chosen=new Set(),filters=el('div'),work=el('div'),review=el('div'),list=el('div'),count=el('p');
  filters.className='pool-filters';list.className='pool-list';count.setAttribute('role','status');
  function field(label,input){
   const l=el('label',label);l.append(input);filters.append(l);return input;
  }
  function select(label,values){
   const node=field(label,el('select'));node.add(new Option('All',''));
   for(const v of values)node.add(new Option(v,v));return node;
  }
  const clubs=[...new Set(rows.map(r=>r.team))].sort();
  const team=select('Playoff team',clubs),pos=select('Pool position',isBye?positions.slice(0,-1):positions),query=field('Find player',el('input'));query.type='search';
  const missing=clubs.filter(t=>!rows.some(r=>r.team===t&&r.player_id));
  if(isBye)work.append(el('p','These teams sit out the Wild Card round. Check eligibility and injuries before adding players. Roster checks expire after ten minutes.'));
  else if(mode)work.append(el('p','For teams without an opponent, use Check bye teams after approving the six Wild Card games. Saved evidence is reused. Proposed assignments are for the next saved game. Active status does not guarantee game participation. Review each team and date.'));
  else work.append(el('p','Each date is the latest saved game for that player. Check for trades and injuries before adding.'));
  if(!mode&&missing.length)work.append(el('p','No eligible players loaded for '+missing.join(', ')+'. Import game rosters under NFL games first.'));
  let visible=[];
  const all=button('Select visible',()=>toggle(true)),none=button('Deselect visible',()=>toggle(false));
  const clear=button('Clear all',()=>{chosen.clear();draw()});
  const next=button('Review selections',()=>{
   const batch=rows.filter(r=>chosen.has(r));if(!batch.length)return;
   work.hidden=true;review.hidden=false;
   const back=button('Edit selections',()=>{review.hidden=true;work.hidden=false;next.focus()});
   const add=button('Add '+batch.length+' to draft pool',()=>{if(!review.hidden&&out.contains(review))run(batch,isBye?'bye':mode?'cached':null,year)});
   const items=el('ol');items.className='pool-list';
   for(const r of batch)items.append(el('li',describe(r)));
   const assignments=batch.filter(r=>r.assign);
   if(isBye)add.textContent='Approve and add '+batch.length+' from bye teams';
   if(assignments.length)add.textContent='Confirm '+assignments.length+' game assignments and add '+batch.length+' to pool';
   review.replaceChildren(el('h3','Review all '+batch.length+' selections'),el('p',breakdown(batch)),
    ...(isBye?[el('strong','Approve the listed ESPN team memberships for draft eligibility only. This creates no game assignments.')]:[]),
    ...(assignments.length?[el('strong','Confirm these players belong on the listed game rosters. This saves '+assignments.length+' game assignments and updates the player directory.')]:[]),
    el('p','Includes selections from every filter. Existing entries will stay unchanged. This does not lock the pool or send invitations.'),items,back,add);
   back.focus({preventScroll:true});review.scrollIntoView({block:'nearest'});
  });
  function describe(r){return r.team+' · '+r.position+' · '+r.name+(r.assign?' · Proposed vs '+r.opponent+' · '+r.game_date:r.game_date?' · '+r.game_date:'')}
  function toggle(on){for(const r of visible)if(r.state==='available'){if(on)chosen.add(r);else chosen.delete(r)}draw()}
  function update(){
   const available=visible.filter(r=>r.state==='available'),picked=available.filter(r=>chosen.has(r)).length;
   pending=chosen.size;
   count.textContent=chosen.size+' selected overall · '+picked+' selected here · '+available.length+' available · '+visible.filter(r=>r.state==='existing').length+' already in pool';
   all.disabled=available.length===picked;none.disabled=!picked;next.disabled=clear.disabled=!chosen.size;
  }
  function draw(){
   visible=matching(rows,team.value,pos.value,query.value);list.replaceChildren();
   if(!visible.length)list.append(el('p','No matching players or defenses.'));
   for(const r of visible){
    const l=el('label'),box=el('input');box.type='checkbox';box.checked=chosen.has(r);box.disabled=r.state!=='available';
    box.onchange=()=>{if(box.checked)chosen.add(r);else chosen.delete(r);update()};
    l.append(box,el('span',describe(r)+(box.disabled?' · '+(states[r.state]||'Unavailable'):'')));list.append(l);
   }
   update();
  }
  team.onchange=pos.onchange=query.oninput=draw;
  work.append(filters,count,all,none,clear,list,next);out.replaceChildren(work,review);draw();
 }
}
