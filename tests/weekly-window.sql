-- Run after the setup section of weekly-continuity.sql through the first admin_open_week block.
reset role;
update public.weeks set opens_at=clock_timestamp()+interval '1 day' where id=current_setting('ob_test.open')::uuid;
set local role anon;
do $$ begin
 if public.get_open_entry_form(current_setting('ob_test.open')::uuid) is not null then raise exception 'early form';end if;
end $$;
set local role service_role;
do $$ begin
 begin
 perform public.submit_entry(current_setting('ob_test.open')::uuid,'Early','early@example.invalid',array[]::uuid[],'{}'::jsonb);
 raise exception 'early accepted';
 exception when others then if sqlerrm<>'Contest not open' then raise;end if;end;
end $$;
reset role;
do $$ begin
 if ob_private.close_expired_regular_weeks()<>0 then raise exception 'early closure';end if;
end $$;
update public.weeks set opens_at=now()-interval '1 hour' where id=current_setting('ob_test.open')::uuid;
set local role anon;
do $$ begin
 if jsonb_array_length(public.get_open_entry_form(current_setting('ob_test.open')::uuid)->'groups') is distinct from 14 then raise exception 'not open';end if;
end $$;
reset role;
update public.weeks set deadline_at=now() where id=current_setting('ob_test.open')::uuid;
set local role anon;
do $$ begin
 if public.get_open_entry_form(current_setting('ob_test.open')::uuid) is not null then raise exception 'late form';end if;
end $$;
set local role service_role;
do $$ begin
 begin
 perform public.submit_entry(current_setting('ob_test.open')::uuid,'Late','late@example.invalid',array[]::uuid[],'{}'::jsonb);
 raise exception 'late accepted';
 exception when others then if sqlerrm<>'Contest not open' then raise;end if;end;
end $$;
reset role;
do $$ begin
 if ob_private.close_expired_regular_weeks()<>1 then raise exception 'missed expiration';end if;
 if ob_private.close_expired_regular_weeks()<>0 then raise exception 'repeat closure';end if;
 if not exists(select from public.weeks where id=current_setting('ob_test.week')::uuid and status='draft') then raise exception 'changed draft';end if;
 if not exists(select from public.audit_log where entity_id=current_setting('ob_test.open')::uuid and details->'after'->>'status'='closed') then raise exception 'missing audit';end if;
end $$;
select 'early, open, deadline, close, repeat, draft, audit passed' as result;
rollback;
