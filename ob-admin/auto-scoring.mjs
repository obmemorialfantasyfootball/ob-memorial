import {reviewScores,boxPlayers} from './score-cache.mjs';
import {automaticPreview,retrievePlayPage} from '../supabase/functions/postseason-nfl-retrieval/espn-assignments.mjs';
import {retrieveSummary} from '../supabase/functions/postseason-nfl-retrieval/espn-summary.mjs';
import {savePreview} from './portal-save.mjs';
import {canonicalTeam} from './teams.mjs';
const sample={external_game_id:'401873114',home:'PHI',away:'IND',kickoff_at:'2026-12-13T18:00:00Z'};
const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
const day=t=>new Date(t).toLocaleDateString('en-US',{timeZone:'America/New_York'});
function points(c){
 const y=c.yards;
 switch(c.event_type){
 case 'passing_td':return 4+2*Math.floor(y/15);
 case 'rushing_td':case 'receiving_td':case 'return_td':case 'defense_return_td':return 8+2*Math.floor(y/10);
 case 'field_goal':return y<20?4:y<30?5:y<40?6:y<50?8:y<60?10:13;
 case 'extra_point':return 1;
 case 'shutout':return 10;
 default:throw Error('Review scoring rules manually.');
 }
}
export async function autoScoring({panel,games,request,rpc,authorize,current}){
 const form=el('form'),pick=el('select'),load=el('button','Retrieve scoring'),msg=el('p'),out=el('div');
 form.className='schedule-panel auto-scoring';msg.setAttribute('role','status');
 const label=el('label','Game');label.append(pick);
 pick.add(new Option('IND at PHI · Dec 13, 2026 · Read-only replay',''));
 const refresh=el('button','Fetch fresh from ESPN');
 form.append(el('h3','Automatic NFL scoring'),label,load,refresh,msg,out);panel.append(form);
 const teams=await request('/rest/v1/nfl_teams?select=id,abbreviation&limit=100');
 const code=id=>canonicalTeam(teams.find(t=>t.id===id)?.abbreviation);
 for(const game of games.filter(x=>Date.parse(x.kickoff_at)<Date.now()).sort((a,b)=>Date.parse(b.kickoff_at)-Date.parse(a.kickoff_at))){
  if([game.home_team_id,game.away_team_id].every(id=>teams.some(t=>t.id===id)))
   pick.add(new Option(code(game.away_team_id)+' at '+code(game.home_team_id)+' · '+day(game.kickoff_at),game.id));
 }
 const hint=()=>{out.replaceChildren();msg.textContent=pick.value?'Review final scoring before saving.':'Replay uses the ESPN box score. It cannot save scores.'};
 pick.onchange=hint;hint();
 form.onsubmit=async e=>{
  e.preventDefault();if(load.disabled||!current())return;
  const id=pick.value;
  pick.disabled=refresh.disabled=load.disabled=true;out.replaceChildren();msg.textContent='Checking game and play data…';
  try{
   await authorize();if(!current())return;
   let game,expected=sample,roster=[],weeks=[];
   if(id){
    const [records,rows,closed]=await Promise.all([
     request('/rest/v1/nfl_games?select=id,season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at&id=eq.'+encodeURIComponent(id)),
     request('/rest/v1/nfl_game_rosters?select=team_id,player_id,nfl_players(name,external_source,external_player_id)&game_id=eq.'+encodeURIComponent(id)+'&limit=201'),
     request('/rest/v1/weeks?select=id,name,slate_date,contests!inner(season_id,kind)&status=eq.closed&limit=1000')]);
    game=records[0];roster=rows;
    if(game?.id!==id||game.external_source!=='espn'||!/^\d{1,20}$/.test(game.external_game_id))throw Error('Choose an imported ESPN game.');
    if(rows.length>200||rows.some(r=>r.nfl_players?.external_source!=='espn'))throw Error('Check the ESPN roster for this game first.');
    expected={external_game_id:game.external_game_id,home:code(game.home_team_id),away:code(game.away_team_id),kickoff_at:game.kickoff_at};
    weeks=closed.filter(w=>w.contests?.kind==='regular'&&w.contests.season_id===game.season_id&&day(w.slate_date+'T12:00Z')===day(game.kickoff_at));
   }
   if(!current())return;
   const cached=e.submitter===refresh?null:await rpc('admin_nfl_preview',{p_key:'scoring:'+(id||'replay')}).catch(()=>null);
   if(!current())return;
   let players=roster.map(r=>({team:code(r.team_id),external_id:r.nfl_players.external_player_id,name:r.nfl_players.name})),result,missing=[];
   if(cached?.data&&!cached.error&&cached.target?.kind==='scoring'&&(!id||cached.target.game===id)){
    if(id)missing=cached.data.players.filter(p=>!players.some(r=>r.team===p.team&&r.external_id===p.external_id));
    if(!id||missing.length)players=cached.data.players;
    result=reviewScores(cached.data,expected,players);
    out.append(el('p','Server preview retrieved '+new Date(cached.refreshed).toLocaleString()+'.'));
   }else{
    if(await rpc('admin_consume_nfl_retrieval_limit',{})!==true)throw Error('Retrieval limit reached. Try again in ten minutes.');
    const gameId=expected.external_game_id;
    const [payload,page]=await Promise.all([retrieveSummary({id:gameId,enabled:true}),retrievePlayPage(gameId)]);
    if(!current())return;
    if(!id||!players.length){
     players=boxPlayers(payload);
     if(id)missing=players;
    }
    result=automaticPreview({expected,payload,page,roster:players});
   }
   const final={...expected,home_score:result.totals[expected.home],away_score:result.totals[expected.away]};
   const table=el('table'),head=el('tr');table.append(head);
   for(const t of ['Player or team','Event','Yds','Pts'])head.append(el('th',t));
   let total=0;
   for(const c of result.credits){
    const tr=el('tr'),pts=points(c);total+=pts;
    const who=c.player_id===null?c.team+' defense':players.find(p=>p.external_id===c.player_id).name;
    for(const t of [who,c.event_type.replaceAll('_',' '),c.yards??'—',pts])tr.append(el('td',t));
    table.append(tr);
   }
   msg.textContent=expected.away+' '+final.away_score+' · '+expected.home+' '+final.home_score+' — '+result.credits.length+' credits · '+total+' OB points';
   out.append(table,el('p','Projected points using standard OB rules. The total includes all scoring players and teams.'));
   if(!id){out.append(el('strong','Read-only replay. No scores saved.'));return}
   if(missing.length){
    const needed=missing.filter(p=>result.credits.some(c=>c.player_id===p.external_id));
    out.append(el('strong','Saving blocked. Check game roster assignments for '+needed.map(p=>p.name+' ('+p.team+')').join(', ')+'. Retrieve scoring again after roster review.'));
    return;
   }
   if(!weeks.length){out.append(el('p','Saving requires a closed regular contest week for this game date and season.'));return}
   const week=el('select'),reason=el('input'),save=el('button','Save reviewed scoring');
   week.setAttribute('aria-label','Matching closed week');reason.setAttribute('aria-label','Scoring review note');reason.placeholder='Required review note';reason.maxLength=1000;
   for(const w of weeks)week.add(new Option(w.name+' · '+w.slate_date,w.id));
   save.type='button';save.disabled=true;reason.oninput=()=>save.disabled=!reason.value.trim();
   out.append(week,reason,save);
   save.onclick=async()=>{
    const why=reason.value.trim(),w=week.value;
    if(!why||!current()||pick.value!==id||save.disabled||!confirm('Save '+result.credits.length+' credits and the final for '+expected.away+' at '+expected.home+' to '+week.selectedOptions[0].textContent+'? Verification and publication remain separate.'))return;
    pick.disabled=refresh.disabled=load.disabled=save.disabled=reason.disabled=week.disabled=true;
    try{
     await authorize();if(!current())return;
     await savePreview({game,roster,teams,week:w,reason:why,reviewed:true,rpc,preview:{final,credits:result.credits,readyForReview:true}});
     msg.textContent='Scoring saved. Verification and publication are still required.';
    }catch{msg.textContent='Save unconfirmed. Check existing events before retrying.'}
    finally{pick.disabled=refresh.disabled=load.disabled=false}
   };
  }catch(err){msg.textContent='Preview unavailable. '+err.message+' No scores saved.'}
  finally{pick.disabled=refresh.disabled=load.disabled=false}
 };
}
