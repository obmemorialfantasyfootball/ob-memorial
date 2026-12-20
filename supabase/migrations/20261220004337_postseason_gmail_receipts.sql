create table ob_private.draft_receipt_mail(
 confirmation_id uuid primary key references ob_private.postseason_preferences(confirmation_id),
 job_id uuid not null unique default gen_random_uuid(),
 status text not null default 'sending' check(status in ('sending','accepted','uncertain','failed')),
 claimed_at timestamptz not null default clock_timestamp(),finished_at timestamptz
);
alter table ob_private.draft_receipt_mail enable row level security;
revoke all on ob_private.draft_receipt_mail from public,anon,authenticated,service_role;
create function public.ob_claim_draft_receipt(p_season uuid,p_since timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r record; job uuid;
begin
 select f.confirmation_id,p.email,s.year into r from ob_private.postseason_preferences f
 join public.participants p on p.id=f.participant_id join public.seasons s on s.id=f.season_id
 where f.season_id=p_season and s.status='active' and f.submitted_at>=p_since and f.roster_priorities is not null
 and not exists(select 1 from ob_private.draft_receipt_mail m where m.confirmation_id=f.confirmation_id)
 order by f.submitted_at,f.confirmation_id limit 1 for update of f skip locked;
 if not found then return null;end if;
 insert into ob_private.draft_receipt_mail(confirmation_id) values(r.confirmation_id)
 on conflict do nothing returning job_id into job;
 if job is null then return null;end if;
 return jsonb_build_object('id',job,'email',r.email,'year',r.year,'receipt',r.confirmation_id);
end $$;
create function public.ob_finish_draft_receipt(p_id uuid,p_status text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_status is null or p_status not in ('accepted','uncertain','failed') then raise exception 'Invalid outcome';end if;
 update ob_private.draft_receipt_mail set status=p_status,finished_at=clock_timestamp()
 where job_id=p_id and status='sending';
 return found;
end $$;
CREATE OR REPLACE FUNCTION public.ob_claim_draft_invite(p_hash text,p_season uuid,p_since timestamptz)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare d ob_private.postseason_invitation_delivery%rowtype; recipient record; expiry timestamptz; begin if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid credential hash'; end if; select q.* into d from ob_private.postseason_invitation_delivery q join ob_private.postseason_preference_windows w on w.season_id=q.season_id join public.seasons s on s.id=q.season_id where q.status='pending' and q.season_id=p_season and q.created_at>=p_since and s.status='active' and w.closed_at is null and w.deadline_at>clock_timestamp() and w.opens_at<=clock_timestamp() and not exists(select 1 from ob_private.postseason_preferences p where p.season_id=q.season_id and p.participant_id=q.participant_id) order by q.created_at,q.delivery_id limit 1 for update of q skip locked; if not found then return null; end if; perform 1 from ob_private.postseason_pool_locks where season_id=d.season_id for update;
 if not found or exists(select 1 from ob_private.postseason_preferences where season_id=d.season_id and participant_id=d.participant_id) then return null;end if;
 select name,email into recipient from public.participants where id=d.participant_id; select least(deadline_at+interval '1 day',clock_timestamp()+interval '14 days') into expiry from ob_private.postseason_preference_windows where season_id=d.season_id; update ob_private.postseason_invitations set token_hash=decode(p_hash,'hex'),expires_at=expiry,issued_at=clock_timestamp() where season_id=d.season_id and participant_id=d.participant_id; update ob_private.postseason_invitation_delivery set status='sending',updated_at=clock_timestamp() where delivery_id=d.delivery_id; return jsonb_build_object('delivery_id',d.delivery_id,'season_id',d.season_id,'name',recipient.name,'email',recipient.email,'expires_at',expiry); end $function$

;
revoke all on function public.ob_claim_draft_invite(text,uuid,timestamptz),public.ob_claim_draft_receipt(uuid,timestamptz),public.ob_finish_draft_receipt(uuid,text) from public,anon,authenticated;
grant execute on function public.ob_claim_draft_invite(text,uuid,timestamptz),public.ob_claim_draft_receipt(uuid,timestamptz),public.ob_finish_draft_receipt(uuid,text) to service_role;
create or replace function public.admin_draft_communications(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w ob_private.postseason_preference_windows%rowtype; people jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 select * into w from ob_private.postseason_preference_windows where season_id=p_season;
 select coalesce(jsonb_agg(r || jsonb_build_object('submitted_at',p.submitted_at,'receipt_status',case when m.status='sending' and m.claimed_at<now()-interval '15 minutes' then 'review' else m.status end) order by ord),'[]')
 into people from jsonb_array_elements(public.admin_preview_postseason_invitation_delivery(p_season)) with ordinality t(r,ord)
 left join ob_private.postseason_preferences p on p.season_id=p_season and p.participant_id=(r->>'participant_id')::uuid left join ob_private.draft_receipt_mail m on m.confirmation_id=p.confirmation_id;
 return jsonb_build_object('people',people,'opens_at',w.opens_at,'deadline_at',w.deadline_at,'as_of',now(),
 'window',case when w.season_id is null then 'Unscheduled' when w.closed_at is not null or w.deadline_at<=now() then 'Closed'
 when w.opens_at>now() then 'Scheduled' when ob_private.postseason_preferences_open(p_season) then 'Open' else 'Unavailable' end);
end $$;
revoke all on function public.admin_draft_communications(uuid) from public,anon,service_role;
grant execute on function public.admin_draft_communications(uuid) to authenticated;
