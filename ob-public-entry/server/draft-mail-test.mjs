import assert from 'node:assert/strict';
import {gmailHandler,account} from './gmail.mjs';
import {invitation} from '../../ob-postseason-draft/connection.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const season=crypto.randomUUID(),id=crypto.randomUUID(),receipt=crypto.randomUUID(),delivery=crypto.randomUUID();
const draft={enabled:true,season,since:'2020-01-01T00:00Z',url:'https://example.invalid/draft/',invitations:true,receipts:true};
const called=[],out=[];
let count=0,invites=0,hash;
const rpc=async(name,args)=>{
 called.push(name);
 if(name==='ob_claim_draft_receipt')return count++?null:{id,email:'first@example.invalid',year:2026,receipt};
 if(name==='ob_claim_draft_invite'){
  if(invites++)return null;
  hash=args.p_hash;
  return {delivery_id:delivery,season_id:season,email:'other@example.invalid',expires_at:new Date(Date.now()+60000).toISOString()};
 }
 if(!['ob_finish_draft_receipt','finish_postseason_invitation'].includes(name))throw Error('unexpected call');
 out.push(args);return true;
};
const verify=async()=>({email:account,email_verified:true});
const call=(h,path,payload={})=>h(new Request('https://example.invalid/'+path,{method:'POST',headers:{Authorization:'Bearer fixture'},body:JSON.stringify(payload)}));
const disabled=gmailHandler({verify,rpc,draft});
assert.equal((await call(disabled,'claim')).status,503);
assert.equal(called.length,0);
const h=gmailHandler({verify,rpc,draft,enabled:true,weekly:false});
const jobs=[];
for(let i=0;i<2;i++)jobs.push(await (await call(h,'claim')).json());
assert.deepEqual(await (await call(h,'claim')).json(),{});
const sent=[],finished=[];
const context=vm.createContext({Session:{getEffectiveUser:()=>({getEmail:()=>account})},ScriptApp:{getIdentityToken:()=>'mock'},
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
 MailApp:{getRemainingDailyQuota:()=>10,sendEmail(msg){sent.push(msg);if(sent.length===2)throw Error('unknown')}},
 UrlFetchApp:{fetch(url,opts){
  if(url.endsWith('/finish'))finished.push(JSON.parse(opts.payload));
  const data=url.endsWith('/claim')?jobs.shift()||{}:{recorded:true};
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(data)};
 }}});
vm.runInContext(readFileSync(new URL('../../ob-gmail/Code.gs',import.meta.url),'utf8'),context);
assert.throws(()=>context.processConfirmations(),/interrupted/);
assert.equal(sent[0].to,'first@example.invalid');assert(sent[0].body.includes(receipt));assert(!sent[0].body.includes('token='));
assert.equal(sent[1].to,'other@example.invalid');
assert.equal(sent[1].subject,'OB Memorial postseason draft — submit your rankings');
for(const phrase of ['Eastern time deadline','keep this link private','nine roster slots','Rank every player and defense','rankings are final','Save your confirmation number','first place through tenth','Practice picks don’t count','ob-memorial/#rules'])assert(sent[1].body.includes(phrase));
assert.equal(sent[1].body.split('token=').length,2);
assert(!sent[1].subject.includes('token='));
const link=new URL(sent[1].body.split('\n')[2]),key=invitation(link.hash);
assert.equal(link.search,'');assert.equal(key.season,season);
assert.equal(createHash('sha256').update(key.token).digest('hex'),hash);
for(const f of finished)assert.equal((await call(h,'finish',f)).status,200);
assert.deepEqual(out,[{p_id:id,p_status:'accepted'},{p_delivery:delivery,p_status:'uncertain',p_provider_id:null}]);
assert.equal((await call(h,'finish',{id,attempt:1,outcome:'accepted'})).status,403);
console.log('Gmail draft invitation, private fragment, receipt, disabled mode and uncertain handoff passed');
