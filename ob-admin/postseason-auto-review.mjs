import {verifyGame,scoreLink,renderChecks} from './yardage-check.mjs';
import {yardageEditor,namedPoints} from './playoff-review.mjs';
import {importArgs,saveReviewed} from './postseason-reviewed-import.mjs';

export function reviewInputs(r){
 if(!r||r.external_source!=='espn'||typeof r.external_game_id!=='string'||!/^\d{1,20}$/.test(r.external_game_id)||!r.rosters_published||r.scoring_approved||!Array.isArray(r.roster)||!r.roster.length||!Array.isArray(r.required_players))throw Error('Published rosters, ESPN game identity and unapproved scoring required');
 if(r.roster.some(p=>p.external_source!=='espn'))throw Error('Non-ESPN roster mapping requires review');
 const expected={external_game_id:r.external_game_id,home:r.home_team,away:r.away_team,kickoff_at:r.kickoff};
 return {expected,approved:{...expected,round:r.round},roster:r.roster.map(p=>({external_id:p.external_player_id,player_id:p.player_id,team:p.team})),required:r.required_players};
}
export async function loadReview({request,season,game}){
 const response=await request('/functions/v1/postseason-nfl-retrieval',{method:'POST',body:JSON.stringify({season,game}),signal:AbortSignal.timeout(35000),redirect:'error'});
 const r=response?.requirements;
 if(r?.game_id!==game)throw Error('Game identity mismatch');
 const {preview:p,audit:a}=response;
 reviewInputs(r);
 if(![3,4].includes(response.version)||response.season!==season||response.requires_review!==true||
    r.rosters_published!==true||r.scoring_approved!==false||
    response.summary?.header?.id!==r.external_game_id||p?.requiresHumanReview!==true||p.readyForImport!==false||
    p.final?.home!==r.home_team||p.final?.away!==r.away_team||
    ![p.final.home_score,p.final.away_score].every(n=>Number.isInteger(n)&&n>=0&&n<=999)||
    typeof p.complete!=='boolean'||typeof p.readyForReview!=='boolean'||
    !Array.isArray(p.issues)||!Array.isArray(p.yardage)||!Array.isArray(p.credits)||
    !Array.isArray(a?.events)||!Array.isArray(a.issues)||typeof a.reconciled!=='boolean'||
    p.requiredPlayerCount!==r.required_players.length)throw Error('Invalid retrieval response');
 const ids=new Set(r.roster.map(x=>x.player_id));
 if(ids.size!==r.roster.length||p.yardage.length!==ids.size||
    p.yardage.some(row=>!ids.delete(row.player_id)||['passing','rushing','receiving'].some(k=>row[k]!==null&&!Number.isSafeInteger(row[k]))))
    throw Error('Roster statistics mismatch');
 if(a.reconciled&&(a.issues.length||a.totals?.[r.home_team]!==p.final.home_score||a.totals?.[r.away_team]!==p.final.away_score))
    throw Error('NFL totals mismatch');
 if(p.complete&&(!a.reconciled||!p.readyForReview||p.issues.length||!p.credits.length||
    p.yardage.some(row=>[row.passing,row.rushing,row.receiving].includes(null))))throw Error('Incomplete scoring evidence');
 return {requirements:r,preview:p,audit:a,header:response.summary.header};
}
function displayReview({requirements:r,preview:p,audit:a},render){
 const container=document.createElement('div');
 container.className='operation-result';
 const heading=t=>{const h=document.createElement('h4');h.textContent=t;container.append(h)};
 const names=new Map(r.roster.map(x=>[x.player_id,(x.name||'Unnamed player')+' · '+x.team]));
 const required=new Set(r.required_players);
 const show=v=>v??'Unknown';
 heading(p.final.away+' '+p.final.away_score+' at '+p.final.home+' '+p.final.home_score);
 heading(a.reconciled?'NFL points match the final score':'NFL points need review');
 if(a.events.length)container.append(render(a.events.map(x=>({team:x.team,play:x.description||x.type,yards:show(x.yards),points:show(x.points),conversion:x.conversion??'—'}))));
 if(p.issues.some(i=>i.reason!=='Verify missing yardage')){
   const issues=new Set(p.issues.map(i=>[names.get(i.player_id)||i.team||i.play_id,i.reason].filter(Boolean).join(' · ')));
   heading('Review needed');
   container.append(render([...issues]));
 }
 const editing=p.readyForReview&&!p.complete&&!r.existing_event_count&&!r.existing_yardage_count&&p.issues.every(x=>x.reason==='Verify missing yardage');
 heading(editing?'Players with complete yardage':'Player yardage');
 container.append(render(p.yardage.filter(x=>!editing||![x.passing,x.rushing,x.receiving].includes(null)).map(x=>({player:names.get(x.player_id),drafted:required.has(x.player_id)?'Yes':'—',passing:show(x.passing),rushing:show(x.rushing),receiving:show(x.receiving)}))));
 if(p.credits.length){heading('Proposed scoring credits');container.append(render(p.credits.map(c=>({recipient:names.get(c.player_id)||c.team,event:c.event_type,yards:c.yards??'—'}))))}
 if(r.existing_event_count||r.existing_yardage_count)heading('Existing statistics found. Use correction controls.');
 return container;
}
export function renderAutoReview({panel,season,game,rpc,authorize,current,renderResult,teams,invalidate,request,access}){
 const section=document.createElement('section'),heading=document.createElement('h3'),button=document.createElement('button'),out=document.createElement('div');heading.textContent='Automatic NFL scoring review';button.textContent='Retrieve NFL statistics for review';button.type='button';out.setAttribute('role','status');section.append(heading,button,out);panel.append(section);
 let seq=0;const clear=()=>{seq++;out.replaceChildren()};season.addEventListener('change',clear);game.addEventListener('change',clear);
 button.onclick=async()=>{const s=season.value,g=game.value,n=++seq;if(!s||!g){out.textContent='Choose season and game.';return}button.disabled=true;out.textContent='Retrieving read-only scoring preview…';try{await authorize();if(!current()||n!==seq)return;const result=await loadReview({request,season:s,game:g});
 const valid=()=>current()&&n===seq&&season.value===s&&game.value===g;
 if(!valid())return;
 const r=result.requirements;
 out.replaceChildren(scoreLink(r.external_game_id),document.createTextNode(' · Checking individual ESPN player reports…'));
 const [verified,saved]=await Promise.all([verifyGame(r,result.header,result.preview.yardage,valid),
   r.existing_yardage_count?rpc('admin_postseason_yardage_review',{p_season:s,p_game:g}):[]]);
 if(!Array.isArray(saved)||saved.length!==r.existing_yardage_count||saved.some(x=>x.game_id!==g||x.season_id!==s))throw Error('Saved yardage changed. Retrieve again.');
 if(valid()){out.replaceChildren(scoreLink(r.external_game_id));
 const reviews=renderChecks(out,{...result,verified,saved},{owner:access.role==='owner',current:valid,season:s,authorize,invalidate,rpc});const note=document.createElement('p');note.textContent='Server preview only. Check recipients and unknown yardage before importing.';out.append(note);const details=displayReview(result,renderResult);
 const read=result.requirements.existing_event_count===0&&result.requirements.existing_yardage_count===0?yardageEditor(out,{...result,reviews}):null;
 out.append(details);
 if(read){const reason=document.createElement('input'),save=document.createElement('button');reason.placeholder='Import review reason';reason.maxLength=1000;reason.setAttribute('aria-label','Import review reason');save.type='button';save.textContent='Import reviewed scoring';out.append(reason,save);save.onclick=async()=>{if(save.disabled||!current()||n!==seq)return;let args;try{args=importArgs({season:s,game:g,result:{...result,preview:read()},teams,reason:reason.value,reviewed:true})}catch(e){note.textContent=e.message;return}if(!confirm('Confirm all player statistics and scoring events were reviewed? Import without approving or publishing?'))return;save.disabled=true;button.disabled=true;try{await authorize();if(!current()||n!==seq)return;invalidate();await saveReviewed(rpc,args);if(current()&&n===seq){out.textContent='Imported. Refreshing game points…';const points=await rpc('admin_preview_postseason_game_points',{p_season:s,p_game:g});if(current()&&n===seq){out.textContent='Imported, not approved. Review game points separately for approval.';out.append(namedPoints(points,result.requirements.roster,teams,renderResult));}}}catch(e){if(current()&&n===seq)out.textContent='Import or refresh not confirmed. Check database before retrying. '+e.message}finally{button.disabled=false}};}
}}catch(e){if(current()&&n===seq){const link=out.querySelector('a');out.replaceChildren();if(link)out.append(link);out.append(document.createTextNode(' '+e.message))}}finally{button.disabled=false}};
}
