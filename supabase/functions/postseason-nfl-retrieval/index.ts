import {retrievePlayPage} from './espn-assignments.mjs';
import {serverPreview,playoffPreview} from './server-preview.mjs';
import {inspectSummary} from './espn-summary.mjs';
import {reconcile} from './reconcile.mjs';
const origin="https://obmemorialfantasyfootball.github.io";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function read(r:Request|Response,max:number){
  if(!r.body)throw Error("empty");
  const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let n=0,s="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      n+=value.byteLength;
      if(n>max)throw Error("size");
      s+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(s+decoder.decode());
  }finally{await reader.cancel().catch(()=>{});}
}
Deno.serve(async(req:Request)=>{
  const headers={"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Vary":"Origin"};
  const out=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
  const from=req.headers.get('origin');
  if(from!==null&&from!==origin)return out(403,{error:"Origin denied"});
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return out(405,{error:"POST required"});
  const auth=req.headers.get("authorization");
  if(!auth?.match(/^Bearer \S+$/))return out(401,{error:"Authentication required"});
  if(req.headers.get("content-type")?.split(';')[0].trim().toLowerCase()!=="application/json")return out(415,{error:"JSON required"});
  let b;
  try{
    b=await read(req,2048);
    if(!b||Object.keys(b).length!==2||typeof b.game!=="string"||typeof b.season!=="string"||!uuid.test(b.game)||!uuid.test(b.season))throw Error("invalid");
  }catch{return out(400,{error:"Invalid request"});}
  try{
    const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_ANON_KEY");
    if(!base||!key)return out(503,{error:"Service unavailable"});
    const rpc=(name:string,args:object,ms:number)=>fetch(base+"/rest/v1/rpc/"+name,{
      method:"POST",headers:{authorization:auth,apikey:key,"Content-Type":"application/json"},
      body:JSON.stringify(args),signal:AbortSignal.timeout(ms),redirect:"error"
    });
    const r=await rpc("admin_get_postseason_scoring_requirements",{p_season:b.season,p_game:b.game},10000);
    if(!r.ok)return out(r.status===401?401:403,{error:"Game access denied"});
    const q=await read(r,1048576);
    if(q.game_id!==b.game.toLowerCase()||q.scoring_approved!==false||q.rosters_published!==true||q.external_source!=="espn"||
       typeof q.external_game_id!=="string"||!/^\d{1,20}$/.test(q.external_game_id))return out(409,{error:"Game not eligible for retrieval"});
    const limit=await rpc("admin_consume_nfl_retrieval_limit",{},5000);
    if(!limit.ok)return out(503,{error:"Retrieval limit unavailable"});
    const allowed=await read(limit,1024);
    if(allowed===false)return out(429,{error:"Retrieval limit reached. Try again later."});
    if(allowed!==true)return out(503,{error:"Retrieval limit unavailable"});
    const upstream=await fetch("https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event="+q.external_game_id,{
      signal:AbortSignal.timeout(12000),redirect:"error",headers:{Accept:"application/json"}
    });
    if(!upstream.ok)return out(502,{error:"NFL provider unavailable"});
    const summary=await read(upstream,4194304);
    if(summary?.header?.id!==q.external_game_id)return out(502,{error:"NFL game identity mismatch"});
    try{

      const final=inspectSummary(summary,{external_game_id:q.external_game_id,home:q.home_team,away:q.away_team,kickoff_at:q.kickoff});
      const audit=reconcile(final,summary);
      let preview;
      if(audit.reconciled){
        try{
          const page=await retrievePlayPage(q.external_game_id);
          preview=playoffPreview(q,summary,page);
        }catch{
          preview=serverPreview(q,summary);
          preview.complete=false;
          preview.readyForReview=false;
          preview.issues.push({reason:'Check ESPN play details and game roster mappings. Automatic import is blocked.'});
        }
      }else preview=serverPreview(q,summary);
      for(const reason of audit.issues)preview.issues.push({reason});
      if(!audit.reconciled)preview.complete=false;
      const data={version:4,season:b.season,requirements:q,preview,audit,requires_review:true,summary};
      const json=JSON.stringify(data);
      if(new TextEncoder().encode(json).byteLength>6291456)return out(502,{error:"Preview too large"});
      return new Response(json,{headers});
    }catch{return out(422,{error:"Check final status, kickoff, teams and roster mappings."});}
  }catch{return out(502,{error:"Retrieval failed"});}
});
