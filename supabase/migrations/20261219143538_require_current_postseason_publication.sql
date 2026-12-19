CREATE OR REPLACE FUNCTION public.admin_publish_postseason_championship(p_season uuid, p_expected jsonb, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare j jsonb; schedule jsonb; safe jsonb; current_games jsonb; current_standings jsonb;begin if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if; perform 1 from public.seasons where id=p_season and status='active' for update; if not found then raise exception 'Active season required'; end if; schedule:=public.admin_preview_postseason_schedule(p_season); if schedule->>'round_counts_complete'<>'true' or (select sum((x->>'final')::int) from jsonb_array_elements(schedule->'rounds') x)<>13 then raise exception 'Complete final schedule required'; end if; j:=public.admin_preview_postseason_standings(p_season); if (j->>'approved_games')::int<>13 or jsonb_array_length(j->'standings')<>10 then raise exception 'Complete approved results required'; end if; if j is distinct from p_expected then raise exception 'Standings changed'; end if; if (select count(*) from jsonb_array_elements(j->'standings') x where x->>'provisional_rank'='1')<>1 then raise exception 'Championship tie requires resolution'; end if;
 -- Rebuild the exact public projection under the season lock. Do not publish implicitly.
 select coalesce(jsonb_agg(jsonb_build_object('round',pg.playoff_round,'kickoff',g.kickoff_at,'home_team',h.abbreviation,'away_team',a.abbreviation,'home_score',g.home_score,'away_score',g.away_score,'participants',(select jsonb_agg(jsonb_build_object('participant_name',p.name,'points',q.total) order by p.name,p.id) from (select r.participant_id,sum(coalesce(case when c.player_id is null then (select (x->>'event_points')::numeric from jsonb_array_elements(gr.points->'defenses') x where x->>'team_id'=c.team_id::text) else (select (x->>'total')::numeric from jsonb_array_elements(gr.points->'players') x where x->>'player_id'=c.player_id::text) end,0)) total from ob_private.postseason_rosters r join ob_private.postseason_pool c on c.season_id=r.season_id and c.id=r.candidate_id where r.season_id=p_season group by r.participant_id) q join public.participants p on p.id=q.participant_id)) order by g.kickoff_at,g.id),'[]'::jsonb) into current_games from ob_private.postseason_game_results gr join ob_private.postseason_games pg on pg.season_id=gr.season_id and pg.game_id=gr.game_id join public.nfl_games g on g.id=gr.game_id join public.nfl_teams h on h.id=g.home_team_id join public.nfl_teams a on a.id=g.away_team_id where gr.season_id=p_season;
 select jsonb_agg(jsonb_build_object('participant_name',x->>'participant_name','total',x->'total','rank',x->'provisional_rank') order by (x->>'provisional_rank')::integer,x->>'participant_name')
 into current_standings from jsonb_array_elements(j->'standings') x;
 if not exists (
   select 1 from ob_private.postseason_standings_publications p where p.season_id=p_season
    and p.approved_games=13 and jsonb_array_length(p.games)=13
    and p.games=current_games and p.standings=current_standings
 ) then
   raise exception 'Publish current standings and all 13 games before the championship';
 end if;
 select jsonb_agg(x-'participant_id' order by ord) into safe from jsonb_array_elements(j->'standings') with ordinality as z(x,ord); insert into ob_private.postseason_championships(season_id,standings,approved_by,reason) values(p_season,safe,auth.uid(),trim(p_reason)); end $function$
;