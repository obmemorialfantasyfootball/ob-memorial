// Use a disposable Unix socket only. Never connect to the live service.
import {fixture} from './fixture.mjs';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const {Client}=await import(process.env.PG_MODULE||'pg');
const dir=mkdtempSync('/tmp/ob-local-'),data=dir+'/data';
const ctl=(...args)=>execFileSync('pg_ctl',['-D',data,...args],{stdio:'inherit'});
const clients=[];
async function client(){
 const c=new Client({host:dir,user:'postgres',database:'postgres',port:5432,ssl:false});
 await c.connect();clients.push(c);return c;
}
let started=false;
try{
 execFileSync('initdb',['-U','postgres','-A','trust','--no-locale','-E','UTF8','-D',data]);
 ctl('start','-w','-l',dir+'/log','-o',"-c listen_addresses='' -k "+dir+' -p 5432');started=true;
 const db=await client();db.exec=q=>db.query(q);
 const {s,owner,order,deadline,form,issue,secrets,priorities}=await fixture(db);
 await owner('open',{order,deadline});
 for(let i=0;i<4;i++)await issue(i,secrets[i]);
 const {candidates}=await form(secrets[0]);
 const preferences=Object.fromEntries(priorities.map(p=>[p,candidates.filter(x=>x.position===p).map(x=>x.id)]));
 const sessions=await Promise.all(Array.from({length:8},async()=>{
  const c=await client();await c.query("set role anon;set statement_timeout='6s'");return c;
 }));
 await db.query('begin;select * from ob_private.family_entry for update');
 const race=Promise.all(sessions.map((c,i)=>c.query('select public.ob_family_form($1,$2,$3) result',[s,secrets[i%4],{preferences,priorities:i<4?priorities:[...priorities].reverse()}])));
 let waiting=0;
 for(let i=0;i<60&&waiting<8;i++){
  await new Promise(resolve=>setTimeout(resolve,20));
  const res=await db.query("select count(*) n from pg_stat_activity where wait_event_type='Lock' and pid<>pg_backend_pid()");
  waiting=Number(res.rows[0].n);
 }
 await db.query('commit');
 const receipts=(await race).map(r=>r.rows[0].result.receipt);
 assert.equal(waiting,8);assert.equal(new Set(receipts).size,4);
 assert.deepEqual(receipts.slice(0,4),receipts.slice(4));
 const saved=(await db.query('select slot,ranking from ob_private.family_entry order by slot')).rows;
 const review=await owner('close');
 assert.equal(saved.length,4);
 for(const row of saved)assert.deepEqual(review.board.find(x=>x.slot===row.slot).roster.map(x=>x.position),row.ranking.priorities);
 assert.equal(new Set(review.board.flatMap(x=>x.roster.map(p=>p.id))).size,36);
 console.log('8 simultaneous requests, 4 distinct receipts, 4 unchanged entries, 36 unique picks passed');
}finally{
 await Promise.allSettled(clients.map(c=>c.end()));
 if(started)ctl('stop','-m','immediate','-w');
 rmSync(dir,{recursive:true,force:true});
}
