-- One-time 2026 import rehearsal for a clean staged database. No contact data in source.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active),true) is not null;
do $$
declare s uuid; j jsonb; v jsonb;
begin
 select id into strict s from public.seasons where year=2026 and status='draft' for update;
 if exists(select 1 from ob_private.postseason_qualification_snapshots where season_id=s) then raise exception 'Already locked';end if;
 j:=public.owner_legacy_contacts(s);
 if j->>'through_week' is distinct from '14' or jsonb_array_length(j->'people')<>10 or
 (select count(*) from jsonb_array_elements(j->'people') x where x->>'state'='Matched')<>10 then raise exception 'Review contacts';end if;
 with source as (
  select t.display_name,min(lower(c.email)) address from ob_private.legacy_contacts c
  left join ob_private.legacy_name_map m on m.season_id=c.season_id and lower(m.source_name)=lower(c.source_name)
  join ob_private.legacy_totals t on t.season_id=c.season_id and t.through_week=14 and lower(t.display_name)=lower(coalesce(m.display_name,c.source_name))
  where c.season_id=s group by t.display_name having count(distinct lower(c.email))=1
 ), added as (
  insert into public.participants(name,email) select display_name,address from source returning id,name
 )
 insert into ob_private.website_qualifiers(season_id,participant_id,display_name,approved_by)
 select s,id,name,auth.uid() from added;
 v:=public.admin_preview_postseason_qualification(s);
 if v->>'status' is distinct from 'preview_ready' or v->>'source' is distinct from 'website'
 or (select sum((x->>'total_points')::int) from jsonb_array_elements(v->'candidates') x)<>12915 then raise exception 'Roster mismatch';end if;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details)
 values(auth.uid(),'website_roster_approved','seasons',s,'{"count":10,"through_week":14,"scope":"published only"}');
end $$;
with v as(select public.admin_preview_postseason_qualification(id) j from public.seasons where year=2026) select j-'candidates' summary, (j::text like '%@%') email_exposed from v;
rollback;
