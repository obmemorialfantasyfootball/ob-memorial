const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
function table(parent,heads,rows){
 const wrapper=el('div'),t=el('table');
 wrapper.className='weekly-table';wrapper.append(t);parent.append(wrapper);
 for(const [i,cells] of [heads,...rows].entries()){
  const tr=el('tr');t.append(tr);
  for(const value of cells)tr.append(el(i?'td':'th',value));
 }
}
export function weeklyReview({panel,rows,rpc,request,current,authorize,refresh,owner,preferred}){
 const weeks=rows.filter(w=>['closed','scored','published'].includes(w.status)).sort((a,b)=>Number(b.status==='closed')-Number(a.status==='closed')||String(b.slate_date).localeCompare(String(a.slate_date)));
 const form=el('form'),select=el('select'),button=el('button','Review week'),out=el('div');
 form.className='weekly-review';form.append(el('h3','Weekly scoring and standings'));panel.append(form);
 if(!weeks.length){form.append(el('p','Close a competition week to review its games and calculate standings.'));return}
 for(const w of weeks)select.add(new Option(w.name+' · '+w.status,w.id));
 select.setAttribute('aria-label','Scoring week');form.append(select,button,out);
 if(weeks.some(w=>w.id===preferred))select.value=preferred;
 select.onchange=()=>form.requestSubmit();
 const reviewWeek=async e=>{
  e?.preventDefault();if(button.disabled||!current())return;
  const w=weeks.find(x=>x.id===select.value),args={p_week:w.id};
  button.disabled=select.disabled=true;out.replaceChildren(el('p','Checking weekly scores…'));
  try{
   await authorize();if(!current())return;
   if(w.status==='published'){
    const ranks=await rpc('admin_preview_week_rankings',args);
    out.replaceChildren(el('p','Published results · points ranking'));
    table(out,['Rank','Participant','Points'],ranks.map(r=>[r.provisional_rank+(r.tied?' (tie)':''),r.participant_name,r.total_points]));
    return;
   }
   const release=w.status==='scored'?await rpc('admin_week_release_preview',args):null;
   const review=release?release.projection:await rpc('admin_week_projection',args);
   if(!current())return;
   if(review.status!==w.status)throw Error('Week changed');
   if(w.status==='scored')out.replaceChildren(el('p','Provisional standings · review before publication'));
   else{
    const check=review.readiness;
    if(!check.games.length){out.replaceChildren(el('p','No games linked to this week. Check the selection sheet.'));return}
    const ids=check.games.map(x=>x.game_id);
    const [games,teams]=await Promise.all([
     request('/rest/v1/nfl_games?select=id,home_team_id,away_team_id,home_score,away_score,status&id=in.('+ids.map(encodeURIComponent).join(',')+')'),
     request('/rest/v1/nfl_teams?select=id,abbreviation&limit=100')]);
    const code=id=>teams.find(t=>t.id===id)?.abbreviation||'?';
    const ready=check.games.filter(x=>x.verified===true).length;
    out.replaceChildren(el('p',ready+' of '+ids.length+' games verified'));
    table(out,['Game','Score','Review'],check.games.map(x=>{
     const g=games.find(y=>y.id===x.game_id);
     if(!g)throw Error('Game missing');
     return [code(g.away_team_id)+' at '+code(g.home_team_id),g.status==='final'?g.away_score+'–'+g.home_score:'Pending',x.verified?'Verified':'Required'];
    }));
    if(check.all_games_verified!==true||ready!==ids.length){out.append(el('p','Use NFL games to review and verify outstanding games, then refresh this week.'));return}
   }
   const scores=review.weekly;
   if(!scores.length){out.append(el('p','No entries to score.'));return}
   const rank=r=>r.provisional_rank+(r.tied?' (tie)':'');
   out.append(el('h4','Projected standings'));
   table(out,['Rank','Participant','Picks','Bonus','Total'],scores.map(r=>
    [rank(r),r.participant_name,r.pick_points,r.bonus_points,r.total_points]));
   const leaders=scores.filter(r=>r.provisional_rank===1);
   if(leaders.length>1)out.append(el('p','Shared first place · '+leaders.map(r=>r.participant_name).join(', ')));
   if(scores.some(r=>r.tied))out.append(el('p','Equal weekly totals share a place. No tiebreaker is applied.'));
   out.append(el('h4','Projected season standings'),el('p','Published weeks plus '+w.name+'. A dash means no entry this week.'));
   table(out,['Rank','Participant','Weeks','Published points','This week','Total'],review.season.map(r=>
    [rank(r),r.participant_name,r.weeks_played,r.published_points,r.week_points??'—',r.total_points]));
   if(w.status==='scored'){
    const visible=release.board.filter(r=>r.week_number===release.number);
    const publicBox=el('section');publicBox.className='release-preview';out.append(publicBox);
    publicBox.append(el('h4','Public preview · Week '+release.number+' · '+release.year),
     el('p',visible.length+' of '+scores.length+' entries visible. Public ranks use visible entries only. Manage display names under Seasons → Public standings visibility.'));
    for(const [title,list] of [['Weekly results',visible],['Season standings',release.board.filter(r=>r.week_number===null)]]){
     publicBox.append(el('h5',title));
     if(list.length)table(publicBox,['Rank','Public name','Weeks','Picks','Bonus','Points'],list.map(r=>[r.place,r.alias,r.weeks,r.picks,r.bonus,r.points]));
     else publicBox.append(el('p','No public names listed.'));
    }
    const approve=release.stage==='approve';
    if(!approve&&release.stage!=='publish'){publicBox.append(el('p','Check finishing positions before publication.'));return}
    if(approve&&!owner){publicBox.append(el('p','Waiting for owner approval.'));return}
    const reason=el('input'),go=el('button',approve?'Approve finishing positions':'Publish reviewed results');
    const label=el('label',approve?'Approval note':'Publication note');
    reason.maxLength=1000;label.append(reason);go.type='button';go.disabled=true;
    reason.oninput=()=>go.disabled=!reason.value.trim();
    publicBox.append(el('p',approve?'Approval keeps the results private.':'Positions approved. Publication locks the week and updates public standings.'),label,go);
    go.onclick=async()=>{
     const note=reason.value.trim();
     if(!current()||go.disabled||!note||select.value!==w.id||!confirm(approve?
      'Approve '+scores.length+' finishing positions for '+w.name+'? Results will remain private.':
      'Publish '+w.name+' with '+visible.length+' visible entries and '+(scores.length-visible.length)+' hidden? This locks the week.'))return;
     go.disabled=reason.disabled=select.disabled=button.disabled=true;
     try{
      await authorize();if(!current())return;
      await rpc('admin_confirm_week_release',{...args,p_stage:release.stage,p_review:release,p_reason:note});
      if(!current())return;
      if(approve){button.disabled=select.disabled=false;await reviewWeek()}
      else await refresh(w.id);
     }catch{
      out.replaceChildren(el('p','Action unconfirmed. Reload Weekly contests and check the scores, public names and approval status before retrying.'));
      button.disabled=select.disabled=false;
     }
    };
    return;
   }

   const finalize=el('button','Calculate official scores');finalize.type='button';out.append(finalize);
   finalize.onclick=async()=>{
    if(!current()||finalize.disabled||!confirm('Calculate scores for '+w.name+' from the latest verified games? Results stay unpublished.'))return;
    button.disabled=select.disabled=finalize.disabled=true;
    try{await authorize();if(!current())return;await rpc('admin_finalize_reviewed_week',{...args,p_review:review});if(current())await refresh(w.id)}
    catch{out.replaceChildren(el('p','Scores may have changed. Refresh Weekly contests and review the latest totals before retrying.'));select.disabled=button.disabled=false}
   };
  }catch{out.replaceChildren(el('p','Weekly review incomplete. Check the games and entries before calculating scores.'))}
  finally{button.disabled=select.disabled=false}
 };
 form.onsubmit=reviewWeek;
 if(preferred||weeks[0].status!=="published")void reviewWeek();
}
