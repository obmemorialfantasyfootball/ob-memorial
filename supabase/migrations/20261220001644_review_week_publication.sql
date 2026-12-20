create function ob_private.week_board_rows(p_year integer,p_number integer,p_include uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with visible as (
  select w.week_number,a.alias,r.pick_points,r.bonus_points,r.total_points
  from public.entry_results r join public.entries e on e.id=r.entry_id and e.week_id=r.week_id
  join public.weeks w on w.id=r.week_id join public.contests c on c.id=w.contest_id
  join public.seasons s on s.id=c.season_id
  join ob_private.regular_aliases a on a.season_id=s.id and a.participant_id=e.participant_id
  where c.kind='regular' and (w.status='published' or w.id=p_include) and s.status='active' and s.year=p_year
 ), totals as (
  select week_number,alias,count(*) weeks,sum(pick_points) picks,sum(bonus_points) bonus,sum(total_points) points
  from visible group by grouping sets ((week_number,alias),(alias))
 ), ranked as (
  select *,rank() over(partition by week_number order by points desc) place from totals
  where week_number is null or week_number=p_number
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by week_number nulls first,place,alias),'[]') from ranked r
$$;
revoke all on function ob_private.week_board_rows(integer,integer,uuid) from public,anon,authenticated,service_role;

create function public.admin_week_release_preview(p_week uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare yr integer; num integer; approved boolean; fresh boolean; projection jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501';end if;
 select s.year,w.week_number into yr,num from public.weeks w join public.contests c on c.id=w.contest_id
 join public.seasons s on s.id=c.season_id where w.id=p_week and w.status='scored' and c.kind='regular' and s.status='active';
 if not found then raise exception 'Active scored regular week required';end if;
 projection:=public.admin_week_projection(p_week);
 select bool_and(finishing_position=pos and finishing_position is not null),bool_and(finishing_position is null) into approved,fresh
 from (select finishing_position,row_number() over(order by total_points desc) pos from public.entry_results where week_id=p_week) x;
 return jsonb_build_object('week',p_week,'year',yr,'number',num,'projection',projection,
 'stage',case when exists(select 1 from public.entry_results where week_id=p_week group by total_points having count(*)>1) then 'tied'
 when fresh then 'approve' when approved then 'publish' else 'blocked' end,
 'board',ob_private.week_board_rows(yr,num,p_week));
end $$;

create function public.admin_confirm_week_release(p_week uuid,p_stage text,p_review jsonb,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare snap jsonb; actual jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501';end if;
 perform ob_private.lock_scoring_slate(p_week);
 perform 1 from public.weeks where id=p_week for update;
 snap:=public.admin_week_release_preview(p_week);
 if p_review is distinct from snap or p_stage is distinct from snap->>'stage' then raise exception 'Refresh release preview';end if;
 if p_stage='approve' then
  perform public.admin_approve_untied_week_positions(p_week,p_reason);
 elsif p_stage='publish' then
  perform public.admin_publish_week_results(p_week,p_reason);
  select coalesce(jsonb_agg(x order by (x->>'week_number')::int nulls first,(x->>'place')::int,x->>'alias'),'[]') into actual
  from jsonb_array_elements(public.regular_boards((snap->>'year')::int)->'rows') x
  where x->>'week_number' is null or x->>'week_number'=snap->>'number';
  if actual is distinct from snap->'board' then raise exception 'Public standings changed';end if;
 else raise exception 'Positions require review';end if;
end $$;
revoke all on function public.admin_week_release_preview(uuid),public.admin_confirm_week_release(uuid,text,jsonb,text) from public,anon,service_role;
grant execute on function public.admin_week_release_preview(uuid),public.admin_confirm_week_release(uuid,text,jsonb,text) to authenticated;
