// Supply the synthetic receipts array from confirmation-rollback.sql on stdin.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createOperations} from '../ob-public-entry/server/operations.mjs';
import {createResendSender} from '../ob-public-entry/server/resend.mjs';
import {createEmailRpc} from '../ob-public-entry/server/email-db.mjs';
const receipts=JSON.parse(readFileSync(0,'utf8'));
assert.equal(receipts.length,3);
const jobs=receipts.map(r=>({email_log_id:r.email_log_id,attempt_count:1}));
const results=[],messages=[];
const rpc=createEmailRpc({url:'https://db.invalid',key:'test',fetcher:async(url,opts)=>{
 const name=url.pathname.split('/').pop(),args=JSON.parse(opts.body);
 if(name==='claim_confirmation_emails')return Response.json(jobs.splice(0,args.p_limit));
 if(name==='get_confirmation_receipt')return Response.json(receipts.find(r=>r.email_log_id===args.p_email_log));
 if(name==='record_confirmation_email_outcome'){results.push(args);return new Response(null,{status:204})}
 if(name==='retry_confirmation_notifications')return Response.json(0);
 throw Error('Unknown call');
}});
const send=createResendSender({from:'ob@example.invalid',apiKey:'test',fetcher:async(url,opts)=>{
 messages.push([JSON.parse(opts.body),opts.headers['Idempotency-Key']]);
 return Response.json({id:'mock-'+messages.length});
}});
const secret='synthetic-only-'.repeat(3);
const handler=createOperations({rpc,send,secret,enabled:true});
const response=await handler(new Request('https://worker.invalid/process',{method:'POST',headers:{Authorization:'Bearer '+secret}}));
assert.equal(response.status,200);
assert.deepEqual(await response.json(),{claimed:3,recorded:3,recovered:0});
assert.equal(messages.length,3);
assert.equal(new Set(messages.map(m=>m[1])).size,3);
for(const [i,r] of receipts.entries()){
 const [m,k]=messages[i];
 assert.match(r.email,/@example\.invalid$/);
 assert.deepEqual(m.to,[r.email]);
 assert.equal(k,'confirmation-'+r.email_log_id);
 assert.equal(results[i].p_id,r.email_log_id);
 assert.equal(results[i].p_provider_id,'mock-'+(i+1));
 assert.equal(results[i].p_outcome,'accepted');
 const lines=m.text.split('\n');
 assert(lines.includes('Confirmation: '+r.confirmation_id));
 assert(lines.includes('Combined score prediction: '+(r.participant_name==='Fixture 1'?3:42)));
 assert.equal(lines.filter(l=>l.startsWith('Group ')).length,14);
 for(const pick of r.picks)assert(lines.includes('Group '+pick.group_number+': '+pick.name));
 for(const other of receipts)if(r!==other)assert(!m.text.includes(other.confirmation_id));
}
console.log('3 synthetic messages matched all 42 saved picks, predictions, recipients and confirmation IDs');
