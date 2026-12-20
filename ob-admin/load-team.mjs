import {canonicalTeam} from './teams.mjs';
import {parseTeamRoster} from './espn-roster.mjs';
export const ids={ARI:22,ATL:1,BAL:33,BUF:2,CAR:29,CHI:3,CIN:4,CLE:5,DAL:6,DEN:7,DET:8,GB:9,HOU:34,IND:11,JAX:30,KC:12,LV:13,LAC:24,LAR:14,MIA:15,MIN:16,NE:17,NO:18,NYG:19,NYJ:20,PHI:21,PIT:23,SF:25,SEA:26,TB:27,TEN:10,WAS:28};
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
