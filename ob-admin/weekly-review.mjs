const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
function table(parent,heads,rows){
 const wrapper=el('div'),t=el('table');
 wrapper.className='weekly-table';wrapper.append(t);parent.append(wrapper);
 for(const [i,cells] of [heads,...rows].entries()){
  const tr=el('tr');t.append(tr);
  for(const value of cells)tr.append(el(i?'td':'th',value));
 }
}
export function weeklyReview({panel,rows,rpc,request,current,authorize,refresh}){
 const weeks=rows.filter(w=>['closed','scored','published'].includes(w.status));
 const form=el('form'),select=el('select'),button=el('button','Review week'),out=el('div');
 form.className='weekly-review';form.append(el('h3','Weekly scoring and standings'));panel.append(form);
 if(!weeks.length){form.append(el('p','Close a competition week to review its games and calculate standings.'));return}
 for(const w of weeks)select.add(new Option(w.name+' · '+w.status,w.id));
 select.setAttribute('aria-label','Scoring week');form.append(select,button,out);
 select.onchange=()=>out.replaceChildren();
 form.onsubmit=async e=>{
  e.preventDefault();if(button.disabled||!current())return;
  const w=weeks.find(x=>x.id===select.value),args={p_week:w.id};
  button.disabled=select.disabled=true;out.replaceChildren(el('p','Checking weekly scores…'));
  try{
   await authorize();if(!current())return;
   if(w.status!=='closed'){
    const ranks=await rpc('admin_preview_week_rankings',args);
    out.replaceChildren(el('p',w.status==='published'?'Published results · points ranking':'Provisional standings · review before publication'));
    table(out,['Rank','Participant','Points'],ranks.map(r=>[r.provisional_rank+(r.tied?' (tie)':''),r.participant_name,r.total_points]));
    if(w.status==='scored'&&ranks.some(r=>r.tied))out.append(el('p','Resolve tied scores before approving positions.'));
    return;
   }
   const check=await rpc('admin_scoring_readiness',args);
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
   const scores=await rpc('admin_preview_entry_scores',args);
   if(!scores.length){out.append(el('p','No entries to score.'));return}
   const names=new Map();
   for(let offset=0;offset<scores.length;offset+=200){
    if(!current())return;
    const page=await rpc('admin_list_entries',{...args,p_limit:200,p_offset:offset});
    if(page.total!==scores.length)throw Error('Entry count changed');
    for(const entry of page.entries)names.set(entry.id,entry.participant_name);
   }
   if(names.size!==scores.length||scores.some(r=>!names.has(r.entry_id)))throw Error('Incomplete entry list');
   scores.sort((a,b)=>b.total_points-a.total_points);
   let rank=0;
   out.append(el('h4','Projected standings'));
   table(out,['Rank','Participant','Picks','Bonus','Total'],scores.map((r,i)=>{
    if(!i||Number(r.total_points)!==Number(scores[i-1].total_points))rank=i+1;
    return [rank,names.get(r.entry_id),r.pick_points,r.bonus_points,r.total_points];
   }));
   const finalize=el('button','Calculate official scores');finalize.type='button';out.append(finalize);
   finalize.onclick=async()=>{
    if(!current()||finalize.disabled||!confirm('Calculate scores for '+w.name+' from the latest verified games? Results stay unpublished.'))return;
    button.disabled=select.disabled=finalize.disabled=true;
    try{await authorize();if(!current())return;await rpc('admin_finalize_week_scores',args);if(current())await refresh()}
    catch{out.replaceChildren(el('p','Calculation unconfirmed. Refresh Weekly contests to check the week status.'));select.disabled=button.disabled=false}
   };
  }catch{out.replaceChildren(el('p','Weekly review incomplete. Check the games and entries before calculating scores.'))}
  finally{button.disabled=select.disabled=false}
 };
}
