create function ob_private.sheet_candidates(p_week uuid)
returns table(game uuid, player uuid, team uuid, category text, name text, club text, matchup text)
language sql stable security invoker set search_path='' as $$
 with games as (
  select g.id,g.home_team_id,g.away_team_id,a.abbreviation||' at '||h.abbreviation matchup
  from public.weeks w join public.contests c on c.id=w.contest_id
  join public.nfl_games g on g.season_id=c.season_id
  join public.nfl_teams a on a.id=g.away_team_id join public.nfl_teams h on h.id=g.home_team_id
  where w.id=p_week and extract(isodow from w.slate_date)=7
    and (g.kickoff_at at time zone 'America/New_York')::date=w.slate_date
    and (g.kickoff_at at time zone 'America/New_York')::time>=time '13:00'
    and lower(g.status) not in ('canceled','cancelled','postponed')
 )
 select g.id,p.id,t.id,p.position,p.name,t.abbreviation,g.matchup
 from games g join public.nfl_game_rosters r on r.game_id=g.id
 join public.nfl_players p on p.id=r.player_id join public.nfl_teams t on t.id=r.team_id
 where t.id in(g.home_team_id,g.away_team_id) and p.position in('QB','RB','WR','TE','K')
 union all
 select g.id,null::uuid,t.id,t.conference,t.name||' D/ST',t.abbreviation,g.matchup
 from games g join public.nfl_teams t on t.id in(g.home_team_id,g.away_team_id)
 where t.conference in ('NFC','AFC')
$$;
revoke all on function ob_private.sheet_candidates(uuid) from public,anon,authenticated,service_role;

create function public.admin_sheet_builder(p_week uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform ob_private.require_draft_week(p_week);
 return jsonb_build_object(
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'number',g.group_number,'label',g.label,
 'category',case when g.group_number=13 then 'NFC' when g.group_number=14 then 'AFC'
 when g.label in ('QB','RB','WR','TE','K') then g.label end,
 'saved',coalesce((select jsonb_agg(jsonb_build_object('player',o.player_id,'team',o.team_id,'name',coalesce(p.name,t.name||' D/ST')) order by o.id)
 from public.selection_options o left join public.nfl_players p on p.id=o.player_id left join public.nfl_teams t on t.id=o.team_id
 where o.group_id=g.id),'[]')) order by g.group_number) from public.selection_groups g where g.week_id=p_week),'[]'),
 'candidates',coalesce((select jsonb_agg(to_jsonb(v) order by v.name,v.club,v.game) from ob_private.sheet_candidates(p_week) v),'[]'));
end $$;

create function public.admin_add_sheet_batch(p_week uuid,p_items jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare item record; n integer:=0;
begin
 perform ob_private.require_draft_week(p_week);
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 150 then raise exception 'Choose 1 to 150 options'; end if;
 for item in select * from jsonb_to_recordset(p_items) as i(grp uuid,game uuid,player uuid,team uuid) loop
  if not exists(select 1 from public.selection_groups g join ob_private.sheet_candidates(p_week) v
   on v.category=case when g.group_number=13 then 'NFC' when g.group_number=14 then 'AFC'
    when g.group_number between 1 and 12 and g.label in ('QB','RB','WR','TE','K') then g.label end
   where g.week_id=p_week and g.id=item.grp and v.game=item.game and v.team=item.team and v.player is not distinct from item.player)
   then raise exception 'Check group, game and roster';end if;
  if exists(select 1 from public.selection_options o where o.week_id=p_week and
   (o.player_id=item.player or (item.player is null and o.team_id=item.team))) then raise exception 'Already on sheet';end if;
  perform public.admin_add_option(item.grp,item.player,case when item.player is null then item.team end,item.game);
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.admin_sheet_builder(uuid),public.admin_add_sheet_batch(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.admin_sheet_builder(uuid),public.admin_add_sheet_batch(uuid,jsonb) to authenticated;

