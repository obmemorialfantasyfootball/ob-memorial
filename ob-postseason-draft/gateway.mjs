// Dependency-injected server handler; never import into the participant browser.
export function gateway({origin,rpc,rateLimit,enabled=false}) {
 if(!origin || typeof rpc!=='function') throw Error('Configuration required');
 return async request=>{
 const headers={'Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'};
 const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
 if(request.headers.get('origin')!==origin)return reply(403,{error:'Forbidden'});
 headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='Content-Type';
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(!enabled||typeof rateLimit!=='function')return reply(503,{error:'Draft unavailable'});
 if(request.method!=='POST')return reply(405,{error:'Method not allowed'});
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return reply(415,{error:'JSON required'});
 try{
 const reader=request.body?.getReader();if(!reader)return reply(400,{error:'Body required'});
 let size=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();return reply(413,{error:'Request too large'});}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 const b=JSON.parse(new TextDecoder().decode(bytes));
 if(!b||!['season,token','preferences,priorities,season,token'].includes(Object.keys(b).sort().join(','))||typeof b.season!=='string'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(b.season)||typeof b.token!=='string'||!/^[0-9a-f]{64}$/.test(b.token))return reply(400,{error:'Invalid invitation'});
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(b.token))),x=>x.toString(16).padStart(2,'0')).join('');
 try{const allowed=await rateLimit({season:b.season.toLowerCase(),hash});if(allowed===false){headers['Retry-After']='600';return reply(429,{error:'Too many requests. Try again in ten minutes.'});}if(allowed!==true)throw Error();}catch{return reply(503,{error:'Draft unavailable'});}
 if(Object.hasOwn(b,'preferences')){
 const counts={QB:1,RB:2,WR:3,TE:1,K:1,DST:1}, uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
 if(!b.preferences||Object.keys(b.preferences).length!==6||!Array.isArray(b.priorities)||b.priorities.length!==9||Object.entries(counts).some(([p,n])=>{const r=b.preferences[p];return b.priorities.filter(x=>x===p).length!==n||!Array.isArray(r)||r.length<n||r.length>500||new Set(r.map(x=>String(x).toLowerCase())).size!==r.length||r.some(x=>typeof x!=='string'||!uuid.test(x));}))return reply(400,{error:'Invalid rankings'});
 try{const receipt=await rpc('submit_postseason_ranked_preferences',{p_season:b.season,p_hash:hash,p_preferences:b.preferences,p_priorities:b.priorities});if(typeof receipt!=='string'||!uuid.test(receipt))throw Error();return reply(200,{status:'submitted',receipt});}catch{return reply(503,{error:'Submission not confirmed. Reopen your invitation to check status.'});}
 }
 let result;try{result=await rpc('get_private_postseason_form',{p_season:b.season,p_hash:hash});}catch{return reply(503,{error:'Draft unavailable'});}
 if(result===null)return reply(403,{error:'Invitation unavailable'});
 if(result?.status==='submitted'){if(typeof result.confirmation_id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(result.confirmation_id))return reply(503,{error:'Receipt unavailable'});return reply(200,{status:'submitted',receipt:result.confirmation_id});}
 if(result?.status!=='open'||!Array.isArray(result.candidates))return reply(503,{error:'Draft unavailable'});
 return reply(200,{status:'open',deadline:result.deadline,candidates:result.candidates.map(({id,name,position,team})=>({id,name,position,team}))});
 }catch{return reply(400,{error:'Invalid request'});}
 };
}
