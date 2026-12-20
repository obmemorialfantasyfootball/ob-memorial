create function public.owner_playoff_rosters(p_season uuid,p_players jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare base jsonb; result jsonb;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 base:=public.owner_pool_options(p_season);
 if base->>'status'<>'ready' then return base;end if;
 if jsonb_typeof(p_players) is distinct from 'array' or jsonb_array_length(p_players)>980 then raise exception 'Invalid roster';end if;
 if exists(select from jsonb_to_recordset(p_players) r(external_id text,name text,position text,team text)
  where coalesce(r.external_id,'')!~'^[0-9]{1,20}$' or length(trim(coalesce(r.name,''))) not between 1 and 200
  or r.name~'[[:cntrl:]]' or coalesce(r.position,'') not in ('QB','RB','WR','TE','K')
  or not exists(select from jsonb_array_elements(base->'rows') b where b->>'team'=r.team and b->>'position'='DST'))
 then raise exception 'Invalid playoff player';end if;
 with roster as (
  select r.*,count(*) over(partition by r.external_id) copies
  from jsonb_to_recordset(p_players) r(external_id text,name text,position text,team text)
 ), targets as (
  select t.id team_id,t.abbreviation team,g.id game_id,g.kickoff_at,
   (select abbreviation from public.nfl_teams where id=case when t.id=g.home_team_id then g.away_team_id else g.home_team_id end) opponent
  from ob_private.postseason_eligible_teams e join public.nfl_teams t on t.id=e.team_id
  left join lateral (select f.* from public.nfl_games f where f.season_id=e.season_id and t.id in(f.home_team_id,f.away_team_id)
    and f.status='scheduled' and f.kickoff_at>statement_timestamp() order by f.kickoff_at,f.id limit 1) g on true
  where e.season_id=p_season
 ), matches as (
  select r.*,t.team_id,t.game_id,t.kickoff_at,t.opponent,n.id player_id,b.row_data existing,
   case when copies>1 then 'duplicate'
    when n.id is not null and (n.name,n.position) is distinct from (r.name,r.position) then 'identity'
    when p.id is not null then case when p.team_id=t.team_id then 'existing' else 'conflict' end
    when b.row_data is not null then case when b.row_data->>'team'<>r.team then 'conflict' else b.row_data->>'state' end
    when t.game_id is null then 'missing'
    when exists(select from public.nfl_game_rosters x join public.nfl_games f on f.id=x.game_id
      where f.season_id=p_season and x.player_id=n.id) then 'conflict'
    else 'available' end state
  from roster r join targets t using(team)
  left join public.nfl_players n on n.external_source='espn' and n.external_player_id=r.external_id
  left join ob_private.postseason_pool p on p.season_id=p_season and p.player_id=n.id
  left join jsonb_array_elements(base->'rows') b(row_data) on b.row_data->>'player_id'=n.id::text
 ), options as (
  select jsonb_build_object('team_id',team_id,'team',team,'name',name,'position',position,'external_id',external_id,
   'player_id',player_id,'state',state,'assign',existing is null and state='available',
   'game_id',coalesce(existing->>'game_id',game_id::text),
   'game_date',coalesce(existing->>'game_date',((kickoff_at at time zone 'America/New_York')::date)::text),
   'opponent',case when existing is null then opponent end,'kickoff',case when existing is null then kickoff_at end) item from matches
  union all select x from jsonb_array_elements(base->'rows') x where x->>'position'='DST'
 )
 select jsonb_agg(item order by item->>'team',item->>'position',item->>'name',item->>'external_id') into result from options;
 return jsonb_build_object('status','ready','year',(select year from public.seasons where id=p_season),'rows',result);
end $$;

create function public.owner_confirm_playoff_rosters(p_season uuid,p_year integer,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare expected jsonb; preview jsonb; item jsonb; person jsonb; assignment jsonb; batch jsonb; n integer; assigned int:=0;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 perform 1 from public.seasons where id=p_season and year=p_year and status='active' for update;
 if not found then raise exception 'Review season';end if;
 perform 1 from ob_private.postseason_draft_config where season_id=p_season for update;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Invalid selection';end if;
 n:=jsonb_array_length(p_rows);
 if n not between 1 and 1000 or n<>(select count(distinct coalesce(x->>'external_id','DST-'||(x->>'team'))) from jsonb_array_elements(p_rows) x) then raise exception 'Invalid selection';end if;
 perform 1 from public.nfl_games g where g.season_id=p_season and g.id in
  (select (x->>'game_id')::uuid from jsonb_array_elements(p_rows) x where x->>'assign'='true') order by g.id for update;
 preview:=public.owner_playoff_rosters(p_season,coalesce((select jsonb_agg(x) from jsonb_array_elements(p_rows) x where x->>'position'<>'DST'),'[]'));
 if preview->>'status'<>'ready' or exists(select from jsonb_array_elements(p_rows) x where x->>'state' is distinct from 'available'
  or not exists(select from jsonb_array_elements(preview->'rows') y where x=y)) then raise exception 'Refresh playoff rosters';end if;
 for item in select x from jsonb_array_elements(p_rows) x where x->>'assign'='true' order by x->>'external_id' loop
  if (item->>'kickoff')::timestamptz<=clock_timestamp() then raise exception 'Kickoff passed';end if;
  person:=public.admin_import_nfl_player('espn',item->>'external_id',item->>'name',item->>'position');
  if person->>'status'='conflict' then raise exception 'Identity changed';end if;
  assignment:=public.admin_import_game_roster((item->>'game_id')::uuid,(person->>'player_id')::uuid,(item->>'team_id')::uuid);
  if assignment->>'status'<>'inserted' then raise exception 'Assignment changed';end if;
  assigned:=assigned+1;
 end loop;
 expected:=public.owner_pool_options(p_season);
 select jsonb_agg(y) into batch from jsonb_array_elements(p_rows) x
 left join public.nfl_players np on np.external_source='espn' and np.external_player_id=x->>'external_id'
 join jsonb_array_elements(expected->'rows') y on y->>'team'=x->>'team' and y->>'position'=x->>'position' and
  (x->>'position'='DST' or (y->>'player_id'=np.id::text and y->>'game_id'=x->>'game_id' and y->>'name'=x->>'name'));
 if jsonb_array_length(batch) is distinct from n then raise exception 'Recheck assignments';end if;
 return public.owner_add_pool_batch(p_season,batch)||jsonb_build_object('assigned',assigned);
end $$;
revoke all on function public.owner_playoff_rosters(uuid,jsonb),public.owner_confirm_playoff_rosters(uuid,integer,jsonb) from public,anon,service_role;
grant execute on function public.owner_playoff_rosters(uuid,jsonb),public.owner_confirm_playoff_rosters(uuid,integer,jsonb) to authenticated;
