import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE||'@electric-sql/pglite');
const db=new PGlite();
const sql=async(q,params=[])=> (await db.query(q,params)).rows[0]?.v;
await db.exec(`create role anon; create role authenticated; create schema ob_private;
create function ob_private.is_active_owner() returns boolean language sql as 'select current_user=current_user and current_setting(''app.owner'',true)=''yes''';
create table public.seasons(id uuid primary key);
create table public.nfl_teams(id uuid primary key, abbreviation text);
create table public.nfl_players(id uuid primary key,name text);
create table ob_private.postseason_pool_locks(season_id uuid);
create table ob_private.postseason_pool(season_id uuid,id uuid,team_id uuid,player_id uuid,position text);
create table ob_private.postseason_game_results(season_id uuid,points jsonb);
`);
await db.exec(readFileSync('ob-family/family.sql','utf8'));
const s=randomUUID(),t=randomUUID(),order=['A','B','C','D'],deadline=new Date(Date.now()+86400000).toISOString(),secrets=order.map((_,i)=>String(i+1).repeat(64));
const owner=(op='review',args={})=>sql('select public.ob_family_owner($1,$2,$3) v',[s,op,JSON.stringify(args)]);
const form=(secret,entry=null)=>sql('select public.ob_family_form($1,$2,$3) v',[s,secret,entry&&JSON.stringify(entry)]);
const issue=(i,key)=>owner('link',{slot:i+1,label:order[i],hash:createHash('sha256').update(key).digest('hex')});
await assert.rejects(owner(),/Owner only/);
await db.exec(`set app.owner='yes';insert into seasons values('${s}');insert into nfl_teams values('${t}','IND');`);
await assert.rejects(owner('setup',{order,deadline}),/Lock pool/);
await db.exec(`insert into ob_private.postseason_pool_locks values('${s}');`);
const priorities='QB RB RB WR WR WR TE K DST'.split(' ');
let first;
for(const p of priorities)for(let i=0;i<4;i++){
 const player=randomUUID(),team=randomUUID();
 first??=player;
 await db.exec(`insert into nfl_teams values('${team}','T${i}');insert into nfl_players values('${player}','${p} ${i}');insert into ob_private.postseason_pool values('${s}',gen_random_uuid(),'${team}',${p==='DST'?'null':"'"+player+"'"},'${p}');`);
}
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
