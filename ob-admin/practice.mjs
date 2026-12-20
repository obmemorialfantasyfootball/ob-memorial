import {renderPostseason} from './postseason.mjs';
import {yardageEditor} from './playoff-review.mjs';
import {showPlayoffs} from '../ob-public-entry/playoffs.mjs';
import board from './practice-board.json';

const $=selector=>document.querySelector(selector);
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const people=board.rosters.map(({participant_name},i)=>({participant_name,participant_id:String(i+1),submitted:true,provisional_rank:i+1,total_points:420-i*7,weeks_played:18}));
const picks=[],pool=[];
for(let round=1;round<=9;round++)board.rosters.forEach((r,i)=>{
 const p=r.picks.find(x=>x.round===round),id=String(picks.length+1);
 pool.push({id,team:p.team,name:p.player_name||p.team+' defense',position:p.position,verified:true});
 picks.push({round,turn:i+1,participant_id:people[i].participant_id,candidate_id:id,position:p.position});
});
const qualification={source:'website',through_week:18,status:'preview_ready',candidate_count:10,unpublished_weeks:0,candidates:people};
const standings={approved_games:13,standings:board.championship};
const stages=[
 ['Check the qualifiers','Select the practice season. Preview the ten names and totals, enter a short reason such as “Final totals checked” and lock the list. In the real season, wait for final regular-season scores.','Preview qualification for approval','admin_lock_postseason_qualification'],
 ['Initialize the draft','The ten finishers are locked. Initialize the postseason draft once for this season.','Initialize postseason draft','admin_initialize_postseason_draft'],
 ['Check the scoring policy','Check the fractional yardage rates and enter a reason. In the live portal, approve the event scoring rules separately.','Approve yardage policy','admin_approve_postseason_yardage_policy'],
 ['Review the draft','Pool setup, invitations and ten ranked submissions are simulated. The window has closed. Simulate the draft and open a roster to check nine picks. Enter a reason and approve the allocation.','Simulate draft for approval','admin_approve_postseason_draft'],
 ['Create the rosters','Save all 90 approved picks as ten permanent practice rosters. Participants cannot see them yet.','Create permanent drafted rosters','admin_materialize_postseason_rosters'],
 ['Release the rosters','Inspect the rosters as participants will see them. Each should have 1 QB, 2 RBs, 3 WRs, 1 TE, 1 kicker and 1 defense.','Publish permanent rosters','admin_publish_postseason_rosters'],
 ['Verify missing yards','The box score is missing rushing yards. The practice gamebook confirms 15. Select “Use 15” to approve the suggested correction.'],
 ['Publish final standings','The remaining games and all ten prediction submissions are simulated. Preview the standings, verify 13 approved games and ten participants, then enter a reason and publish the results. The title remains open.','Preview standings for public update','admin_publish_postseason_standings'],
 ['Confirm the champion','Check the leader and enter a final reason. In the live contest, publishing the championship locks scoring corrections.','Preview final championship for publication','admin_publish_postseason_championship']
];
const actions=$('#actions'),warn=$('#warning');
let revision=0;
function table(rows){
 const t=el('table'),head=t.createTHead().insertRow();
 for(const key of Object.keys(rows[0]))head.append(el('th',key));
 for(const row of rows){const tr=t.insertRow();for(const value of Object.values(row))tr.insertCell().textContent=value}
 return t;
}
async function show(index){
 const rev=++revision,current=()=>rev===revision;
 actions.replaceChildren();warn.textContent='';
 const [title,hint,target,write]=stages[index]||['Practice complete','Your simulated championship is published. No live data changed.'];
 $('progress').value=index;$('#step').textContent=index===stages.length?'9 of 9 complete':'Step '+(index+1)+' of '+stages.length;
 $('h1').textContent=title;$('#hint').textContent=hint;
 if(rev>1){$('h1').focus({preventScroll:true});window.scrollTo(0,0)}
 if(index===stages.length){showPlayoffs(actions,board,'standings');return}
 if(index===6){
  const player={player_id:'qb',name:'Sample QB1',team:'ARI'};
  const read=yardageEditor(actions,{practice:true,reviews:new Map([['qb',{suggestions:{rushing:15},conflicts:[]}]]),requirements:{required_players:['qb'],roster:[player]},preview:{readyForReview:true,credits:[{}],issues:[{reason:'Verify missing yardage'}],yardage:[{player_id:'qb',passing:40,rushing:null,receiving:10}]},audit:{reconciled:true}});
  const check=el('button','Check corrected yardage');
  check.onclick=()=>{try{
   const row=read().yardage[0];
   if(row.rushing!==15)throw Error('Select “Use 15” to replace the incorrect rushing value.');
   check.remove();warn.textContent='';actions.querySelector('fieldset').disabled=true;actions.querySelector('fieldset [role=status]').textContent='Rushing yards verified.';
   const next=el('button','Continue to publication');next.onclick=()=>show(index+1);
   actions.append(el('p','Correct. 40 ÷ 20 + 15 ÷ 10 + 10 ÷ 10 = 4.5 points. In the portal, preview and approve the corrected game again.'),next);
  }catch(e){warn.textContent=e.message}};
  actions.querySelector('.yardage-choice button').addEventListener('click',()=>check.click());
  actions.append(check);return;
 }
 const panel=el('div'),seasonId='practice';
 const reads={admin_preview_postseason_qualification:qualification,admin_get_locked_postseason_qualification:null,
  admin_postseason_submission_status:people,admin_list_postseason_candidates:pool,
  admin_simulate_postseason_draft:{status:'simulation_complete',assigned_count:90,picks},admin_preview_postseason_standings:standings};
 async function rpc(name,args){
  if(!current()||args.p_season!==seasonId)throw Error('Select the practice season.');
  if(Object.hasOwn(reads,name))return reads[name];
  if(name!==write)throw Error('Action unavailable in practice.');
  await show(index+1);
 }
 const unavailable=async()=>{throw Error('No network access in practice.')};
 await renderPostseason({panel,seasons:[{id:seasonId,name:'Practice only',year:2025,status:'active'}],games:[],teams:[],access:{role:'owner'},rpc,authorize:async()=>{},current,renderResult:table,request:unavailable});
 if(!current())return;
 const season=panel.querySelector('select'),button=[...panel.querySelectorAll('button')].find(b=>b.textContent===target);
 if(index===0)actions.append(season.closest('label'));else season.value=seasonId;
 if(index===5){const roster=el('div');showPlayoffs(roster,board,'rosters');actions.append(roster)}
 const form=button.closest('form');
 if(form)actions.append(form);
 else{
  const reason=panel.querySelector('[aria-label="Approval reason"]'),approve=reason.nextElementSibling;
  actions.append(button,panel.querySelector('.operation-result'),reason,approve);
 }
}
$('#restart').onclick=()=>{if(confirm('Restart the practice season?'))show(0)};
show(location.hash==='#yardage'?6:0);
