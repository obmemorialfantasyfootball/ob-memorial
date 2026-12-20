begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active limit 1),true) is not null;
do $$
declare s uuid; j jsonb;
begin
 if has_function_privilege('anon','public.owner_legacy_review(uuid)','execute') or
 has_table_privilege('authenticated','ob_private.legacy_week_scores','select') then raise exception 'Unexpected access';end if;
 insert into public.seasons(year,name,status) values(2096,'History test','draft') returning id into s;
 insert into ob_private.legacy_score_sources(season_id,through_week,source_blob) values(s,2,repeat('a',40));
 insert into ob_private.legacy_week_scores values(s,2,1,'Short',14),(s,2,2,'Full',18);
 insert into ob_private.legacy_totals values(s,2,'Full',32);
 if public.owner_legacy_review(s)->>'matched' is distinct from 'false' then raise exception 'Unresolved name';end if;
 insert into ob_private.legacy_name_map values(s,'Short','Full');
 j:=public.owner_legacy_review(s);
 if j->>'matched' is distinct from 'true' or j->'rows'->0->>'calculated' is distinct from '32' then raise exception 'Sum';end if;
 insert into ob_private.legacy_week_scores values(s,2,1,'Full',0);
 if public.owner_legacy_review(s)->>'matched' is distinct from 'false' then raise exception 'Duplicate week';end if;
end $$;
select 'Owner historical checks passed' as result;
rollback;
