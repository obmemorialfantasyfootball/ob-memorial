import {scoreLink} from './yardage-check.mjs';
import {renderSuperBowl} from './super-bowl.mjs';
import {guide} from './playoff-guide.mjs';
import {namedPoints} from './playoff-review.mjs';
import {renderDraftGroup} from './draft-group.mjs';
import {renderWildCard} from './wild-card.mjs';
import {renderRankingPlan} from './ranking-plan.mjs';
import {renderRosters} from './draft-review.mjs';
import {qualificationState,qualificationTable} from './qualification.mjs';
import {renderAutoReview} from './postseason-auto-review.mjs';
import {renderDelivery} from './postseason-delivery.mjs';
import {renderEvents} from './postseason-events.mjs';
import {renderCorrections} from './postseason-corrections.mjs';
import {renderInvitations} from './postseason-invitations.mjs';
import {renderDraft} from './postseason-draft.mjs';
import {renderSetup} from './postseason-setup.mjs';
export const publicationActions={intermediate:'admin_publish_postseason_standings',championship:'admin_publish_postseason_championship'};
export const views=[['Qualification','admin_preview_postseason_qualification'],['Draft configuration','admin_get_postseason_draft_config'],['Candidate pool','admin_preview_postseason_pool'],['Submission status','admin_postseason_submission_status'],['Draft readiness','admin_preview_postseason_draft_readiness'],['Playoff schedule','admin_preview_postseason_schedule'],['Postseason standings','admin_preview_postseason_standings']];
export function approvalArgs(season,game,snapshot,reason){if(!season||!snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||typeof reason!=='string'||!reason.trim()||reason.trim().length>1000)throw Error('Review snapshot and enter a reason');return {p_season:season,...(game?{p_game:game}:{}),p_expected:structuredClone(snapshot),p_reason:reason.trim()};}
export async function renderPostseason({panel,seasons,games,teams,access,rpc,authorize,current,renderResult,request}){
 const make=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
 const select=(label,items)=>{const l=make('label',label),s=make('select');for(const [v,t] of [['','Choose…'],...items]){const o=make('option',t);o.value=v;s.append(o)}l.append(s);panel.append(l);return s};
 const season=select('Season',seasons.map(s=>[s.id,`${s.year} — ${s.name}`]));const game=select('Playoff game (must be approved in backend)',[]);const codes=new Map(teams.map(t=>[t.id,t.abbreviation]));
 const reference=make('div');panel.append(reference);
 season.addEventListener('change',()=>reference.replaceChildren());
 game.addEventListener('change',()=>{
  reference.replaceChildren();
  const row=games.find(x=>x.id===game.value&&x.season_id===season.value);
  if(row?.external_source==='espn'&&typeof row.external_game_id==='string'&&/^\d{1,20}$/.test(row.external_game_id))reference.append(scoreLink(row.external_game_id));
 });
 if(access.role==='owner')guide(panel);
 if(access.role==='owner')renderRankingPlan({panel,season,rpc,authorize,current,invalidate});
 if(access.role==='owner')renderDraftGroup({panel,season,authorize,rpc,current,invalidate});
 if(access.role==='owner')renderWildCard({panel,season,rpc,authorize,current,invalidate,games,game,request});
 const out=make('div');out.className='operation-result';out.setAttribute('role','status');const reason=make('input');reason.placeholder='Required approval reason';reason.maxLength=1000;reason.setAttribute('aria-label','Approval reason');let snap=null,seq=0,busy=false;const buttons=[];
 function invalidate(){seq++;snap=null;out.replaceChildren();approve.disabled=true;}
 season.onchange=()=>{invalidate();game.replaceChildren();for(const [v,t] of [['','Choose…'],...games.filter(g=>g.season_id===season.value).map(g=>[g.id,`${codes.get(g.away_team_id)} at ${codes.get(g.home_team_id)} — ${g.kickoff_at}`])]){const o=make('option',t);o.value=v;game.append(o)}};game.onchange=invalidate;
 async function run(name,withGame=false,approval=null){if(busy||!current())return;invalidate();const n=seq,s=season.value,g=withGame?game.value:null;if(!s||(withGame&&!g)){out.textContent='Choose season and required game.';return}busy=true;buttons.forEach(b=>b.disabled=true);try{await authorize();if(!current()||n!==seq)return;const result=await rpc(name,{p_season:s,...(withGame?{p_game:g}:{})});if(!current()||n!==seq)return;if(name==='admin_preview_postseason_qualification'){
 const locked=await rpc('admin_get_locked_postseason_qualification',{p_season:s});
 if(!current()||n!==seq)return;
 const state=qualificationState(result,locked,seasons.some(row=>row.id===s&&row.status==='active'));
 out.replaceChildren(qualificationTable(state));
 if(!state.ready)return;
 reason.value='';
}else if(name==='admin_preview_postseason_standings'){
 const rows=result.standings,games=result.approved_games;
 if(!Array.isArray(rows)||!Number.isInteger(games)||games<0||games>13)throw Error('Refresh the standings.');
 out.replaceChildren(make('h3',games+' of 13 games approved'),renderResult(rows.map(x=>({rank:x.provisional_rank,participant:x.participant_name,points:x.total}))));
 reason.value='';
 if(approval){
  if(rows.length!==10||!games){out.append(make('p','Review all ten rosters and at least one approved game before publication.'));return}
  if(approval===publicationActions.championship){
   if(games!==13){out.append(make('p','Approve all 13 games before publishing the championship.'));return}
   const leaders=rows.filter(x=>x.provisional_rank===1);
   if(leaders.length!==1){out.append(make('p','First place is tied. Championship publication is blocked pending a ruling.'));return}
   out.append(make('strong','Champion pending publication · '+leaders[0].participant_name),make('p','Publish the latest standings and game results first. Final publication locks scoring changes.'));
  }
 }
}else if(name==='admin_simulate_postseason_draft'){
 if(result.status==='preferences_exhausted'){
  out.textContent='No remaining ranked '+result.position+' in round '+result.round+', turn '+result.turn+'. '+result.assigned_count+' picks simulated. Approval is blocked.';return;
 }
 const [entrants,pool]=await Promise.all(['admin_postseason_submission_status','admin_list_postseason_candidates'].map(fn=>rpc(fn,{p_season:s})));
 if(!current()||n!==seq)return;
 out.replaceChildren(renderRosters(result,entrants,pool));reason.value='';
 }else if(name==='admin_preview_postseason_game_points'){
 const info=await rpc('admin_get_postseason_scoring_requirements',{p_season:s,p_game:g});
 if(!current()||n!==seq)return;
 out.replaceChildren(namedPoints(result,info.roster,teams,renderResult));reason.value='';
 if(info.scoring_approved||info.required_players.some(id=>!result.players.some(x=>x.player_id===id&&x.total!=null))){
  out.prepend(make('p',info.scoring_approved?'Game already approved. Reopen to correct it.':'Review missing player yardage before approval.'));return;
 }
}else out.replaceChildren(renderResult(result));if(approval&&access.role==='owner'&&result&&typeof result==='object'){snap={s,g,result,approval};approve.textContent=approval==='admin_approve_postseason_game_points'?'Approve reviewed game points':approval==='admin_approve_postseason_draft'?'Approve 90 reviewed picks':approval==='admin_lock_postseason_qualification'?'Lock these 10 participants':approval===publicationActions.intermediate?'Publish standings and game results':approval===publicationActions.championship?'Publish final championship':'Approve displayed snapshot';approve.disabled=false}}catch(e){if(current()&&n===seq)out.textContent=e.message}finally{busy=false;buttons.forEach(b=>b.disabled=false)}}
 function button(label,fn){const b=make('button',label);b.type='button';b.onclick=fn;buttons.push(b);panel.append(b)}
 for(const [label,name] of views)button(label,()=>run(name,false,null));if(access.role==='owner'){button('Preview standings for public update',()=>run('admin_preview_postseason_standings',false,publicationActions.intermediate));button('Preview final championship for publication',()=>run('admin_preview_postseason_standings',false,publicationActions.championship));button('Preview qualification for approval',()=>run('admin_preview_postseason_qualification',false,'admin_lock_postseason_qualification'));button('Simulate draft for approval',()=>run('admin_simulate_postseason_draft',false,'admin_approve_postseason_draft'));}button('Preview game points',()=>run('admin_preview_postseason_game_points',true,'admin_approve_postseason_game_points'));
 const approve=make('button','Approve displayed snapshot');approve.type='button';approve.disabled=true;approve.onclick=async()=>{if(busy||!snap||!current()||access.role!=='owner')return;const x=snap;let args;try{args=approvalArgs(x.s,x.g,x.result,reason.value)}catch(e){out.append(make('p',e.message));return}if(!confirm(({'admin_lock_postseason_qualification':'Lock these 10 participants for the selected season? This does not send invitations.','admin_approve_postseason_draft':'Approve exact draft allocation?','admin_approve_postseason_game_points':'Approve reviewed game points?','admin_publish_postseason_standings':'Publish reviewed standings and game results publicly?','admin_publish_postseason_championship':'Publish official championship standings?'})[x.approval]))return;busy=true;invalidate();buttons.forEach(b=>b.disabled=true);const n=seq;try{await authorize();if(!current()||n!==seq)return;await rpc(x.approval,args);if(current()&&n===seq){
 if(x.approval==='admin_lock_postseason_qualification'){
  const locked=await rpc('admin_get_locked_postseason_qualification',{p_season:x.s});
  if(!current()||n!==seq)return;
  if(!locked)throw Error('Lock not verified.');
  out.replaceChildren(qualificationTable(qualificationState(x.result,locked,true)));
 }else out.textContent='Completed. Refresh the preview to verify.';
}}catch(e){if(current()&&n===seq)out.textContent='Operation not confirmed. Refresh before retrying. '+e.message}finally{busy=false;buttons.forEach(b=>b.disabled=false)}};
 if(access.role==='owner')panel.append(reason,approve);panel.append(out);
 renderDraft({panel,season,game,teams,access,rpc,authorize,current,invalidate,request});
 renderSetup({panel,season,game,access,rpc,authorize,current,invalidate});
 renderInvitations({panel,season,access,rpc,authorize,current,invalidate});
 renderDelivery({panel,season,access,rpc,authorize,current,invalidate});
 renderEvents({panel,season,game,games,teams,access,rpc,authorize,current,invalidate,request});
 renderAutoReview({panel,access,season,game,rpc,authorize,current,renderResult,teams,invalidate,request});
 renderCorrections({panel,season,game,access,rpc,authorize,current,invalidate});
 if(access.role==='owner')renderSuperBowl({panel,season,authorize,rpc,current});
}
