CREATE OR REPLACE FUNCTION public.admin_preview_postseason_player_yardage(p_season uuid, p_game uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare p ob_private.postseason_scoring_policies%rowtype;
j jsonb;begin
if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';
end if;
select * into p from ob_private.postseason_scoring_policies where season_id=p_season;
if not found then raise exception 'Approved yardage policy required';
end if;
if not exists(select 1 from ob_private.postseason_games where season_id=p_season and game_id=p_game) then raise exception 'Approved playoff game required';
end if;
select coalesce(jsonb_agg(to_jsonb(q)||jsonb_build_object('total',q.passing_points+q.rushing_points+q.receiving_points) order by q.player_id),'[]'::jsonb) into j from (select y.player_id,y.passing,y.rushing,y.receiving,
case when coalesce(pool.position,player.position)='K' then 0::numeric else ob_private.postseason_yardage_points(y.passing,p.passing_yards_per_point,p.yardage_rounding) end passing_points,
case when coalesce(pool.position,player.position)='K' then 0::numeric else ob_private.postseason_yardage_points(y.rushing,p.rushing_yards_per_point,p.yardage_rounding) end rushing_points,
case when coalesce(pool.position,player.position)='K' then 0::numeric else ob_private.postseason_yardage_points(y.receiving,p.receiving_yards_per_point,p.yardage_rounding) end receiving_points
from ob_private.postseason_player_yardage y join public.nfl_players player on player.id=y.player_id
left join ob_private.postseason_pool pool on pool.season_id=y.season_id and pool.player_id=y.player_id where y.season_id=p_season and y.game_id=p_game) q;
return jsonb_build_object('players',j,'requires_completeness_review',true);
end $function$
;
