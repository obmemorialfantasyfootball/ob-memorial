import {inspectSummary} from './espn-summary.mjs';
import {reconcile} from './reconcile.mjs';
import {reviewedGame} from './reviewed-game.mjs';
const root='sports.core.api.espn.com/v2/sports/football/leagues/nfl/';
const gamePath=id=>root+'events/'+id+'/competitions/'+id+'/plays';
export async function retrievePlayPage(id,fetcher=fetch){
 if(typeof id!=='string'||!/^\d{1,20}$/.test(id))throw Error('Invalid game ID');
 const r=await fetcher('https://'+gamePath(id)+'?limit=400',{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok||!r.body)throw Error('Play data unavailable');
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let bytes=0,text='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;
  bytes+=value.length;if(bytes>8388608)throw Error('Play data too large');
  text+=decoder.decode(value,{stream:true});
 }}finally{await reader.cancel().catch(()=>{})}
 return JSON.parse(text+decoder.decode());
}
// References are identifiers only. Never follow provider-supplied URLs.
function ref(item,prefix){
 const path=item?.$ref?.split('?')[0]?.replace(/^https?:\/\//,'');
 if(!path?.startsWith(prefix)||!/^\d{1,20}$/.test(path.slice(prefix.length)))throw Error('Check ESPN reference');
 return path.slice(prefix.length);
}
export function automaticPreview({payload,expected,roster,page},approved){
 const summary=inspectSummary(payload,expected),check=reconcile(summary,payload);
 if(!check.reconciled)throw Error(check.issues.join(', '));
 const year=payload.header.season?.year;
 if(!Number.isInteger(year)||page.pageIndex!==1||page.pageCount!==1||!Array.isArray(page.items)||page.items.length!==page.count||page.count>400)throw Error('Incomplete play page');
 const season=root+'seasons/'+year+'/',source=new Map(),scores=new Map(payload.scoringPlays.map(p=>[p.id,p]));
 for(const p of page.items){
  if(!p.scoringPlay)continue;
  if(source.has(p.id)||ref(p,gamePath(expected.external_game_id)+'/')!==p.id)throw Error('Duplicate or unrelated scoring play');
  source.set(p.id,p);
 }
 if(source.size!==check.events.length)throw Error('Check scoring play count');
 const assignments=check.events.map(e=>{
  const p=source.get(e.id),score=scores.get(e.id);
  if(!p||p.scoringPlay!==true||p.type?.text!==e.type||p.statYardage!==e.yards||
     p.awayScore!==score.awayScore||p.homeScore!==score.homeScore||ref(p.team,season+'teams/')!==score.team.id||
     p.scoreValue!==(e.points-(e.conversion??0))||!Array.isArray(p.participants))throw Error('Conflicting play data');
  const role=name=>{
   const matches=p.participants.filter(a=>a.type===name);
   if(matches.length!==1)throw Error('Missing or ambiguous '+name);
   return ref(matches[0].athlete,season+'athletes/');
  };
  const a={id:e.id,team:e.team,description:e.description,yards:e.yards,points:e.points};
  const key=new Map([['Field Goal Good','kicker'],['Passing Touchdown','receiver'],['Rushing Touchdown','rusher'],['Kickoff Return Touchdown','returner'],['Interception Return Touchdown','returner'],['Punt Return Touchdown','returner']]).get(e.type);
  if(!key||role(key)!==role('scorer'))throw Error('Check scoring recipient');
  a[key]=role(key);
  if(key==='receiver')a.passer=role('passer');
  if(key!=='kicker'){
   // Failed attempts can still list a patScorer. Require agreement with both running scores.
   if(e.conversion===0&&p.pointAfterAttempt?.value===0&&['Two Point Pass','Two Point Rush','Extra Point Missed'].includes(p.pointAfterAttempt.text))return a;
   if(e.conversion!==1||p.pointAfterAttempt?.text!=='Extra Point Good'||role('kicker')!==role('patScorer'))throw Error('Review conversion');
   a.pat=role('patScorer');
  }
  return a;
 });
 return {...reviewedGame({payload,expected,roster,assignments},approved),assignments};
}
