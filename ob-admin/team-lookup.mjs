import {canonicalTeam} from './teams.mjs';
import {parseTeamRoster} from './espn-roster.mjs';
import {importPlayers} from './player-import.mjs';
import {importReviewedRoster} from './mapping.mjs';
const ids={ARI:22,ATL:1,BAL:33,BUF:2,CAR:29,CHI:3,CIN:4,CLE:5,DAL:6,DEN:7,DET:8,GB:9,HOU:34,IND:11,JAX:30,KC:12,LV:13,LAC:24,LAR:14,MIA:15,MIN:16,NE:17,NO:18,NYG:19,NYJ:20,PHI:21,PIT:23,SF:25,SEA:26,TB:27,TEN:10,WAS:28};
const positions=['QB','RB','WR','TE','K'];
export async function loadTeam(team,fetcher=fetch){
 const code=canonicalTeam(team);
 const response=await fetcher('https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/'+ids[code]+'/roster',
  {credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-store'});
 if(!response.ok||!response.body)throw Error('ESPN roster unavailable.');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,raw='';
 try{while(true){const part=await reader.read();if(part.done)break;
  size+=part.value.length;if(size>2097152)throw Error('Roster exceeds size limit.');
  raw+=decoder.decode(part.value,{stream:true});
 }}finally{await reader.cancel().catch(()=>{})}
 const data=JSON.parse(raw+decoder.decode());
 if(String(data.team?.id)!==String(ids[code])||!Number.isInteger(data.season?.year)||!Array.isArray(data.athletes)||data.athletes.length>20)throw Error('Check the ESPN team and season.');
 const athletes=data.athletes.filter(g=>['offense','specialTeam'].includes(g.position)).map(g=>({
  items:g.items.filter(p=>p.status?.type==='active'&&positions.includes(p.position?.abbreviation))
 }));
 const {players}=parseTeamRoster({...data,athletes},code);
 if(players.some(p=>!/^\d{1,20}$/.test(p.external_id)))throw Error('Invalid player ID.');
 return {year:data.season.year,players:players.sort((a,b)=>positions.indexOf(a.position)-positions.indexOf(b.position)||a.name.localeCompare(b.name))};
}
export function teamPanel({panel,request,rpc,authorize,current}){
 const el=(tag,t='')=>{const x=document.createElement(tag);x.textContent=t;return x};
 const form=el('form'),label=el('label','NFL team'),team=el('select'),search=el('button','Find players'),msg=el('p'),list=el('div');
 form.className='schedule-panel lookup';msg.setAttribute('role','status');
 for(const code of Object.keys(ids).sort())team.add(new Option(code,code));
 team.value='IND';label.append(team);
 form.append(el('h2','NFL roster'),label,search,msg,list);panel.append(form);
 team.onchange=()=>{list.replaceChildren();msg.textContent=''};
 const adapter=async(name,args)=>{if(!current())throw Error('View changed');return {data:await rpc(name,args)}};
 form.onsubmit=async e=>{
  e.preventDefault();if(search.disabled)return;
  const code=team.value;
  team.disabled=search.disabled=true;list.replaceChildren();msg.textContent='Looking up '+code+'…';
  try{
   await authorize();if(!current())return;
   if(await rpc('admin_consume_nfl_retrieval_limit',{})!==true)throw Error('Retrieval limit reached. Try again in ten minutes.');
   const {year,players}=await loadTeam(code);if(!current())return;
   const [teams,directory]=await Promise.all([
    request('/rest/v1/nfl_teams?select=id,abbreviation&limit=100'),
    rpc('admin_lookup_player_ids',{p_source:'espn',p_ids:players.map(p=>p.external_id)})
   ]);
   const index=new Map(directory.map(p=>[p.external_id,p]));
   const saved=players.map(p=>{const d=index.get(p.external_id);return Boolean(d?.player_id&&d.name===p.name&&d.position===p.position)});
   const teamIds=new Map(teams.map(t=>[t.abbreviation,t.id])),codes=new Map(teams.map(t=>[t.id,t.abbreviation]));
   const id=teamIds.get(code);if(!id)throw Error('Team mapping unavailable.');
   const games=await request('/rest/v1/nfl_games?select=id,home_team_id,away_team_id,kickoff_at,status&or=(home_team_id.eq.'+id+',away_team_id.eq.'+id+')&order=kickoff_at.asc&limit=1000');
   if(!current())return;
   msg.textContent=code+' · '+year+' · '+players.length+' active players at QB, RB, WR, TE and K. Check availability before assigning a game.';
   const field=el('fieldset'),all=el('button','Select all'),clear=el('button','Clear');
   all.type=clear.type='button';field.append(el('legend','Players to import'),all,clear);
   const count=saved.filter(Boolean).length,selectSaved=el('button','Select saved ('+count+')');
   selectSaved.type='button';selectSaved.disabled=!count;field.insertBefore(selectSaved,clear);
   const boxes=players.map((p,i)=>{const l=el('label'),box=el('input');box.type='checkbox';l.append(box,' '+p.position+' · '+p.name+(saved[i]?' · Saved':''));field.append(l);return box});
   const game=el('select'),dest=el('label','Save to'),save=el('button','Import selected players');
   game.add(new Option('Player directory only',''));
   for(const g of games){
    const stamp=Date.parse(g.kickoff_at);
    if(g.status!=='scheduled'||!(stamp>Date.now()&&stamp>=Date.UTC(year,7,1)&&stamp<Date.UTC(year+1,2,1)))continue;
    game.add(new Option(codes.get(g.away_team_id)+' at '+codes.get(g.home_team_id)+' · '+new Date(stamp).toLocaleDateString('en-US',{timeZone:'America/New_York'}),g.id));
   }
   dest.append(game);save.type='button';save.disabled=true;
   const update=()=>{const n=boxes.filter(b=>b.checked).length;save.disabled=!n;save.textContent='Import selected players ('+n+')'};
   field.onchange=update;
   for(const btn of [all,clear])btn.onclick=()=>{boxes.forEach(b=>b.checked=btn===all);update()};
   selectSaved.onclick=()=>{boxes.forEach((b,i)=>b.checked=saved[i]);update()};
   if(game.options.length===1)list.append(el('p','No upcoming '+code+' game in this season’s schedule. Import a matching game from the schedule lookup before assigning players.'));
   list.append(dest,field,save);
   save.onclick=async()=>{
    const rows=players.filter((p,i)=>boxes[i].checked),match=games.find(g=>g.id===game.value);
    if(!rows.length||!current()||save.disabled)return;
    if(match&&Date.parse(match.kickoff_at)<=Date.now()){msg.textContent='Kickoff has passed. Refresh the roster.';return}
    if(!confirm('Import '+rows.length+' reviewed '+code+' players into the directory'+(match?' and confirm membership for '+game.selectedOptions[0].textContent:'')+'?'))return;
    search.disabled=team.disabled=field.disabled=game.disabled=save.disabled=true;
    let directory=false;
    try{
     await authorize();if(!current())return;
     const result=await importPlayers({rows,enabled:true,rpc:adapter});directory=true;
     msg.textContent=result.inserted+' new · '+result.unchanged+' unchanged · '+result.conflicts+' conflicts.';
     if(result.conflicts){msg.textContent+=' Check existing identities. No game assignments made.';return}
     if(match){
      const output=await importReviewedRoster({rows:rows.map(p=>({external_id:p.external_id,team:code})),players:rows,game:match.id,home:codes.get(match.home_team_id),away:codes.get(match.away_team_id),teamIds,rpc:adapter,enabled:true,reviewed:true});
      msg.textContent+=' Game roster updated. '+output.inserted+' added · '+output.unchanged+' unchanged · '+output.conflicts+' conflicts.';
     }
    }catch{msg.textContent=directory?'Directory saved. Check game assignments before retrying.':'Import not confirmed. Check the directory before retrying.'}
    finally{team.disabled=search.disabled=false;list.replaceChildren()}
   };
  }catch(err){msg.textContent='Roster lookup failed. '+err.message}
  finally{team.disabled=search.disabled=false}
 };
}
