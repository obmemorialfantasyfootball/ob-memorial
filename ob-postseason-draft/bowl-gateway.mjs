// Dependency-injected server handler; never import into the participant browser.
export function gateway({origin,rpc,rateLimit,enabled=false}) {
 if(!origin || typeof rpc!=='function') throw Error('Configuration required');
 return async request=>{
 const headers={'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'};
 const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
 if(request.headers.get('origin')!==origin)return reply(403,{error:'Forbidden'});
 headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='Content-Type';
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(!enabled||typeof rateLimit!=='function')return reply(503,{error:'Predictions unavailable'});
 if(request.method!=='POST')return reply(405,{error:'Method not allowed'});
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(415,{error:'JSON required'});
 try{
 const reader=request.body?.getReader();if(!reader)return reply(400,{error:'Body required'});
 let size=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1024){await reader.cancel();return reply(413,{error:'Request too large'});}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 const b=JSON.parse(new TextDecoder().decode(bytes));
 if(!b||!['season,token','margin,season,token,total'].includes(Object.keys(b).sort().join(','))||typeof b.season!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(b.season)||typeof b.token!=='string'||!/^[0-9a-f]{64}$/.test(b.token))return reply(400,{error:'Invalid invitation'});
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(b.token))),x=>x.toString(16).padStart(2,'0')).join('');
 try{const allowed=await rateLimit({season:b.season.toLowerCase(),hash});if(allowed===false){headers['Retry-After']='600';return reply(429,{error:'Too many requests. Try again in ten minutes.'});}if(allowed!==true)throw Error();}catch{return reply(503,{error:'Predictions unavailable'});}
 const args={p_season:b.season,p_hash:hash};
 if(Object.hasOwn(b,'total')){
  if(!Number.isInteger(b.total)||!Number.isInteger(b.margin)||b.total<1||b.total>1998||b.margin<1||b.margin>Math.min(b.total,999))return reply(400,{error:'Check both numbers'});
  Object.assign(args,{p_total:b.total,p_margin:b.margin});
 }
 try{
  const result=await rpc('sb_prediction',args);
  if(!result)return reply(403,{error:'Invitation unavailable'});
  const {status,home,away,kickoff}=result;
  if(status==='open')return reply(200,{status,home,away,kickoff});
  if(['closed','saved','submitted'].includes(status))return reply(200,{status});
  throw Error();
 }catch{return reply(503,{error:'Check your link again'});}
 }catch{return reply(400,{error:'Invalid request'});}
 };
}
