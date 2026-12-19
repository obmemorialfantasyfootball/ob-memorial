import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {gmailHandler,account} from '../ob-public-entry/server/gmail.mjs';
const data=JSON.parse(readFileSync(0,'utf8')),src=readFileSync('ob-gmail/Code.gs','utf8');
let queue=[...data],out=[],messages=[],claimed=0;
async function rpc(name,args){
 if(name==='claim_confirmation_emails'){
  claimed++;
  const r=queue.shift();
  return r?[{email_log_id:r.email_log_id,attempt_count:1}]:[];
 }
 if(name==='get_confirmation_receipt')return data.find(x=>x.email_log_id===args.p_email_log);
 assert.equal(name,'record_confirmation_email_outcome');out.push(args);
}
const verify=async t=>({email:t==='owner'?account:'other@example.invalid',email_verified:t!=='invalid'});
const handler=gmailHandler({verify,rpc,enabled:true});
const request=(route,body={},token='owner')=>new Request('https://mock.invalid/'+route,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)});
assert.equal((await gmailHandler({verify,rpc})(request('claim'))).status,503);
assert.equal((await handler(request('claim',{},'other'))).status,403);
assert.equal(claimed,0);
const jobs=[];
for(let i=0;i<3;i++)jobs.push(await (await handler(request('claim'))).json());
assert.equal(jobs.length,3);
let quota=0,locked=false,fail=false,user=account,finished=[];
const context=vm.createContext({
 Session:{getEffectiveUser:()=>({getEmail:()=>user})},
 ScriptApp:{getIdentityToken:()=>'owner'},
 LockService:{getScriptLock:()=>({tryLock:()=>locked?false:locked=true,releaseLock:()=>locked=false})},
 MailApp:{getRemainingDailyQuota:()=>quota,sendEmail:m=>{messages.push(m);if(fail)throw Error();quota--}},
 UrlFetchApp:{fetch:(url,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer owner');
  const body=JSON.parse(opts.payload);
  const response=url.endsWith('/claim')?jobs.shift()||{}:(finished.push(body),{recorded:true});
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(response)};
 }}
});
vm.runInContext(src,context);
context.processConfirmations();assert.equal(jobs.length,3);
user='other@example.invalid';quota=1;assert.throws(()=>context.processConfirmations());user=account;
assert(!locked);context.processConfirmations();assert.equal(jobs.length,2);
quota=5;fail=true;assert.throws(()=>context.processConfirmations());assert.equal(jobs.length,1);
fail=false;context.processConfirmations();assert.equal(messages.length,3);
for(const [i,m] of messages.entries()){
 assert.equal(m.to,data[i].email);assert(m.body.includes(data[i].confirmation_id));
 assert(m.body.includes('Combined score prediction: '+data[i].bonus_prediction));
 for(const p of data[i].picks)assert(m.body.includes('Group '+p.group_number+': '+p.name));
 assert.equal((await handler(request('finish',finished[i]))).status,200);
 assert.equal(out[i].p_id,data[i].email_log_id);
}
assert.deepEqual(out.map(x=>x.p_outcome),['accepted','uncertain','accepted']);
queue.push(data[0]);data[0].email='a@example.invalid,b@example.invalid';
assert.equal((await handler(request('claim'))).status,422);
assert.equal(out.at(-1).p_outcome,'permanent');
console.log('Gmail mock passed: 42 picks, quotas, owner check, interrupted send, recipient isolation');
