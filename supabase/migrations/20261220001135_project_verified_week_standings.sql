create function public.admin_week_projection(p_week uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 s uuid; state text; readiness jsonb; scores jsonb; weekly jsonb; season jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 select c.season_id,w.status::text into s,state from public.weeks w join public.contests c on c.id=w.contest_id
 where w.id=p_week and c.kind='regular' and w.status in ('closed','scored');
 if not found then raise exception 'Unpublished regular scoring week required'; end if;
 if state='closed' then
  readiness:=public.admin_scoring_readiness(p_week);
  if readiness->>'all_games_verified' is distinct from 'true' then
   return jsonb_build_object('status',state,'readiness',readiness);
  end if;
  scores:=public.admin_preview_entry_scores(p_week);
 else
  select coalesce(jsonb_agg(jsonb_build_object('entry_id',entry_id,'pick_points',pick_points,
   'bonus_points',bonus_points,'total_points',total_points)),'[]') into scores
   from public.entry_results where week_id=p_week;
 end if;
 with rows as (
  select e.id entry_id,e.participant_id,e.participant_name,x.pick_points,x.bonus_points,x.total_points
  from jsonb_to_recordset(scores) x(entry_id uuid,pick_points numeric,bonus_points numeric,total_points numeric)
  join public.entries e on e.id=x.entry_id and e.week_id=p_week
 ), ranked as (
  select *,rank() over(order by total_points desc) as provisional_rank,
   count(*) over(partition by total_points)>1 as tied from rows
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by provisional_rank,entry_id),'[]') into weekly from ranked r;
 if jsonb_array_length(weekly)<>(select count(*) from public.entries where week_id=p_week)
 or exists(select 1 from jsonb_array_elements(weekly) x where x->>'participant_id' is null)
 then raise exception 'Incomplete entry list';end if;
 with prior as (
  select * from jsonb_to_recordset(public.admin_preview_season_standings(s))
   x(participant_id uuid,participant_name text,weeks_played int,total_points numeric,provisional_rank int)
 ), pending as (
  select participant_id,max(participant_name) participant_name,sum(total_points) total_points
  from jsonb_to_recordset(weekly) x(participant_id uuid,participant_name text,total_points numeric) group by participant_id
 ), combined as (
  select coalesce(a.participant_id,b.participant_id) participant_id,coalesce(b.participant_name,a.participant_name) participant_name,
   coalesce(a.weeks_played,0)+(b.participant_id is not null)::int weeks_played,
   a.provisional_rank prior_rank,coalesce(a.total_points,0) published_points,b.total_points week_points,
   coalesce(a.total_points,0)+coalesce(b.total_points,0) total_points
  from prior a full join pending b using(participant_id)
 ), ranked as (
  select *,rank() over(order by total_points desc) provisional_rank,count(*) over(partition by total_points)>1 tied from combined
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by provisional_rank,participant_id),'[]') into season from ranked r;
 return jsonb_build_object('status',state,'readiness',readiness,'weekly',weekly,'season',season);
end $$;

create function public.admin_finalize_reviewed_week(p_week uuid,p_review jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; snap jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 perform ob_private.lock_scoring_slate(p_week);
 perform 1 from public.weeks where id=p_week and status='closed' for update;
 if not found then raise exception 'Closed week required';end if;
 snap:=public.admin_week_projection(p_week);
 if snap is distinct from p_review or coalesce(jsonb_array_length(snap->'weekly'),0)=0 then
  raise exception 'Refresh weekly review';end if;
 result:=public.admin_finalize_week_scores(p_week);
 if public.admin_week_projection(p_week)->'weekly' is distinct from snap->'weekly' then raise exception 'Scoring changed';end if;
 return result;
end $$;
revoke all on function public.admin_week_projection(uuid),public.admin_finalize_reviewed_week(uuid,jsonb) from public,anon,service_role;
grant execute on function public.admin_week_projection(uuid),public.admin_finalize_reviewed_week(uuid,jsonb) to authenticated;
