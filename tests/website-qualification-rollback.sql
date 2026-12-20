-- 2026 draft fixture only. All changes roll back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active),true) is not null;
do $$
declare s uuid; v jsonb;
begin
 select id into strict s from public.seasons where year=2026 and status='draft';
 v:=public.admin_preview_postseason_qualification(s);
 if v->>'source' is distinct from 'website' or v->>'status' is distinct from 'preview_ready' or v::text like '%@%' then raise exception 'Roster mismatch';end if;
 insert into public.participants(name,email) values('Excluded fixture',s||'@example.invalid');
 if public.admin_preview_postseason_qualification(s) is distinct from v then raise exception 'Unexpected addition';end if;
 delete from ob_private.website_qualifiers where season_id=s and participant_id=(v->'candidates'->0->>'participant_id')::uuid;
 if public.admin_preview_postseason_qualification(s)->>'status' is distinct from 'website_review' then raise exception 'Missing qualifier accepted';end if;
end $$;
select 'Fixed roster and exclusion passed' result;
rollback;
