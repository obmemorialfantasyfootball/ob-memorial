begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active limit 1),true) is not null;
do $$
declare s uuid; r jsonb; pair jsonb;
begin
 if has_function_privilege('anon','public.owner_legacy_contacts(uuid)','execute') or has_table_privilege('authenticated','ob_private.legacy_contacts','select') then raise exception 'Unexpected access';end if;
 insert into public.seasons(year,name,status) values(2096,'Contact test','draft') returning id into s;
 insert into ob_private.legacy_score_sources(season_id,through_week,source_blob) values(s,2,repeat('a',40));
 insert into ob_private.legacy_week_scores values(s,2,1,'J West',14),(s,2,2,'Jamie West',18);
 insert into ob_private.legacy_totals values(s,2,'Jamie West',32);
 insert into ob_private.legacy_contacts values(s,1,'J West','fixture@example.invalid');
 r:=public.owner_legacy_contacts(s);pair:=r->'suggestions'->0;
 if pair->>'total' is distinct from '32' then raise exception 'Suggestion missing';end if;
 begin
  perform public.owner_confirm_legacy_name(s,r-'people',pair);
  raise exception 'Changed preview accepted';
 exception when others then if sqlerrm<>'Refresh name review' then raise;end if;end;
 perform public.owner_confirm_legacy_name(s,r,pair);
 r:=public.owner_legacy_contacts(s);
 if r->'people'->0->>'state' is distinct from 'Matched' or r::text like '%fixture@%' then raise exception 'Contact mismatch';end if;
 insert into ob_private.legacy_contacts values(s,2,'Jamie West','second@example.invalid');
 if public.owner_legacy_contacts(s)->'people'->0->>'state' is distinct from 'Check email' then raise exception 'Conflict missing';end if;
end $$;
select 'Private contact review passed' result;
rollback;
