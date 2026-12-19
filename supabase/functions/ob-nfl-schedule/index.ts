import {retrieveScoreboard} from './espn.mjs';
const origin="https://obmemorialfantasyfootball.github.io";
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
    if(!b||Object.keys(b).length!==1||typeof b.date!=='string'||!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(b.date)
      ||new Date(b.date+'T00:00:00Z').toISOString().slice(0,10)!==b.date)throw Error('date');
  }catch{return out(400,{error:"Invalid request"});}
  try{
    const base=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_ANON_KEY");
    if(!base||!key)return out(503,{error:"Service unavailable"});
    const rpc=(name:string,args:object,ms:number)=>fetch(base+"/rest/v1/rpc/"+name,{
      method:"POST",headers:{authorization:auth,apikey:key,"Content-Type":"application/json"},
      body:JSON.stringify(args),signal:AbortSignal.timeout(ms),redirect:"error"
    });
    const access=await rpc("get_admin_access",{},5000);
    if(!access.ok||(await read(access,1024))?.authorized!==true)return out(403,{error:"Administrator access required"});
    const limit=await rpc("admin_consume_nfl_retrieval_limit",{},5000);
    if(!limit.ok)return out(503,{error:"Retrieval limit unavailable"});
    const allowed=await read(limit,1024);
    if(allowed===false)return out(429,{error:"Retrieval limit reached. Try again later."});
    if(allowed!==true)return out(503,{error:"Retrieval limit unavailable"});
    let games;
    try{
      games=await retrieveScoreboard({date:b.date.replaceAll('-',''),enabled:true,
        fetcher:async(url:string,opts:RequestInit)=>{
          const response=await fetch(url,{...opts,headers:{Accept:'application/json','User-Agent':'OBMemorialSchedule/2.0'}});
          if(!response.ok)console.warn('ESPN HTTP status',response.status);
          return response;
        }});
    }catch(e){
      const msg=e instanceof Error?e.message:'';
      const failure=['Scoreboard retrieval failed','Scoreboard too large','Missing response body','Missing scoreboard events','Invalid competition','Invalid competitors','Unknown NFL team'].includes(msg)?msg:'Network or data error';
      console.warn('Schedule provider failure',failure);
      return out(502,{error:'ESPN lookup failed',browser_lookup:true,date:b.date});
    }
    if(games.length>32||games.some((game:{external_game_id:string;slate_date:string})=>
      !/^[0-9]{1,20}$/.test(game.external_game_id)||game.slate_date!==b.date))
      return out(422,{error:"Schedule date or identity mismatch"});
    return out(200,{date:b.date,games,requires_review:true});
  }catch{return out(503,{error:"Access check unavailable"});}
});
