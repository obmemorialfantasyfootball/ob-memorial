-- One consistent public snapshot. No private game, entry or draft tables.
create function public.postseason_boards(p_year integer default null)
returns jsonb language sql stable security definer set search_path = '' as $$
 with visible as (
  select s.id,s.year from public.seasons s
  join ob_private.postseason_publications p on p.season_id=s.id
  where s.status in ('active','archived')
 ), chosen as (
  select id,year from visible where year=coalesce(p_year,(select max(year) from visible))
 )
 select jsonb_build_object(
  'years',array(select year from visible order by year desc),
  'year',(select year from chosen),
  'rosters',(select public.get_published_postseason_rosters(id) from chosen),
  'games',(select public.get_published_postseason_games(id) from chosen),
  'standings',(select public.get_published_postseason_standings(id) from chosen),
  'championship',(select public.get_published_postseason_championship(id) from chosen)
 )
$$;
revoke all on function public.postseason_boards(integer) from public;
grant execute on function public.postseason_boards(integer) to anon,authenticated;

