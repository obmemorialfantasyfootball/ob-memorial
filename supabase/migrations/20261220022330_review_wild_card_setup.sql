create function ob_private.playoff_code(code text) returns text language sql immutable set search_path='' as $$
 select coalesce('{"JAC":"JAX","WSH":"WAS","LA":"LAR"}'::jsonb->>code,code)
$$;
create function ob_private.playoff_parse(yr int,ranks jsonb,board jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare seeds jsonb; complete boolean; games jsonb;
begin
 with entries as (
  select c->>'abbreviation' conf,ob_private.playoff_code(t#>>'{team,abbreviation}') club,
   (select (x->>'value')::numeric from jsonb_array_elements(t->'stats') x where x->>'name'='playoffSeed') seed,
   (select sum((x->>'value')::numeric) from jsonb_array_elements(t->'stats') x where x->>'name' in ('wins','losses','ties') having count(distinct x->>'name')=3 and count(*)=3) played
  from jsonb_array_elements(ranks->'children') c cross join lateral jsonb_array_elements(c#>'{standings,entries}') t
  where c#>>'{standings,season}'=yr::text and c#>>'{standings,seasonType}'='2'
 ), verified as (
  select e.* from entries e join public.nfl_teams t on t.abbreviation=e.club and t.conference=e.conf
  where e.seed between 1 and 16 and e.seed=trunc(e.seed)
 )
 select jsonb_agg(jsonb_build_object('team',club,'conference',conf,'seed',seed::int) order by conf,seed) filter(where seed<=7),
  bool_and(coalesce(played=17,false))
 into seeds,complete from verified having count(*)=32 and count(distinct club)=32 and count(distinct (conf,seed))=32 and (select count(*) from entries)=32;
 if jsonb_array_length(seeds) is distinct from 14 then return '{"status":"standings"}';end if;
 if not complete then return jsonb_build_object('status','provisional','teams',seeds);end if;
 with events as (
  select e->>'id' external_id,(e->>'date')::timestamptz kickoff,
   (select ob_private.playoff_code(x#>>'{team,abbreviation}') from jsonb_array_elements(e#>'{competitions,0,competitors}') x where x->>'homeAway'='home') home,
   (select ob_private.playoff_code(x#>>'{team,abbreviation}') from jsonb_array_elements(e#>'{competitions,0,competitors}') x where x->>'homeAway'='away') away
  from jsonb_array_elements(board->'events') e where e#>>'{season,year}'=yr::text and e#>>'{season,type}'='3'
   and e#>>'{week,number}'='1' and e#>>'{competitions,0,timeValid}'='true'
   and e#>>'{status,type,name}' in ('STATUS_SCHEDULED','STATUS_FINAL','STATUS_IN_PROGRESS')
   and jsonb_array_length(e#>'{competitions,0,competitors}')=2 and e->>'id'~'^[0-9]{1,20}$'
   and e->>'date'~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?Z$'
 ), pairs as (
  select e.* from events e join jsonb_array_elements(seeds) h on h->>'team'=home
   join jsonb_array_elements(seeds) a on a->>'team'=away
  where h->>'conference'=a->>'conference' and (h->>'seed')::int between 2 and 4 and (h->>'seed')::int+(a->>'seed')::int=9
   and (kickoff at time zone 'America/New_York')::date between make_date(yr+1,1,1) and make_date(yr+1,1,31)
 )
 select jsonb_agg(to_jsonb(p) order by kickoff,external_id) into games from pairs p
 having count(*)=6 and count(distinct external_id)=6 and count(distinct home)=6 and count(distinct away)=6 and jsonb_array_length(board->'events')=6;
 return jsonb_build_object('status',case when games is null then 'waiting' else 'ready' end,'teams',seeds,'games',games);
end $$;
create table ob_private.playoff_fetch(
 season_id uuid primary key references public.seasons(id),yr integer not null,
 ranks_id bigint not null,board_id bigint not null,requested timestamptz not null
);
alter table ob_private.playoff_fetch enable row level security;
revoke all on ob_private.playoff_fetch from public,anon,authenticated,service_role;

create function public.owner_playoff_schedule(p_season uuid,p_fetch boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.seasons%rowtype; job ob_private.playoff_fetch%rowtype; ranks jsonb; board jsonb; result jsonb; configured boolean;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 select * into s from public.seasons where id=p_season and status in ('active','draft') for update;
 if not found then return '{"status":"inactive"}';end if;
 select * into job from ob_private.playoff_fetch where season_id=p_season;
 if job.requested is null or job.yr<>s.year or job.requested<now()-interval '10 minutes' or
    (p_fetch and job.requested<now()-interval '30 seconds') then
  if not coalesce(p_fetch,false) then return '{"status":"expired"}';end if;
  for i in 1..2 loop
   if not public.admin_consume_nfl_retrieval_limit() then return '{"status":"limited"}';end if;
  end loop;
  insert into ob_private.playoff_fetch values(s.id,s.year,
   net.http_get(url:='https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season='||s.year||'&seasontype=2',timeout_milliseconds:=12000),
   net.http_get(url:='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates='||s.year||'&seasontype=3&week=1',timeout_milliseconds:=12000),
   clock_timestamp()) on conflict(season_id) do update set yr=excluded.yr,ranks_id=excluded.ranks_id,board_id=excluded.board_id,requested=excluded.requested;
  return '{"status":"pending"}';
 end if;
 if (select count(*) from net._http_response where id in(job.ranks_id,job.board_id))<2 then return '{"status":"pending"}';end if;
 begin
  select content::jsonb into ranks from net._http_response where id=job.ranks_id and status_code=200 and octet_length(content)<=2097152;
  select content::jsonb into board from net._http_response where id=job.board_id and status_code=200 and octet_length(content)<=2097152;
  if ranks is null or board is null then return '{"status":"failed"}';end if;
  result:=ob_private.playoff_parse(s.year,ranks,board);
 exception when others then return '{"status":"failed"}';end;
 configured:=s.status='active' and exists(select from ob_private.postseason_draft_config where season_id=s.id)
  and not exists(select from ob_private.postseason_pool_locks where season_id=s.id);
 return result||jsonb_build_object('season',s.year,'requested',job.requested,'configured',configured,
 'approved',exists(select from ob_private.postseason_games where season_id=s.id and playoff_round='wild_card' group by season_id having count(*)=6));
end $$;

create function public.owner_approve_playoff_schedule(p_season uuid,p_expected jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare review jsonb; ids uuid[]; g jsonb; saved jsonb; gid uuid; total int:=0;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 review:=public.owner_playoff_schedule(p_season,false);
 if review is distinct from p_expected or review->>'status' is distinct from 'ready' or review->>'configured' is distinct from 'true'
  or review->>'approved' is distinct from 'false' then raise exception 'Refresh playoff schedule';end if;

 perform 1 from ob_private.postseason_draft_config where season_id=p_season for update;
 if exists(select from ob_private.postseason_pool_locks where season_id=p_season) then raise exception 'Pool locked';end if;
 select array_agg(t.id) into ids from jsonb_array_elements(review->'teams') x join public.nfl_teams t on t.abbreviation=x->>'team';
 if not exists(select from ob_private.postseason_eligible_teams where season_id=p_season) then
  perform public.admin_approve_postseason_teams(p_season,ids);
 elsif (select count(*) from ob_private.postseason_eligible_teams where season_id=p_season and team_id=any(ids))<>14
  or (select count(*) from ob_private.postseason_eligible_teams where season_id=p_season)<>14 then raise exception 'Approved teams conflict';end if;
 for g in select value from jsonb_array_elements(review->'games') loop
  select id into gid from public.nfl_games where season_id=p_season and (home_team_id in(select id from public.nfl_teams where abbreviation in (g->>'home',g->>'away')) or
   away_team_id in(select id from public.nfl_teams where abbreviation in (g->>'home',g->>'away')))
   and abs(extract(epoch from (kickoff_at-(g->>'kickoff')::timestamptz)))<86400
   and (external_source,external_game_id) is distinct from ('espn',g->>'external_id') limit 1;
  if found then raise exception 'Overlapping playoff game';end if;
  saved:=public.admin_import_schedule_game(p_season,'espn',g->>'external_id',g->>'home',g->>'away',(g->>'kickoff')::timestamptz);
  if saved->>'status' not in ('inserted','unchanged') then raise exception 'Existing game conflict';end if;
  gid:=(saved->>'game_id')::uuid;
  if not exists(select from ob_private.postseason_games where season_id=p_season and game_id=gid and playoff_round='wild_card') then
   perform public.admin_approve_postseason_game(p_season,gid,'wild_card');total:=total+1;
  end if;
 end loop;
 if (select count(*) from ob_private.bye_clubs(p_season))<>2 then raise exception 'Review conflicting Wild Card games';end if;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details)
 values(auth.uid(),'wild_card_schedule_approved','seasons',p_season,review);
 return jsonb_build_object('approved',total,'teams',14,'games',6);
end $$;
revoke all on function ob_private.playoff_code(text),ob_private.playoff_parse(integer,jsonb,jsonb),public.owner_playoff_schedule(uuid,boolean),public.owner_approve_playoff_schedule(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.owner_playoff_schedule(uuid,boolean),public.owner_approve_playoff_schedule(uuid,jsonb) to authenticated;
