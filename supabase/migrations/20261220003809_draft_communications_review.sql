CREATE OR REPLACE FUNCTION public.admin_issue_postseason_invitation(p_season uuid, p_participant uuid, p_hash text, p_expires timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if; if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_expires is null or not isfinite(p_expires) or p_expires<=clock_timestamp() or p_expires>clock_timestamp()+interval '14 days' then raise exception 'Invalid invitation credential'; end if; perform 1 from ob_private.postseason_pool_locks where season_id=p_season for update; if not found then raise exception 'Locked pool required'; end if; if not exists(select 1 from ob_private.postseason_qualification_snapshots s cross join lateral jsonb_array_elements(s.candidates) c where s.season_id=p_season and c->>'participant_id'=p_participant::text) then raise exception 'Qualified participant required'; end if;
 if exists(select 1 from ob_private.postseason_preferences where season_id=p_season and participant_id=p_participant)
 then raise exception 'Rankings already submitted';end if;
 if exists(select 1 from ob_private.postseason_invitation_delivery where season_id=p_season and participant_id=p_participant)
 then raise exception 'Review existing delivery before replacing invitation';end if;
 insert into ob_private.postseason_invitations(season_id,participant_id,token_hash,expires_at) values(p_season,p_participant,decode(p_hash,'hex'),p_expires) on conflict(season_id,participant_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at,issued_at=clock_timestamp(); end $function$
;
create function public.admin_draft_communications(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w ob_private.postseason_preference_windows%rowtype; people jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 select * into w from ob_private.postseason_preference_windows where season_id=p_season;
 select coalesce(jsonb_agg(r || jsonb_build_object('submitted_at',p.submitted_at) order by ord),'[]')
 into people from jsonb_array_elements(public.admin_preview_postseason_invitation_delivery(p_season)) with ordinality t(r,ord)
 left join ob_private.postseason_preferences p on p.season_id=p_season and p.participant_id=(r->>'participant_id')::uuid;
 return jsonb_build_object('people',people,'opens_at',w.opens_at,'deadline_at',w.deadline_at,'as_of',now(),
 'window',case when w.season_id is null then 'Unscheduled' when w.closed_at is not null or w.deadline_at<=now() then 'Closed'
 when w.opens_at>now() then 'Scheduled' when ob_private.postseason_preferences_open(p_season) then 'Open' else 'Unavailable' end);
end $$;
revoke all on function public.admin_draft_communications(uuid) from public,anon,service_role;
grant execute on function public.admin_draft_communications(uuid) to authenticated;
