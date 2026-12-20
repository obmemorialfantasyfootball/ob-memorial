-- Rehearse the existing approved roster without persisting activation, rules or locks.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active),true) is not null;
set local role authenticated;
do $$
declare s uuid; c uuid; r uuid; snap jsonb; cfg jsonb; plan jsonb;
begin
 select id into strict s from public.seasons where year=2026 and status='draft';
 c:=public.admin_create_contest(s,'regular','Temporary readiness rehearsal');
 r:=public.admin_create_official_rules(c);
 perform public.admin_approve_official_rules(r);
 perform public.admin_activate_season(s);
 snap:=public.admin_preview_postseason_qualification(s);
 if snap->>'source' is distinct from 'website' or snap->>'candidate_count' is distinct from '10' then raise exception 'Review roster';end if;
 perform public.admin_lock_postseason_qualification(s,snap,'Rollback rehearsal only');
 cfg:=public.admin_initialize_postseason_draft(s);
 plan:=public.owner_ranking_plan(s);
 if cfg->>'participant_count' is distinct from '10' or plan->>'initialized' is distinct from 'true' or plan->>'qualified' is distinct from 'true' or plan->>'scheduled' is distinct from 'false' then raise exception 'Draft setup mismatch';end if;
end $$;
select '2026 qualification and initialization rehearsal passed' result;
rollback;
