import {prepareScores} from '../../../ob-admin/score-cache.mjs';
import {retrieveScoreboard} from '../../../ob-admin/espn.mjs';
import {loadTeam} from '../../../ob-admin/load-team.mjs';

const base=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
async function rpc(name:string,args:object){
 const r=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
 headers:{authorization:'Bearer '+key,apikey:key!,'Content-Type':'application/json'},body:JSON.stringify(args)});
 if(!r.ok)throw Error('database');
 return r.status===204?null:r.json();
}
Deno.serve(async(req:Request)=>{
 const reply=(status:number)=>new Response(null,{status});
 if(req.method!=='POST')return reply(405);
 const p_nonce=req.headers.get('x-ob-job');
 if(!p_nonce||!(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p_nonce)))return reply(401);
 try{
  const job=await rpc('ob_claim_nfl_preview',{p_nonce});
  if(!job)return reply(403);
  let data=null,error=null;
  const provider:typeof fetch=async(url,opts)=>{
   const r=await fetch(url,{...opts,headers:{Accept:'application/json','User-Agent':'OBMemorialSchedule/2.0'}});
   if(!r.ok)throw Error('ESPN '+r.status);
   return r;
  };
  try{
   if(job.kind==='schedule'){
    const games=await retrieveScoreboard({date:job.date.replaceAll('-',''),enabled:true,fetcher:provider});
    if(games.length>32||games.some(g=>g.slate_date!==job.date||!/^\d{1,20}$/.test(g.external_game_id)))throw Error('Schedule mismatch');
    data={date:job.date,games,requires_review:true};
   }else if(job.kind==='roster'){
    const rosters=await Promise.all([job.away,job.home].map(t=>loadTeam(t,provider)));
    if(rosters.some(x=>x.year!==job.year))throw Error('Season mismatch');
    data={rosters};
   }else if(job.kind==='scoring'){data=await prepareScores(job,provider)}else throw Error('Unknown job');
  }catch(e){
   const reason=e instanceof Error?e.message:'';
   error=/^(ESPN \d{3}|Game not final|Schedule mismatch|Season mismatch|Scoreboard too large|Roster exceeds size limit\.)$/.test(reason)?reason:'Provider response unavailable or invalid';
  }
  const recorded=await rpc('ob_finish_nfl_preview',{p_nonce,p_data:data,p_error:error});
  return reply(recorded?error?502:204:409);
 }catch{return reply(503)}
});
