create function public.admin_nfl_refresh_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'America/New_York')::date;
 sunday date:=today+(7-extract(isodow from today)::int)%7;
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 return (with expected as (
 select 'schedule:'||sunday as k,'NFL schedule' as label, null::timestamptz kickoff,null::text away,null::text home
 where exists(select 1 from public.seasons s where s.status in ('active','draft') and sunday between make_date(s.year,8,1) and make_date(s.year+1,2,28))
 union all
 select 'roster:'||g.id,a.abbreviation||' at '||h.abbreviation,g.kickoff_at,a.abbreviation,h.abbreviation
 from public.nfl_games g join public.seasons s on s.id=g.season_id
 join public.nfl_teams a on a.id=g.away_team_id join public.nfl_teams h on h.id=g.home_team_id
 where s.status in ('draft','active') and g.status='scheduled' and g.kickoff_at>now()
 and (g.kickoff_at at time zone 'America/New_York')::date=sunday and (g.kickoff_at at time zone 'America/New_York')::time>=time '13:00'
 ), states as (
 select e.label,e.kickoff,c.refreshed,
 case when c.key is null or (e.kickoff is not null and ((c.target->>'kickoff')::timestamptz,e.away,e.home) is distinct from (e.kickoff,c.target->>'away',c.target->>'home')) then 'waiting'
 when c.error is not null then 'failed'
 when c.refreshed>=c.attempted and c.refreshed>now()-interval '7 hours' then 'ready'
 when c.attempted>now()-interval '3 minutes' then 'refreshing'
 else 'overdue' end state
 from expected e left join ob_private.nfl_preview_cache c on c.key=e.k
 ), differences as (
 select a.abbreviation||' at '||h.abbreviation as label,
 case when x.v is null then 'Missing from ESPN schedule'
 when (x.v->>'away',x.v->>'home') is distinct from (a.abbreviation,h.abbreviation) then 'Teams changed'
 when (x.v->>'kickoff_at')::timestamptz<>g.kickoff_at then 'Kickoff changed' end as reason
 from ob_private.nfl_preview_cache c join public.nfl_games g on g.external_source='espn'
 join public.seasons s on s.id=g.season_id join public.nfl_teams a on a.id=g.away_team_id join public.nfl_teams h on h.id=g.home_team_id
 left join lateral jsonb_array_elements(c.payload->'games') x(v) on x.v->>'external_game_id'=g.external_game_id
 where c.key='schedule:'||sunday and c.refreshed>=c.attempted and c.refreshed>now()-interval '7 hours'
 and g.status='scheduled' and g.kickoff_at>now() and s.status in ('draft','active') and (g.kickoff_at at time zone 'America/New_York')::date=sunday
 )
 select jsonb_build_object('date',sunday,'items',coalesce((select jsonb_agg(jsonb_build_object('name',label,'state',state,'refreshed',refreshed) order by kickoff nulls first,label) from states),'[]'),
 'changes',coalesce((select jsonb_agg(to_jsonb(d)) from differences d where reason is not null),'[]')));
end $$;
revoke all on function public.admin_nfl_refresh_status() from public,anon,authenticated,service_role;
grant execute on function public.admin_nfl_refresh_status() to authenticated;
