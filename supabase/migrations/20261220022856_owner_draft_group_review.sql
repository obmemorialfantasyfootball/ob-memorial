create function public.owner_draft_group(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare members jsonb; locked boolean; active boolean; w ob_private.postseason_preference_windows%rowtype;
 policy ob_private.postseason_draft_policies%rowtype; people jsonb; gate text; available int;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 select status='active' into active from public.seasons where id=p_season;
 if not found then raise exception 'Unknown season';end if;
 select candidates into members from ob_private.postseason_qualification_snapshots where season_id=p_season;
 locked:=found;
 if not locked then members:=public.admin_preview_postseason_qualification(p_season)->'candidates';end if;
 select * into w from ob_private.postseason_preference_windows where season_id=p_season;
 select * into policy from ob_private.postseason_draft_policies where season_id=p_season;
 with roster as (
  select p.id participant_id,c->>'participant_name' participant_name,
   (c->>'provisional_rank')::int as standing,(c->>'total_points')::int as points,
   array_position(policy.participant_order,p.id) draft_slot,p.xmin::text as contact_version,
   case when length(p.email)<=254 and p.email~'^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+[.][^[:space:]@,;<>]+$'
     then left(p.email,1)||'***@'||split_part(p.email,'@',2) end contact,
   case when f.participant_id is not null then 'Submitted'
    when d.status is not null then d.status
    when i.participant_id is not null then 'Link already issued'
    else 'New' end as state
  from jsonb_array_elements(members) c join public.participants p on p.id=(c->>'participant_id')::uuid
  left join ob_private.postseason_invitations i on i.participant_id=p.id and i.season_id=p_season
  left join ob_private.postseason_invitation_delivery d on d.participant_id=p.id and d.season_id=p_season
  left join ob_private.postseason_preferences f on f.participant_id=p.id and f.season_id=p_season
 )
 select coalesce(jsonb_agg(to_jsonb(r) order by draft_slot,standing,participant_name,participant_id),'[]'),count(*) filter(where state='New' and contact is not null)
 into people,available from roster r;
 gate:=case when not locked then 'preview'
  when not active or jsonb_array_length(people)<>10 or (select count(distinct x->>'participant_id') from jsonb_array_elements(people) x)<>10 then 'roster'
  when not exists(select from ob_private.postseason_pool_locks where season_id=p_season) then 'pool'
  when w.season_id is null then 'window'
  when w.closed_at is not null or w.deadline_at<=statement_timestamp() then 'closed'
  when w.deadline_at>statement_timestamp()+interval '14 days' then 'early'
  when available=0 then 'none' else 'ready' end;
 return jsonb_build_object('season',p_season,'locked',locked,'mode',policy.round_order,
 'opens',w.opens_at,'deadline',w.deadline_at,'people',people,'gate',gate,'available',available);
end $$;

create function public.owner_queue_draft_group(p_season uuid,p_expected jsonb,p_selected uuid[]) returns integer
language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; pid uuid; n int:=cardinality(p_selected); expiry timestamptz;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if n is null or n not between 1 and 10 or (select count(distinct x) from unnest(p_selected) x)<>n then raise exception 'Invalid selection';end if;
 perform 1 from public.seasons where id=p_season and status='active' for update;
 perform 1 from ob_private.postseason_pool_locks where season_id=p_season for update;
 select deadline_at into expiry from ob_private.postseason_preference_windows where season_id=p_season for update;
 perform 1 from public.participants where id=any(p_selected) order by id for share;
 snapshot:=public.owner_draft_group(p_season);
 if snapshot is distinct from p_expected or snapshot->>'gate' is distinct from 'ready'
  or (select count(*) from jsonb_array_elements(snapshot->'people') x where (x->>'participant_id')::uuid=any(p_selected) and x->>'state'='New' and x->>'contact' is not null)<>n
 then raise exception 'Refresh invitation review';end if;
 foreach pid in array p_selected loop
  -- Only an unusable placeholder hash is stored. The existing worker creates the actual private link on claim.
  perform public.admin_issue_postseason_invitation(p_season,pid,encode(extensions.gen_random_bytes(32),'hex'),expiry);
  perform public.admin_queue_postseason_invitation(p_season,pid);
 end loop;
 return n;
end $$;
revoke all on function public.owner_draft_group(uuid),public.owner_queue_draft_group(uuid,jsonb,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.owner_draft_group(uuid),public.owner_queue_draft_group(uuid,jsonb,uuid[]) to authenticated;
