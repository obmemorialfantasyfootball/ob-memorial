const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
const when=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const messages={
 provisional:'Projected seeds only. The regular season is still in progress. No teams or games can be approved yet.',
 waiting:'Waiting for six confirmed Wild Card matchups and kickoff times that agree with the final seeds.',
 standings:'ESPN standings are incomplete. Check again later.',
 limited:'Lookup limit reached. Try again in ten minutes.',
 inactive:'Choose a draft or active season.',pending:'Still waiting for ESPN. Check again shortly.',
 failed:'The ESPN schedule could not be verified. Try again in 30 seconds.',
 expired:'This preview expired. Check the playoff field again.'
};
export function canApprove(p){
 return p.status==='ready'&&p.configured===true&&p.approved===false&&p.teams?.length===14&&p.games?.length===6;
}
export async function lookupField(s,rpc,current,pause=()=>new Promise(r=>setTimeout(r,1200))){
 for(let i=0;i<12;i++){
  if(i)await pause();
  if(!current())return;
  const p=await rpc('owner_playoff_schedule',{p_season:s,p_fetch:i===0});
  if(!current())return;
  if(p.status!=='pending')return p;
 }
 return {status:'pending'};
}
export function renderWildCard({panel,season,rpc,authorize,current,invalidate,games,game,request}){
 const root=el('section'),find=el('button','Check playoff field'),status=el('p'),view=el('div');
 find.type='button';root.className='wild-card';status.setAttribute('role','status');
 root.append(el('h3','Wild Card setup'),el('p','Check ESPN conference seeds, first-round byes and game times before approving the field.'),find,status,view);panel.append(root);
 let seq=0;
 season.addEventListener('change',()=>{seq++;view.replaceChildren();status.textContent='';find.disabled=false});
 find.onclick=async()=>{
  if(!current()||find.disabled)return;
  const s=season.value,n=++seq,valid=()=>current()&&season.value===s&&n===seq;
  view.replaceChildren();
  if(!s){status.textContent='Choose a season first.';return}
  find.disabled=true;status.textContent='Checking conference standings and Wild Card games…';
  try{
   const a=await authorize();if(!valid()||a.role!=='owner')return;
   const p=await lookupField(s,rpc,valid);
   if(!valid())return;
   status.textContent=messages[p.status]||'';
   if(!p.teams)return;
   const grid=el('div');grid.className='metrics';
   for(const conf of ['AFC','NFC']){
    const card=el('article'),list=el('ol');
    card.append(el('strong',conf+(p.status==='provisional'?' projections':' seeds')),list);
    for(const t of p.teams.filter(t=>t.conference===conf)){
     list.append(el('li',t.team+(t.seed===1?(p.status==='provisional'?' · projected bye':' · bye'):'')));
    }
    grid.append(card);
   }
   view.append(grid);
   if(p.status!=='ready')return;
   const list=el('ul');
   for(const g of p.games)list.append(el('li',g.away+' at '+g.home+' · '+when.format(new Date(g.kickoff))));
   view.append(el('h4','Wild Card games · Eastern time'),list);
   if(p.approved){status.textContent='Six Wild Card games are already approved. Check the saved games before making changes.';return}
   if(!canApprove(p)){status.textContent='Review only. An active season, initialized draft and unlocked pool are required.';return}
   const approve=el('button','Approve 14 teams and 6 games');approve.type='button';view.append(approve);
   approve.onclick=async()=>{
    if(!valid()||approve.disabled||!confirm('Approve these 14 teams and six Wild Card games? Matching records will be reused. No invitations will be sent.'))return;
    find.disabled=approve.disabled=true;invalidate();
    try{
     const a=await authorize();if(!valid()||a.role!=='owner')return;
     const saved=await rpc('owner_approve_playoff_schedule',{p_season:s,p_expected:p});
     if(!valid())return;
     if(saved.games!==6||saved.teams!==14)throw Error();
     approve.remove();status.textContent='14 teams and 6 games approved. Use Bulk draft pool selection to check the rosters.';
     try{
      const updated=await request('/rest/v1/nfl_games?select=id,season_id,home_team_id,away_team_id,kickoff_at&order=kickoff_at.desc&limit=1000');
      if(!valid())return;
      games.splice(0,games.length,...updated);season.onchange();
      season.dispatchEvent(new Event('pool-updated'));
     }catch{if(valid())status.textContent+=' Reopen Postseason to refresh the game menu.'}
    }catch{if(valid()){approve.remove();status.textContent='Approval not confirmed. Check for conflicting games or teams and load a fresh preview.'}}
    finally{if(valid())find.disabled=false}
   };
  }catch{if(valid())status.textContent='Could not verify the field. Check again before approving.'}
  finally{if(valid())find.disabled=false}
 };
}
