import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
// Only for a fresh disposable local database.
export async function fixture(db){
const sql=async(q,params=[])=> (await db.query(q,params)).rows[0]?.v;
await db.exec(`create role service_role; create role anon; create role authenticated; create schema ob_private;
create function ob_private.is_active_owner() returns boolean language sql as 'select current_user=current_user and current_setting(''app.owner'',true)=''yes''';
create table public.seasons(id uuid primary key);
create table public.nfl_teams(id uuid primary key, abbreviation text);
create table public.nfl_players(id uuid primary key,name text);
create table ob_private.postseason_pool_locks(season_id uuid);
create table ob_private.postseason_pool(season_id uuid,id uuid,team_id uuid,player_id uuid,position text);
create table ob_private.postseason_game_results(season_id uuid,points jsonb,game_id uuid);
create table public.nfl_games(id uuid primary key,status text,home_score integer,away_score integer,kickoff timestamptz);
create function ob_private.sb_match(s uuid) returns table(game uuid,home text,away text,kickoff timestamptz,open boolean)
language sql as 'select id,''IND'',''DET'',kickoff,status=''scheduled'' and kickoff>clock_timestamp() from public.nfl_games';
`);
await db.exec(readFileSync('ob-family/family.sql','utf8'));
await db.exec(readFileSync('ob-family/finals.sql','utf8'));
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
await owner('setup',{order,deadline});
await assert.rejects(owner('open',{order,deadline}),/Family release disabled/);
await db.exec('set role anon');
await assert.rejects(form(secrets[0]),/permission denied/);
await db.exec('reset role');
if(!process.env.BRIDGE)console.log('Deployment locks verified');
await db.exec("grant execute on function public.ob_family_form(uuid,text,jsonb) to anon; update ob_private.family_contest set released=true");
return {s,order,deadline,secrets,owner,form,issue,priorities,first,sql};
}
