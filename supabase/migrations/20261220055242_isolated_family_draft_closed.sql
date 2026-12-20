-- Isolated draft. No writes to the official competition or email queues.
create table ob_private.family_contest(
 season uuid primary key references public.seasons(id),
 deadline timestamptz not null, pool jsonb not null,
 state text not null default 'draft' check(state in ('draft','open','closed','published')),
 released boolean not null default false,
 picks jsonb
);
create table ob_private.family_entry(
 season uuid references ob_private.family_contest(season), slot int check(slot between 1 and 4),
 label text not null check(length(trim(label)) between 1 and 40),
 fingerprint bytea unique, ranking jsonb, receipt uuid unique,
 primary key(season,slot),unique(season,label)
);
alter table ob_private.family_contest enable row level security;
alter table ob_private.family_entry enable row level security;
revoke all on ob_private.family_contest,ob_private.family_entry from public,anon,authenticated,service_role;

create function ob_private.family_board(s uuid) returns jsonb
language sql stable set search_path='' as $$
 with items as (
 select e.label,e.slot,k.n,k.pick,p.player_id,p.team_id
 from ob_private.family_contest c join ob_private.family_entry e on e.season=c.season
 cross join lateral jsonb_array_elements(c.picks) with ordinality k(pick,n)
 join ob_private.postseason_pool p on p.season_id=c.season and p.id=(k.pick->>'id')::uuid
 where c.season=s and (k.pick->>'slot')::int=e.slot
 ), totals as (
 select i.*,coalesce((select sum(case when i.player_id is null then
 (select (x->>'event_points')::numeric from jsonb_array_elements(g.points->'defenses') x where x->>'team_id'=i.team_id::text)
 else (select (x->>'total')::numeric from jsonb_array_elements(g.points->'players') x where x->>'player_id'=i.player_id::text)
 end) from ob_private.postseason_game_results g where g.season_id=s),0) pts from items i
 ), teams as (
 select label,slot,sum(pts) points,jsonb_agg(pick||jsonb_build_object('points',pts) order by n) roster from totals group by label,slot
 ) select jsonb_agg(to_jsonb(t) order by points desc,slot) from teams t
$$;
revoke all on function ob_private.family_board(uuid) from public,anon,authenticated,service_role;

create function public.ob_family_owner(s uuid,op text default 'review',args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare c ob_private.family_contest%rowtype; e ob_private.family_entry%rowtype; candidates jsonb; chosen jsonb:='[]'; item jsonb; pos text; r int; d timestamptz;
begin
 if ob_private.is_active_owner() is not true then raise exception 'Owner only'; end if;
 select * into c from ob_private.family_contest where season=s for update;
 if op in ('open','link','close','publish') and c.released is not true then raise exception 'Family release disabled'; end if;
 if op='setup' then
  if c.season is not null and c.state<>'draft' then raise exception 'Locked'; end if;
  if not exists(select from ob_private.postseason_pool_locks where season_id=s) then raise exception 'Lock pool first'; end if;
  select jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(n.name,t.abbreviation||' Defense'),'team',t.abbreviation,'position',p.position) order by p.position,n.name,t.abbreviation,p.id)
   into candidates from ob_private.postseason_pool p join public.nfl_teams t on t.id=p.team_id left join public.nfl_players n on n.id=p.player_id where p.season_id=s;
  if exists(select from jsonb_each_text('{"QB":4,"RB":8,"WR":12,"TE":4,"K":4,"DST":4}') x where
    (select count(*) from jsonb_array_elements(candidates) a where a->>'position'=x.key)<x.value::int) then raise exception 'Insufficient players'; end if;
  d:=(args->>'deadline')::timestamptz;
  if d is null or not isfinite(d) or d<=clock_timestamp() or jsonb_array_length(args->'order') is distinct from 4 or
    (select count(distinct lower(trim(x))) from jsonb_array_elements_text(args->'order') x)<>4 then raise exception 'Check deadline and order'; end if;
  insert into ob_private.family_contest(season,deadline,pool) values(s,d,candidates) on conflict(season) do update set deadline=d,pool=candidates where family_contest.state='draft';
  if not found then raise exception 'Locked'; end if;
  delete from ob_private.family_entry where season=s;
  insert into ob_private.family_entry(season,slot,label) select s,i,trim(x) from jsonb_array_elements_text(args->'order') with ordinality a(x,i);
 elsif op='open' and c.state='draft' and c.deadline>clock_timestamp() and args->'order'=(select jsonb_agg(label order by slot) from ob_private.family_entry where season=s) and (args->>'deadline')::timestamptz=c.deadline then
  update ob_private.family_contest set state='open' where season=s;
 elsif op='link' and c.state in ('open','published') and args->>'hash' ~ '^[a-f0-9]{64}$' then
  update ob_private.family_entry set fingerprint=decode(args->>'hash','hex') where season=s and slot=(args->>'slot')::int and label=args->>'label';
  if not found then raise exception 'Refresh'; end if;
 elsif op='close' and c.state='open' then
  if (select count(*) from ob_private.family_entry where season=s and receipt is not null)<>4 then raise exception 'Four entries required'; end if;
  for r in 0..8 loop
   for e in select * from ob_private.family_entry where season=s order by slot loop
    pos:=e.ranking->'priorities'->>r;
    select a into item from jsonb_array_elements_text(e.ranking->'preferences'->pos) with ordinality b(id,i)
      join jsonb_array_elements(c.pool) a on a->>'id'=b.id where not chosen @> jsonb_build_array(jsonb_build_object('id',b.id)) order by i limit 1;
    if item is null then raise exception 'Incomplete pool'; end if;
    chosen:=chosen||jsonb_build_array(item||jsonb_build_object('slot',e.slot,'round',r+1));
   end loop;
  end loop;
  update ob_private.family_contest set state='closed',picks=chosen where season=s;
 elsif op='publish' and c.state='closed' and jsonb_array_length(c.picks)=36 then
  update ob_private.family_contest set state='published' where season=s;
 elsif op is distinct from 'review' then raise exception 'Action unavailable';
 end if;
 return (select jsonb_build_object('state',f.state,'deadline',f.deadline,'players',jsonb_array_length(f.pool),'board',ob_private.family_board(s),
 'people',(select jsonb_agg(jsonb_build_object('label',label,'slot',slot,'issued',fingerprint is not null,'saved',receipt is not null) order by slot) from ob_private.family_entry where season=s))
 from ob_private.family_contest f where f.season=s);
end $$;
revoke all on function public.ob_family_owner(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ob_family_owner(uuid,text,jsonb) to authenticated;

create function public.ob_family_form(s uuid,secret text,entry jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c ob_private.family_contest%rowtype; e ob_private.family_entry%rowtype; keyname text; qty int; expected jsonb; actual jsonb;
begin
 if secret is null or secret !~ '^[a-f0-9]{64}$' then return null; end if;
 if not exists(select from ob_private.family_entry where season=s and fingerprint=sha256(convert_to(secret,'UTF8'))) then return null; end if;
 select * into c from ob_private.family_contest where season=s for share;
 if c.released is not true then return null; end if;
 select * into e from ob_private.family_entry where season=s and fingerprint=sha256(convert_to(secret,'UTF8')) for update;
 if not found or c.state='draft' then return null; end if;
 if e.receipt is not null then return jsonb_build_object('status','submitted','receipt',e.receipt,'label',e.label,'board',case when c.state='published' then ob_private.family_board(s) end); end if;
 if c.state<>'open' or c.deadline<=clock_timestamp() then return null; end if;
 if entry is null then return jsonb_build_object('status','open','label',e.label,'deadline',c.deadline,'candidates',c.pool); end if;
 if jsonb_array_length(entry->'priorities') is distinct from 9 or (select count(*) from jsonb_object_keys(entry->'preferences'))<>6
  or octet_length(entry::text)>65536 then raise exception 'Invalid entry'; end if;
 for keyname,qty in select key,value::int from jsonb_each_text('{"QB":1,"RB":2,"WR":3,"TE":1,"K":1,"DST":1}') loop
  if (select count(*) from jsonb_array_elements_text(entry->'priorities') x where x=keyname)<>qty then raise exception 'Invalid priorities'; end if;
  select jsonb_agg(x->>'id' order by x->>'id') into expected from jsonb_array_elements(c.pool) x where x->>'position'=keyname;
  select jsonb_agg(x order by x) into actual from jsonb_array_elements_text(entry->'preferences'->keyname) x;
  if expected is distinct from actual then raise exception 'Invalid rankings'; end if;
 end loop;
 if c.deadline<=clock_timestamp() then return null; end if;
 update ob_private.family_entry set receipt=gen_random_uuid(),ranking=entry where season=s and slot=e.slot returning receipt into e.receipt;
 return jsonb_build_object('status','submitted','receipt',e.receipt,'label',e.label);
end $$;
revoke all on function public.ob_family_form(uuid,text,jsonb) from public,anon,authenticated,service_role;
-- Intake remains revoked until separate release authorization.
