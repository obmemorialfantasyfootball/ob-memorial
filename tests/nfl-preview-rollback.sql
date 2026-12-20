-- Synthetic preview only. No provider calls.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active limit 1),true) is not null;
select set_config('ob_test.preview',gen_random_uuid()::text,true) is not null;
insert into ob_private.nfl_preview_cache(key,target,attempted,nonce) values
 ('fixture:preview','{"kind":"schedule","date":"2096-12-16"}',clock_timestamp(),current_setting('ob_test.preview')::uuid);
set local role service_role;
do $$
declare t uuid:=current_setting('ob_test.preview')::uuid;
begin
 if public.ob_claim_nfl_preview(gen_random_uuid()) is not null then raise exception 'Unknown task';end if;
 if public.ob_finish_nfl_preview(t,'{}',null) then raise exception 'Premature completion';end if;
 if public.ob_claim_nfl_preview(t)->>'kind' is distinct from 'schedule' then raise exception 'Missing task';end if;
 if public.ob_claim_nfl_preview(t) is not null then raise exception 'Repeat task';end if;
 if not public.ob_finish_nfl_preview(t,'{"games":[]}',null) then raise exception 'Failed task';end if;
 if public.ob_finish_nfl_preview(t,'{}',null) then raise exception 'Repeated completion';end if;
end $$;
set local role authenticated;
do $$
declare item jsonb:=public.admin_nfl_preview('fixture:preview');
begin
 if item->'data' is distinct from '{"games":[]}'::jsonb or item ? 'nonce' then raise exception 'Invalid preview';end if;
 if has_function_privilege('authenticated','public.ob_claim_nfl_preview(uuid)','execute')
 or has_function_privilege('anon','public.admin_nfl_preview(text)','execute') then raise exception 'Unexpected grant';end if;
end $$;
reset role;
update ob_private.nfl_preview_cache set attempted=now()-interval '9 hours',refreshed=now()-interval '8 hours' where key='fixture:preview';
set local role authenticated;
do $$ begin
 if public.admin_nfl_preview('fixture:preview')->'data' is distinct from 'null'::jsonb then raise exception 'Stale results visible';end if;
end $$;
select 'Task ownership, single use, stale rejection and access checks passed' result;
rollback;
