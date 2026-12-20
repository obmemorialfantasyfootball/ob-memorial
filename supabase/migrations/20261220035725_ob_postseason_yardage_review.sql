create function public.admin_postseason_yardage_review(p_season uuid,p_game uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 if not exists(select from ob_private.postseason_games where season_id=p_season and game_id=p_game) then raise exception 'Approved playoff game required';end if;
 return (select coalesce(jsonb_agg(to_jsonb(y) order by y.player_id),'[]'::jsonb)
 from ob_private.postseason_player_yardage y where season_id=p_season and game_id=p_game);
end $$;
revoke all on function public.admin_postseason_yardage_review(uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_postseason_yardage_review(uuid,uuid) to authenticated;
