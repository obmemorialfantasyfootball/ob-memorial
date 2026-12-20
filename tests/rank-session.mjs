// Private test process. Real message builders and gateway. No outbound network or mail.
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import {draftClaim} from '../ob-public-entry/server/draft-mail.mjs';
import {gateway} from '../ob-postseason-draft/gateway.mjs';
import {validate} from '../ob-postseason-draft/ranking.mjs';
const origin='https://obmemorialfantasyfootball.github.io',uuid=()=>crypto.randomUUID();
const policy={enabled:true,invitations:true,receipts:true,season:uuid(),since:new Date(0).toISOString(),url:origin+(process.env.OB_POSTSEASON_BUILD?'/ob-memorial/postseason/':'/ob-admin-preview/')+'draft.html'};
const email='test@example.invalid',deadline=new Date(Date.now()+3600000).toISOString();
const candidates=Object.entries({QB:10,RB:20,WR:40,TE:10,K:10,DST:14}).flatMap(([position,n])=>Array.from({length:n},(_,i)=>({id:uuid(),name:position+' player '+i,position,team:'IND'})));
let hash,receipt,submitted=0,mail;
async function rpc(name,args){
 assert.equal(args.p_season,policy.season);
 if(name==='ob_claim_draft_receipt')return receipt?{id:uuid(),receipt,email,year:2026}:null;
 if(name==='ob_claim_draft_invite'){
  hash=args.p_hash;
  return {delivery_id:uuid(),email,season_id:policy.season,expires_at:deadline};
 }
 assert.equal(hash,args.p_hash);
 if(name==='get_private_postseason_form')return receipt?{status:'submitted',confirmation_id:receipt}:{status:'open',deadline,candidates};
 assert.equal(name,'submit_postseason_ranked_preferences');
 if(receipt)throw Error('Duplicate');
 const checked=validate(candidates,args.p_preferences,args.p_priorities);
 assert.equal(checked.preferences.WR[0],candidates.find(r=>r.name==='WR player 39').id);
 assert.equal(checked.priorities[0],'WR');
 assert.equal(++submitted,1);
 receipt=uuid();mail=await draftClaim(rpc,policy);
 assert.equal(mail.to,email);assert.ok(mail.text.includes(receipt)&&!mail.text.includes('#season='));
 return receipt;
}
const invite=await draftClaim(rpc,policy);
const handle=gateway({origin,enabled:true,rateLimit:async()=>true,rpc});
console.log(JSON.stringify({link:invite.text.split('\n').find(t=>t.startsWith('https://'))}));
for await(const line of createInterface({input:process.stdin})){
 const response=await handle(new Request(origin,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:line}));
 console.log(JSON.stringify({status:response.status,body:await response.json(),submitted,receipt,mail:mail?.text}));
}
