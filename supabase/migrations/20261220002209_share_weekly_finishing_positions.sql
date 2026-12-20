CREATE OR REPLACE FUNCTION ob_private.approve_week_positions(p_week uuid, p_reason text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare n integer; begin if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if p_reason is null or length(trim(p_reason)) not between 1 and 1000 then raise exception 'Approval reason required'; end if;
 perform ob_private.lock_scoring_slate(p_week); perform 1 from public.weeks where id=p_week and status='scored' for update; if not found then raise exception 'Scored week required'; end if;
 if not exists(select 1 from public.entry_results where week_id=p_week) or (select count(*) from public.entries where week_id=p_week)<>(select count(*) from public.entry_results where week_id=p_week) then raise exception 'Complete nonempty results required'; end if;
 if exists(select 1 from public.entry_results where week_id=p_week and finishing_position is not null) then raise exception 'Existing positions require review'; end if;
 update public.entry_results r set finishing_position=q.pos from (select id,rank() over(order by total_points desc)::integer pos from public.entry_results where week_id=p_week) q where r.id=q.id; get diagnostics n=row_count; insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details,created_at) values(auth.uid(),'week_positions_approved','weeks',p_week,jsonb_build_object('reason',trim(p_reason),'entry_count',n,'method','descending_total_points_shared_rank'),clock_timestamp()); return n; end $function$
;
revoke all on function ob_private.approve_week_positions(uuid,text) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_publish_week_results(p_week uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare w public.weeks%rowtype; begin if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_reason is null or length(trim(p_reason)) not between 1 and 1000 then raise exception 'Publication approval reason required'; end if;
 perform ob_private.lock_scoring_slate(p_week); select * into w from public.weeks where id=p_week for update; if not found or w.status<>'scored' then raise exception 'Scored week required'; end if;
 if not exists(select 1 from public.entries where week_id=p_week) or (select count(*) from public.entries where week_id=p_week)<>(select count(*) from public.entry_results where week_id=p_week) then raise exception 'Complete nonempty results required'; end if;
 if exists(select 1 from public.entry_results where week_id=p_week and finishing_position is null) then raise exception 'Official finishing positions required'; end if;
 if not exists(select 1 from public.contests c join public.seasons s on s.id=c.season_id where c.id=w.contest_id and s.status='active') then raise exception 'Active season required'; end if;
 if exists(select 1 from (select finishing_position,rank() over(order by total_points desc) expected from public.entry_results where week_id=p_week) q where finishing_position is distinct from expected) then raise exception 'Incorrect finishing positions'; end if;
 if not exists(select 1 from public.audit_log a where a.entity_id=p_week and a.action='week_positions_approved' and a.created_at >= coalesce((select max(b.created_at) from public.audit_log b where b.entity_id=p_week and b.action in ('week_scoring_reopened','week_scores_finalized')),'infinity'::timestamptz)) then raise exception 'Current scoring cycle approval required'; end if;
 update public.weeks set status='published' where id=p_week; insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details) values(auth.uid(),'week_results_published','weeks',p_week,jsonb_build_object('reason',trim(p_reason))); end $function$
;
create or replace function public.admin_week_release_preview(p_week uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare yr integer; num integer; approved boolean; fresh boolean; projection jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501';end if;
 select s.year,w.week_number into yr,num from public.weeks w join public.contests c on c.id=w.contest_id
 join public.seasons s on s.id=c.season_id where w.id=p_week and w.status='scored' and c.kind='regular' and s.status='active';
 if not found then raise exception 'Active scored regular week required';end if;
 projection:=public.admin_week_projection(p_week);
 select bool_and(finishing_position=pos and finishing_position is not null),bool_and(finishing_position is null) into approved,fresh
 from (select finishing_position,rank() over(order by total_points desc) pos from public.entry_results where week_id=p_week) x;
 return jsonb_build_object('week',p_week,'year',yr,'number',num,'projection',projection,
 'stage',case
 when fresh then 'approve' when approved then 'publish' else 'blocked' end,
 'board',ob_private.week_board_rows(yr,num,p_week));
end $$;

create or replace function public.admin_confirm_week_release(p_week uuid,p_stage text,p_review jsonb,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare snap jsonb; actual jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501';end if;
 perform ob_private.lock_scoring_slate(p_week);
 perform 1 from public.weeks where id=p_week for update;
 snap:=public.admin_week_release_preview(p_week);
 if p_review is distinct from snap or p_stage is distinct from snap->>'stage' then raise exception 'Refresh release preview';end if;
 if p_stage='approve' then
  perform ob_private.approve_week_positions(p_week,p_reason);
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
