// Server only. Svix-style signed raw payload; verify before parsing.
import {Buffer} from 'node:buffer';
import {createHmac,timingSafeEqual} from 'node:crypto';
export function createWebhook({secret,rpc,enabled=false,now=()=>Date.now()}){
 if(enabled && (typeof secret!=='string'||!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret)||Buffer.from(secret.slice(6),'base64').length<16))throw Error('Invalid webhook secret');
 return async req=>{
 const reply=(status)=>new Response(null,{status});
 if(!enabled)return reply(503);
 if(req.method!=='POST')return reply(405);
 const id=req.headers.get('svix-id'),ts=req.headers.get('svix-timestamp'),sig=req.headers.get('svix-signature');
 if(!id||!/^[-_a-zA-Z0-9]{1,200}$/.test(id)||!ts||!/^\d{1,12}$/.test(ts)||Math.abs(now()/1000-Number(ts))>300||!sig||sig.length>4096)return reply(401);
 let raw;try{const reader=req.body?.getReader();if(!reader)return reply(400);let size=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();return reply(413);}chunks.push(Buffer.from(value));}raw=Buffer.concat(chunks);}catch{return reply(400);}
 const expected=createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(`${id}.${ts}.`).update(raw).digest();
 if(!sig.split(/\s+/).some(s=>{if(!s.startsWith('v1,'))return false;const b=Buffer.from(s.slice(3),'base64');return b.length===expected.length&&timingSafeEqual(b,expected);}))return reply(401);
 let event;try{event=JSON.parse(raw.toString('utf8'));}catch{return reply(400);}
 const outcome={'email.delivered':'delivered','email.bounced':'bounced'}[event?.type];
 if(!['delivered','bounced'].includes(outcome))return reply(204);
 const provider=event?.data?.email_id;if(typeof provider!=='string'||!provider.trim()||provider.length>200)return reply(400);
 try{const result=await rpc('ingest_confirmation_notification',{p_event:id,p_provider:provider,p_outcome:outcome});if(typeof result!=='boolean')return reply(503);return reply(204);}catch{return reply(503);}
 };
}
