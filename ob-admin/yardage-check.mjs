import {canonicalTeam} from '../supabase/functions/postseason-nfl-retrieval/teams.mjs';
import {correctionArgs} from './postseason-corrections.mjs';
export const fields=['passing','rushing','receiving'];
const digits=x=>typeof x==='string'&&/^\d{1,20}$/.test(x);
const valid=x=>Number.isInteger(x)&&Math.abs(x)<=999;
const el=(tag,t)=>Object.assign(document.createElement(tag),{textContent:t});
export function boxURL(id){
 if(!digits(id))throw Error('Invalid ESPN game');
 return 'https://www.espn.com/nfl/boxscore/_/gameId/'+id;
}
export function scoreLink(id){
 const a=el('a','Open ESPN box score ↗');
 a.href=boxURL(id);a.target='_blank';a.rel='noopener noreferrer';return a;
}
const base='https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/';
function path(event,team,player){
 if(![event,team,player].every(digits))throw Error('Missing ESPN identity');
 return base+event+'/competitions/'+event+'/competitors/'+team+'/roster/'+player+'/statistics/0';
}
export function parseGameStats(data,event,team,player){
 const url=path(event,team,player);
 const match=(ref,expected)=>typeof ref==='string'&&ref.split('?')[0].replace(/^http:/,'https:')===expected;
 if(!match(data?.$ref,url)||!match(data.competition?.$ref,url.split('/competitors/')[0])||
    data.splits?.name!=='game'||data.splits.id!=='0'||!Array.isArray(data.splits.categories))throw Error('Unverified player game');
 const values={};
 for(const k of fields){
  const entries=data.splits.categories.filter(c=>c.name===k);
  if(entries.length>1)throw Error('Duplicate category');
  const stats=entries.length?entries[0].stats.filter(x=>x.name===k+'Yards'):[];
  if(stats.length>1||stats.length&&!valid(stats[0].value))throw Error('Unverified yardage');
  if(stats.length)values[k]=stats[0].value;
 }
 return values;
}
export async function verifyGame(r,header,rows,current,fetcher=fetch){
 const stats=new Map(),teams=new Map(),event=r.external_game_id;
 try{
  if(header?.id!==event||header.competitions.length!==1)return stats;
  const c=header.competitions[0];
  if(c.id!==event||c.competitors.length!==2)return stats;
  for(const x of c.competitors)teams.set(canonicalTeam(x.team.abbreviation),x.team.id);
  if(!teams.has(r.home_team)||!teams.has(r.away_team)||new Set(teams.values()).size!==2)return stats;
 }catch{return stats}
 const drafted=new Set(r.required_players),reported=new Set(rows.filter(x=>fields.some(k=>valid(x[k]))).map(x=>x.player_id));
 const queue=r.roster.filter(x=>drafted.has(x.player_id)||reported.has(x.player_id)).sort((a,b)=>Number(drafted.has(b.player_id))-Number(drafted.has(a.player_id)));
 const signal=AbortSignal.timeout(12000);
 async function worker(){
  while(queue.length&&current()&&!signal.aborted){
   const p=queue.shift(),args=[event,teams.get(p.team),p.external_player_id];
   try{
    const res=await fetcher(path(...args),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',signal});
    if(!res.ok)continue;
    const reader=res.body.getReader(),decoder=new TextDecoder();let size=0,body='';
    try{while(true){const {done,value}=await reader.read();if(done)break;
     size+=value.length;if(size>512000)throw Error('Player response too large');body+=decoder.decode(value,{stream:true});
    }}finally{await reader.cancel().catch(()=>{})}
    stats.set(p.player_id,parseGameStats(JSON.parse(body+decoder.decode()),...args));
   }catch{/* Missing corroboration never implies zero. */}
  }
 }
 await Promise.all(Array.from({length:4},worker));return stats;
}
export function compare(row,detail={},saved){
 const missing=[],conflicts=[],changes=[],suggestions={};
 const evidence=fields.some(k=>valid(row[k])||valid(detail[k])&&detail[k]!==0);
 for(const key of fields){
  const a=row[key],b=detail[key],old=saved?.[key];
  if(valid(a)&&valid(b)&&a!==b){conflicts.push({key,a,b});continue}
  if(!valid(a)){
   if(!valid(b)||!evidence){missing.push(key);continue}
   suggestions[key]=b;
  }
  const proposed=a??b;
  if(saved&&valid(proposed)&&old!==proposed)changes.push({key,old,proposed});
 }
 return {missing,conflicts,changes,suggestions};
}
export function renderChecks(box,{requirements:r,preview:p,audit:a,verified,saved},ctx){
 const old=new Map(saved.map(x=>[x.player_id,x])),names=new Map(r.roster.map(x=>[x.player_id,x.name+' · '+x.team]));
 const drafted=new Set(r.required_players),summary=el('p',''),reviews=new Map();
 box.append(summary);
 let gaps=0,conflicts=0,changes=0,suggested=0;
 for(const row of [...p.yardage].sort((x,y)=>Number(drafted.has(y.player_id))-Number(drafted.has(x.player_id)))){
  const id=row.player_id,record=old.get(id),check=compare(row,verified.get(id),record);
  reviews.set(id,check);
  const {missing,conflicts:disputes,changes:diff,suggestions}=check;
  gaps+=missing.length;conflicts+=disputes.length;changes+=diff.length;suggested+=Object.keys(suggestions).length;
  const absent=r.existing_yardage_count>0&&!record;
  if(!disputes.length&&!diff.length&&!absent&&!(record&&missing.length))continue;
  const card=el('div','');card.className='yardage-alert';
  card.append(el('strong',names.get(id)+(drafted.has(id)?' · Drafted':'')));
  if(absent)card.append(el('p','No saved player record. Review the original import.'));
  if(record&&missing.length)card.append(el('p','Missing ESPN evidence for '+missing.join(', ')+'. Saved values retained.'));
  for(const d of disputes)card.append(el('p','Conflict · '+d.key+' · ESPN box score '+d.a+' vs. player stats '+d.b+'. Verify against the gamebook.'));
  for(const d of diff)card.append(el('p',d.key+' · saved '+d.old+' → ESPN '+d.proposed));
  if(record&&diff.length&&!disputes.length&&ctx.owner&&a.reconciled&&p.readyForReview&&
   p.issues.every(x=>x.reason==='Verify missing yardage')&&fields.every(k=>valid(record[k]))&&
   r.home_score===p.final.home_score&&r.away_score===p.final.away_score){
   const apply=el('button','Approve ESPN correction'),status=el('p','');
   apply.type='button';card.append(apply,status);
   apply.onclick=async()=>{
    if(!ctx.current()||apply.disabled)return;
    apply.disabled=true;status.textContent='Checking owner access…';
    try{
     const values={...record,player:id,source:'espn',reason:'Verified ESPN yardage · '+boxURL(r.external_game_id)+' · '+diff.map(d=>d.key+' '+d.old+' to '+d.proposed).join(', ')};
     for(const d of diff)values[d.key]=d.proposed;
     const args=correctionArgs('yardage',ctx.season,r.game_id,values,record);
     const access=await ctx.authorize();
     if(!ctx.current()||access.role!=='owner')throw Error();
     ctx.invalidate();
     await ctx.rpc('admin_correct_postseason_yardage',args);
     if(ctx.current()){ctx.invalidate();status.textContent='Correction saved. Preview game points again before approval.'}
    }catch{status.textContent='Correction unconfirmed. Retrieve again to check the saved values.'}
   };
  }else if(record&&(diff.length||disputes.length))card.append(el('p','Review the game and use Correct player yardage if necessary.'));
  box.append(card);
 }
 summary.textContent='Player reports checked for '+verified.size+' of '+p.yardage.length+' players · '+conflicts+' conflicting fields · '+gaps+' missing values · '+(r.existing_yardage_count?changes+' saved differences':suggested+' suggested values');
 if(verified.size<p.yardage.length)box.append(el('p','Some player reports were unavailable or had no matching box-score entry. Verify unresolved values manually.'));
 return reviews;
}
