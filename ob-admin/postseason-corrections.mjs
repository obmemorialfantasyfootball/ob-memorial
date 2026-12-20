const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function id(v){if(!uuid.test(v??''))throw Error('Valid record ID required');return v.toLowerCase()}
function int(v,min,max){if(typeof v!=='number'||!Number.isInteger(v)||v<min||v>max)throw Error('Invalid integer');return v}
function str(v,max){if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error('Required text invalid');return v.trim()}
export function batchArgs(s,g,source,rows){if(!Array.isArray(rows)||!rows.length||rows.length>200)throw Error('Supply 1–200 rows');const seen=new Set();const clean=rows.map(r=>{const player_id=id(r.player_id);if(seen.has(player_id))throw Error('Duplicate player');seen.add(player_id);return {player_id,passing:int(r.passing,-999,999),rushing:int(r.rushing,-999,999),receiving:int(r.receiving,-999,999)}});return {p_season:id(s),p_game:id(g),p_source:str(source,100),p_rows:clean}}
export function correctionArgs(kind,s,g,v,snapshot){const base={p_season:id(s),p_game:id(g),p_reason:str(v.reason,1000)};if(kind==='final'){const h=int(v.home,0,999),a=int(v.away,0,999);if(h===a)throw Error('Tied final score');return {...base,p_old_home:int(v.old_home,0,999),p_old_away:int(v.old_away,0,999),p_home:h,p_away:a}}if(!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot))throw Error('Load current snapshot first');if(kind==='reopen')return {...base,p_expected:structuredClone(snapshot)};if(kind==='yardage'){if(snapshot.player_id!==id(v.player)||snapshot.game_id!==id(g)||snapshot.season_id!==id(s))throw Error('Snapshot mismatch');return {...base,p_player:id(v.player),p_expected:structuredClone(snapshot),p_pass:int(v.passing,-999,999),p_rush:int(v.rushing,-999,999),p_receive:int(v.receiving,-999,999),p_source:str(v.source,100)}}throw Error('Unknown correction')}
export function renderCorrections({panel,season,game,access,rpc,authorize,current,invalidate}){const make=(tag,t)=>{const e=document.createElement(tag);if(t)e.textContent=t;return e};const root=make('section');root.className='actions';root.append(make('h2','Postseason statistics and corrections'));panel.append(root);let busy=false;function form(label,fields,fn){const f=make('form');f.append(make('h3',label));const inputs={};for(const [name,caption,type] of fields){const l=make('label',caption),i=make(name==='player'?'select':type==='json'?'textarea':'input');if(type==='number'){i.type='number';i.step='1'}i.required=true;l.append(i);f.append(l);inputs[name]=i}const b=make('button',label),out=make('p');
let version=0,previous=null;
if(inputs.player){
 b.disabled=true;
 inputs.player.onchange=async()=>{
  const n=++version,s=season.value,g=game.value,player=inputs.player.value;
  previous=null;b.disabled=true;out.textContent='';
  for(const key of ['passing','rushing','receiving','source','reason'])inputs[key].value='';
  if(!player)return;
  try{
   const row=await rpc('admin_get_postseason_yardage_record',{p_season:s,p_game:g,p_player:player});
   if(n!==version||!current())return;
   if(!row||row.game_id!==g||row.season_id!==s||row.player_id!==player)throw Error('Import player statistics first.');
   for(const key of ['passing','rushing','receiving'])inputs[key].value=row[key]??'';
   previous=row;b.disabled=false;
   out.textContent='Saved yards loaded. Enter the corrected values and source.';
  }catch(e){if(n===version)out.textContent=e.message}
 };
}

const reset=async()=>{
 const n=++version,s=season.value,g=game.value;
 f.reset();out.textContent='';previous=null;if(inputs.player)b.disabled=true;
 if(!inputs.player)return;
 inputs.player.replaceChildren(new Option('Choose a player',''));
 if(!s||!g)return;
 try{
  const info=await rpc('admin_get_postseason_scoring_requirements',{p_season:s,p_game:g});
  if(n!==version||!current())return;
  for(const row of info.roster)inputs.player.add(new Option(row.name+' · '+row.team,row.player_id));
 }catch{if(n===version)out.textContent='Select an approved playoff game to load players.'}
};
season.addEventListener('change',reset);game.addEventListener('change',reset);
out.setAttribute('role','status');f.append(b,out);root.append(f);f.onsubmit=async e=>{e.preventDefault();if(busy||!current())return;const s=season.value,g=game.value,start=version;busy=true;b.disabled=true;try{const v=Object.fromEntries(fields.map(([n,c,t])=>[n,t==='number'?int(Number(inputs[n].value),-999,999):t==='json'?JSON.parse(inputs[n].value):inputs[n].value]));const check=async()=>{const a=await authorize();if(!current()||start!==version||s!==season.value||g!==game.value)throw Error('Selection changed');return a};await check();const [name,args]=await fn(s,g,v,check,previous);if(!confirm(label+'?'))return;invalidate();const a=await check();if(name!=='admin_import_postseason_yardage'&&a.role!=='owner')throw Error('Owner required');await rpc(name,args);if(current()&&start===version&&s===season.value&&g===game.value){if(inputs.player)previous=null;out.textContent='Completed. Refresh scoring preview.'}}catch(e){if(current())out.textContent='Not confirmed: '+e.message}finally{busy=false;b.disabled=!!inputs.player&&!previous}}}form('Import reviewed yardage',[['source','Source','text'],['rows','Reviewed JSON rows (player_id, passing, rushing, receiving)','json']],async(s,g,v)=>['admin_import_postseason_yardage',batchArgs(s,g,v.source,v.rows)]);if(access.role!=='owner')return;form('Correct player yardage',[['player','Player to correct','text'],['passing','Passing','number'],['rushing','Rushing','number'],['receiving','Receiving','number'],['source','Source','text'],['reason','Reason','text']],async(s,g,v,check,j)=>{
 if(!j||!confirm('Change passing, rushing and receiving yards from '+[j.passing,j.rushing,j.receiving].join(' / ')+' to '+[v.passing,v.rushing,v.receiving].join(' / ')+'?'))throw Error('Correction cancelled');
 return ['admin_correct_postseason_yardage',correctionArgs('yardage',s,g,v,j)]});form('Correct final score',[['old_home','Previous home score','number'],['old_away','Previous away score','number'],['home','Correct home score','number'],['away','Correct away score','number'],['reason','Reason','text']],async(s,g,v)=>['admin_correct_postseason_final_score',correctionArgs('final',s,g,v)]);form('Reopen approved game',[['reason','Reason','text']],async(s,g,v)=>{
 const info=await rpc('admin_get_postseason_scoring_requirements',{p_season:id(s),p_game:id(g)});
 if(!info.scoring_approved)throw Error('Game is not approved.');
 const points=await rpc('admin_preview_postseason_game_points',{p_season:s,p_game:g});
 if(!confirm('Reopen '+info.away_team+' at '+info.home_team+' for corrections? You must approve the corrected points again.'))throw Error('Cancelled');
 return ['admin_reopen_postseason_game',correctionArgs('reopen',s,g,v,points)]
})}
