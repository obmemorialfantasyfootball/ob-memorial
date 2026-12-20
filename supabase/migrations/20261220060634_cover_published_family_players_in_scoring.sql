-- Keep official rosters unchanged. Only scoring completeness uses both sets of picks.
create function ob_private.scoring_candidates(s uuid)
returns table(season_id uuid,candidate_id uuid) language sql stable set search_path='' as $$
 select r.season_id,r.candidate_id from ob_private.postseason_rosters r where r.season_id=s
 union
 select f.season,(p->>'id')::uuid from ob_private.family_contest f
 cross join lateral jsonb_array_elements(f.picks) p
 where f.season=s and f.state='published' and f.released
$$;
revoke all on function ob_private.scoring_candidates(uuid) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_approve_postseason_game_points(p_season uuid, p_game uuid, p_expected jsonb, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare j jsonb;begin if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if; perform 1 from public.seasons where id=p_season and status='active' for update; if not found then raise exception 'Active season required'; end if; perform 1 from public.nfl_games where id=p_game for update; if not exists(select 1 from ob_private.postseason_publications where season_id=p_season) then raise exception 'Published rosters required'; end if; j:=public.admin_preview_postseason_game_points(p_season,p_game); if j is distinct from p_expected then raise exception 'Preview changed'; end if; if exists(select 1 from ob_private.scoring_candidates(p_season) r join ob_private.postseason_pool p on p.season_id=r.season_id and p.id=r.candidate_id join public.nfl_games g on g.id=p_game where r.season_id=p_season and p.player_id is not null and p.team_id in(g.home_team_id,g.away_team_id) and not exists(select 1 from jsonb_array_elements(j->'players') x where x->>'player_id'=p.player_id::text and x->>'total' is not null)) then raise exception 'Drafted player statistics missing'; end if; insert into ob_private.postseason_game_results(season_id,game_id,points,approved_by,reason) values(p_season,p_game,j,auth.uid(),trim(p_reason)); end $function$
;
CREATE OR REPLACE FUNCTION public.admin_get_postseason_scoring_requirements(p_season uuid, p_game uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare j jsonb; begin if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501'; end if; select jsonb_build_object('game_id',g.id,'external_source',g.external_source,'external_game_id',g.external_game_id,'round',pg.playoff_round,'kickoff',g.kickoff_at,'status',g.status,'home_team',h.abbreviation,'away_team',a.abbreviation,'home_score',g.home_score,'away_score',g.away_score,'scoring_approved',exists(select 1 from ob_private.postseason_game_results z where z.season_id=p_season and z.game_id=p_game),'rosters_published',exists(select 1 from ob_private.postseason_publications z where z.season_id=p_season),'roster',coalesce((select jsonb_agg(jsonb_build_object('player_id',p.id,'external_source',p.external_source,'external_player_id',p.external_player_id,'name',p.name,'position',p.position,'team',t.abbreviation) order by p.id) from public.nfl_game_rosters r join public.nfl_players p on p.id=r.player_id join public.nfl_teams t on t.id=r.team_id where r.game_id=g.id),'[]'::jsonb),'required_players',coalesce((select jsonb_agg(distinct c.player_id) from ob_private.scoring_candidates(p_season) r join ob_private.postseason_pool c on c.season_id=r.season_id and c.id=r.candidate_id where r.season_id=p_season and c.player_id is not null and c.team_id in (g.home_team_id,g.away_team_id)),'[]'::jsonb),'existing_yardage_count',(select count(*) from ob_private.postseason_player_yardage y where y.season_id=p_season and y.game_id=p_game),'existing_event_count',(select count(*) from public.scoring_plays e where e.game_id=p_game)) into j from ob_private.postseason_games pg join public.nfl_games g on g.id=pg.game_id join public.nfl_teams h on h.id=g.home_team_id join public.nfl_teams a on a.id=g.away_team_id where pg.season_id=p_season and pg.game_id=p_game and g.season_id=p_season; if j is null then raise exception 'Approved playoff game required'; end if; return j; end $function$
;

