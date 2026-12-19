// Exercise the Apps Script source without Google, network access or outgoing mail.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {gmailHandler,account} from '../ob-public-entry/server/gmail.mjs';
const probe=gmailHandler({probe:true,verify:async()=>({email:account,email_verified:true})});
const response=await probe(new Request('https://test.invalid/ready',{method:'POST',headers:{authorization:'Bearer mock'}}));
assert.equal(response.status,200);
let ready=(await response.json()).ready,quota=100,locked=false,claims=0;
const other={getHandlerFunction:()=>'unrelated'};
let triggers=[other];
const queue=[],sent=[],finished=[];
const context=vm.createContext({
 Session:{getEffectiveUser:()=>({getEmail:()=>account})},
 ScriptApp:{
  getIdentityToken:()=>'mock',getProjectTriggers:()=>triggers.slice(),
  deleteTrigger:t=>{triggers=triggers.filter(x=>x!==t)},
  newTrigger:name=>({timeBased:()=>({everyMinutes:minutes=>({create:()=>triggers.push({minutes,getHandlerFunction:()=>name})})})})
 },
 LockService:{getScriptLock:()=>({tryLock:()=>locked?false:locked=true,releaseLock:()=>locked=false})},
 MailApp:{getRemainingDailyQuota:()=>quota,sendEmail:m=>{assert(quota>0);quota--;sent.push(m.body)}},
 UrlFetchApp:{fetch:(url,options)=>{
  const route=url.split('/').at(-1);
  let result;
  if(route==='ready')result={ready};
  else if(route==='claim'){claims++;result=queue.shift()||{}}
  else {assert.equal(route,'finish');finished.push(JSON.parse(options.payload).id);result={recorded:true}}
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(result)};
 }}
});
vm.runInContext(readFileSync('ob-gmail/Code.gs','utf8'),context);
assert.throws(()=>context.startConfirmations(),/disabled/);
assert.deepEqual(triggers,[other]);
ready=true;
context.startConfirmations();context.startConfirmations();
assert.equal(triggers.length,2);
const timer=triggers[1];
assert.equal(timer.minutes,5);
const run=()=>context[timer.getHandlerFunction()]();
locked=true;run();assert.equal(claims,0);locked=false;
for(let i=0;i<288;i++)run();
assert.equal(claims,288);assert.equal(sent.length,0);
for(let i=1;i<=101;i++)queue.push({id:String(i),text:String(i),subject:'Sample',to:'test@example.invalid',attempt:1});
run();assert.equal(sent.length,10);
for(let i=0;i<10;i++)run();
assert.equal(queue.length,1);assert.equal(quota,0);
quota=100;run();run();
assert.equal(sent.length,101);assert.equal(new Set(sent).size,101);
assert.deepEqual(sent,finished);
context.stopConfirmations();assert.deepEqual(triggers,[other]);
console.log('Passed: owner lock, duplicate starts, overlapping runs, 288 empty ticks, 101 simulated confirmations across quota reset, stop');
