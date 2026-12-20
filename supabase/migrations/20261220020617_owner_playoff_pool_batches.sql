create function public.owner_pool_options(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare options jsonb; gate text;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 select case
  when exists(select from ob_private.postseason_pool_locks where season_id=p_season) then 'locked'
  when not exists(select from public.seasons where id=p_season and status='active') then 'inactive'
  when not exists(select from ob_private.postseason_draft_config where season_id=p_season) then 'setup'
  when (select count(*) from ob_private.postseason_eligible_teams where season_id=p_season)<>14 then 'teams'
  else 'ready' end into gate;
 if gate<>'ready' then return jsonb_build_object('status',gate,'rows','[]'::jsonb);end if;
 -- Rank before restricting to playoff teams so a later trade supersedes an earlier appearance.
 with evidence as (
  select r.player_id,r.team_id,g.id game_id,g.kickoff_at,
   rank() over(partition by r.player_id order by g.kickoff_at desc) recency
  from public.nfl_game_rosters r join public.nfl_games g on g.id=r.game_id
  where g.season_id=p_season and r.team_id in (g.home_team_id,g.away_team_id)
 ), latest as (
  select distinct on (player_id) player_id,team_id,game_id,kickoff_at,
    count(*) over(partition by player_id)>1 ambiguous
  from evidence where recency=1 order by player_id,game_id
 ), eligible as (
  select team_id from ob_private.postseason_eligible_teams where season_id=p_season
 ), choices as (
  select l.player_id,l.team_id,l.game_id,(l.kickoff_at at time zone 'America/New_York')::date game_date,
   n.name,n.position::text position,l.ambiguous from latest l join eligible using(team_id)
  join public.nfl_players n on n.id=l.player_id where n.position in ('QB','RB','WR','TE','K')
  union all select null,team_id,null,null,'Defense','DST',false from eligible
 ), rows as (
  select c.player_id,c.team_id,c.game_id,c.game_date,c.name,c.position,t.abbreviation team,
   case when p.id is not null and p.team_id<>c.team_id then 'conflict'
        when p.id is not null then 'existing' when c.ambiguous then 'ambiguous' else 'available' end state
  from choices c join public.nfl_teams t on t.id=c.team_id
  left join ob_private.postseason_pool p on p.season_id=p_season and
   (p.player_id=c.player_id or (c.position='DST' and p.position='DST' and p.team_id=c.team_id))
 )
 select jsonb_agg(to_jsonb(r) order by team,position,name,player_id) into options from rows r;
 return jsonb_build_object('status',gate,'rows',options);
end $$;

create function public.owner_add_pool_batch(p_season uuid,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare options jsonb; item jsonb; candidate uuid; n integer; players integer:=0;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Invalid selection';end if;
 n:=jsonb_array_length(p_rows);
 if n not between 1 and 1000 or n<>(select count(distinct x) from jsonb_array_elements(p_rows) x) then raise exception 'Invalid selection';end if;
 perform 1 from public.seasons where id=p_season and status='active' for update;
 if not found then raise exception 'Active season required';end if;
 perform 1 from ob_private.postseason_draft_config where season_id=p_season for update;
 options:=public.owner_pool_options(p_season);
 if options->>'status'<>'ready' or exists(
  select from jsonb_array_elements(p_rows) x where not exists(
   select from jsonb_array_elements(options->'rows') y where x=y and y->>'state'='available'
  )
 ) then raise exception 'Reload playoff rosters';end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  candidate:=public.admin_add_postseason_candidate(p_season,(item->>'player_id')::uuid,(item->>'team_id')::uuid);
  if item->>'player_id' is not null then
   perform public.admin_verify_postseason_candidate(p_season,candidate,(item->>'game_id')::uuid);
   players:=players+1;
  end if;
 end loop;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details)
 values(auth.uid(),'pool_batch_added','seasons',p_season,jsonb_build_object('added',n,'players',players,'defenses',n-players,
 'items',(select jsonb_agg(jsonb_build_array(x->>'team_id',x->>'player_id',x->>'game_id')) from jsonb_array_elements(p_rows) x)));
 return jsonb_build_object('added',n,'players',players,'defenses',n-players);
end $$;
revoke all on function public.owner_pool_options(uuid),public.owner_add_pool_batch(uuid,jsonb) from public,anon,service_role;
grant execute on function public.owner_pool_options(uuid),public.owner_add_pool_batch(uuid,jsonb) to authenticated;
