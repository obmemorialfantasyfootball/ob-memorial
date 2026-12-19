// Only validate a challenge. No participant fields, writes or submission credentials.
const host='obmemorialfantasyfootball.github.io';
const origin='https://'+host;
Deno.serve(async req=>{
 if(req.headers.get('origin')!==origin)return new Response(null,{status:403});
 const headers={'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const reply=(status:number,verified=false)=>Response.json({verified},{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405);
 const secret=Deno.env.get('TURNSTILE_SECRET_KEY');
 if(!secret?.trim()||Deno.env.get('TURNSTILE_HOSTNAME')!==host)return reply(503);
 if(!req.body||!/^application\/json\b/i.test(req.headers.get('content-type')||''))return reply(400);
 let token;
 try{
  const reader=req.body.getReader();let size=0,body='';const decoder=new TextDecoder();
  for(;;){const {done,value}=await reader.read();if(done)break;
   size+=value.length;if(size>3072){await reader.cancel();return reply(413)}
   body+=decoder.decode(value,{stream:true});
  }
  token=JSON.parse(body+decoder.decode()).token;
 }catch{return reply(400)}
 if(typeof token!=='string'||!token.trim()||token.length>2048)return reply(400);
 try{
  const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),body:new URLSearchParams({secret,response:token})});
  if(!r.ok)return reply(502);
  const v=await r.json();
  if(v['error-codes']?.includes('invalid-input-secret'))return reply(503);
  return v.success===true&&v.hostname===host&&v.action==='entry_check'?reply(200,true):reply(422);
 }catch{return reply(502)}
});
