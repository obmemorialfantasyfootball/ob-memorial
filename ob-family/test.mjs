import {fixture} from './fixture.mjs';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE||'@electric-sql/pglite');
const db=new PGlite();
const {s,order,deadline,secrets,owner,form,issue,priorities,first,sql}=await fixture(db);
if(process.env.BRIDGE){
 const {createInterface}=await import("node:readline");console.log(s);
 for await(const line of createInterface({input:process.stdin})){
 const {kind,data}=JSON.parse(line);assert.equal(data.s,s);
 console.log(JSON.stringify(kind==="ob_family_owner"?await owner(data.op,data.args):await form(data.secret,data.entry)));
 }
 await db.close();process.exit(0);
}
await assert.rejects(owner('setup',{order:['A','A','B','C'],deadline}));
const setup=await owner('setup',{order,deadline});assert.equal(setup.players,36);
await assert.rejects(owner('link',{}));
await owner('open',{order,deadline});
await assert.rejects(owner('setup',{order,deadline}));
await issue(0,'9'.repeat(64));
for(let i=0;i<4;i++)await issue(i,secrets[i]);
assert.equal(await form('9'.repeat(64)),null);
assert.equal(await form('0'.repeat(64)),null);
await db.exec('set role anon');
await assert.rejects(owner(),/permission denied/);
await assert.rejects(sql('select * from ob_private.family_entry'));
const {candidates}=await form(secrets[0]);
const preferences=Object.fromEntries(priorities.map(p=>[p,candidates.filter(x=>x.position===p).map(x=>x.id)]));
const entry={preferences,priorities};
await assert.rejects(form(secrets[0],{...entry,preferences:{...preferences,QB:Array(4).fill(preferences.QB[0])}}),/Invalid rankings/);
await db.exec('reset role');
await assert.rejects(owner('close'),/Four entries/);
await db.exec("begin; update ob_private.family_contest set deadline=now()-interval '1 second'");
assert.equal(await form(secrets[0],entry),null);
await db.exec('rollback');
assert.equal((await form(secrets[0])).status,'open');
const reverse=[...priorities].reverse();
for(const secret of secrets){
 const a=await form(secret,secret===secrets[2]?{preferences,priorities:reverse}:entry);assert.ok(a.receipt);
 assert.equal((await form(secret,{...entry,priorities:[...priorities].reverse()})).receipt,a.receipt);
 assert.equal((await form(secret)).board,null);
}
const preview=await owner('close');
assert.equal((await form(secrets[1])).board,null);
assert.equal(new Set(preview.board.flatMap(x=>x.roster.map(y=>y.id))).size,36);
for(const x of preview.board)assert.deepEqual(x.roster.map(y=>y.position),x.slot===3?reverse:priorities);
await owner('publish');
await db.query('insert into ob_private.postseason_game_results values($1,$2)',[s,JSON.stringify({players:[{player_id:first,total:12.35}],defenses:[]})]);
const board=(await form(secrets[3])).board;
assert.equal(board[0].points,12.35);assert.equal(board.length,4);
assert(!JSON.stringify(board).includes('receipt'));
const defense=await sql("select team_id v from ob_private.postseason_pool where position='DST' limit 1");
await db.query('insert into ob_private.postseason_game_results values($1,$2)',[s,JSON.stringify({players:[],defenses:[{team_id:defense,event_points:5}]})]);
const combined=async()=> (await form(secrets[1])).board.reduce((sum,x)=>sum+x.points,0);
assert.equal(await combined(),17.35);
await db.exec("delete from ob_private.postseason_game_results where points->'players'='[]'::jsonb");
assert.equal(await combined(),12.35);
console.log('Passed: expired deadline, different position orders, defense scoring and correction');
console.log('Passed: owner access, private links, replacement, duplicate protection, 36 unique selections, private release and scoring');
await db.close();
