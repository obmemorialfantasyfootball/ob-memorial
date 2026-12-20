import {champion,formatPoints} from '../ob-postseason-public/presentation.mjs';
const rounds={wild_card:'Wild Card',divisional:'Divisional',conference:'Conference championships',super_bowl:'Super Bowl'};
function add(parent,tag,text){
 const e=document.createElement(tag);if(text!=null)e.textContent=text;parent.append(e);return e;
}
function table(root,label,cols,rows,ranked=false){
 const t=add(root,'table');t.setAttribute('aria-label',label);
 const head=t.createTHead().insertRow(),body=t.createTBody();
 for(const col of cols)add(head,'th',col).scope='col';
 for(const values of rows){
  const row=body.insertRow();if(ranked&&values[0]===1)row.className='leader';
  values.forEach((value,i)=>{if(i===1)add(row,'th',value).scope='row';else add(row,'td',value)});
 }
}
export function showPlayoffs(root,data,view){
 root.replaceChildren();
 const winner=champion(data.championship);
 const games=data.games||[];
 if(view==='rosters'){
  add(root,'h2','Drafted rosters');
  for(const r of data.rosters){
   const d=add(root,'details');add(d,'summary',r.participant_name);
   table(d,r.participant_name,['Pos','Player','Team'],r.picks.map(p=>[p.position,p.player_name??'Defense',p.team]));
  }
 }else if(view==='games'){
  if(!games.length)add(root,'p','Game scores will appear after the organizer publishes results.');
  for(const [key,title] of Object.entries(rounds)){
   const group=games.filter(g=>g.round===key).sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff));
   if(!group.length)continue;
   add(root,'h2',title);
   for(const g of group){
    const d=add(root,'details'),label=g.away_team+' '+g.away_score+' – '+g.home_team+' '+g.home_score;
    add(d,'summary',label);
    const sorted=[...g.participants].sort((a,b)=>b.points-a.points);
    table(d,label,['Rank','Participant','Points'],sorted.map(x=>[sorted.findIndex(y=>x.points===y.points)+1,x.participant_name,formatPoints(x.points)]),true);
   }
  }
 }else{
  if(winner){
   const banner=add(root,'div');banner.className='winner';
   add(banner,'strong',data.year+' postseason champion');
   add(banner,'h2',winner.name);add(banner,'span',formatPoints(winner.points)+' fantasy points');
  }
  const rows=data.championship??data.standings?.standings;
  add(root,'p','Final ties go to the closest Super Bowl combined score, then closest winning margin, then higher regular-season placement (approved draft slot). A submitted prediction beats a missing one on equal points.');
  if(!rows?.length)add(root,'p','Rosters are published. Standings will appear after the first game results are published.');
  else{
   const title=data.championship?'Final standings':'Postseason standings';
   add(root,'h2',title);
   table(root,title,['Rank','Participant','Points'],rows.map(x=>[x.rank??x.provisional_rank,x.participant_name,formatPoints(x.total)]),true);
  }
 }
 const date=data.standings?.published_at;
 return games.length+' of 13 games published'+(date?' · '+new Date(date).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'');
}
