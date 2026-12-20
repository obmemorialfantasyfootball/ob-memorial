-- Prepend weekly-continuity.sql through the line BEFORE "-- Replay by".
-- Only run in an empty OB development queue. No provider calls.
do $$
begin
 if (select count(*) from public.email_log)<>3 or exists(
  select 1 from public.email_log l left join public.entries e on e.id=l.entry_id
  where e.week_id is distinct from current_setting('ob_test.open')::uuid or l.status<>'pending'
 ) then raise exception 'Expected only three pending synthetic jobs';end if;
end $$;
set local role service_role;
do $$
declare jobs jsonb:=public.claim_confirmation_emails(3); j jsonb; r jsonb; id uuid; pid text;
 receipts jsonb:='[]'; i int:=0;
begin
 if jsonb_array_length(jobs) is distinct from 3 or public.claim_confirmation_emails(3) is distinct from '[]'::jsonb then raise exception 'Claim count';end if;
 for j in select * from jsonb_array_elements(jobs) loop
  i:=i+1;
  id:=(j->>'email_log_id')::uuid;pid:='test-'||id;
  r:=public.get_confirmation_receipt(id);
  if r->>'email' is distinct from 'test-'||right(r->>'participant_name',1)||'-'||current_setting('ob_test.open')||'@example.invalid'
    or r->>'confirmation_id' is distinct from current_setting('ob_test.receipt'||right(r->>'participant_name',1))
    or jsonb_array_length(r->'picks') is distinct from 14 or j->>'attempt_count' is distinct from '1' then raise exception 'Receipt mismatch';end if;
  receipts:=receipts||jsonb_build_array(r);
  if i=1 then
   if public.ingest_confirmation_notification(pid||'-early',pid,'delivered') is distinct from false then raise exception 'Early event';end if;
   perform public.record_confirmation_email_outcome(id,1,'accepted',pid);
   if public.retry_confirmation_notifications(10) is distinct from 1 or not public.ingest_confirmation_notification(pid||'-early',pid,'delivered') then raise exception 'Event replay';end if;
  elsif i=2 then
   perform public.record_confirmation_email_outcome(id,1,'accepted',pid);
   perform public.ingest_confirmation_notification(pid||'-bounce',pid,'bounced');
   perform public.ingest_confirmation_notification(pid||'-late',pid,'delivered');
  else
   perform public.record_confirmation_email_outcome(id,1,'retryable',null);
   perform set_config('ob_test.retry',id::text,true);
  end if;
 end loop;
 if public.claim_confirmation_emails(3) is distinct from '[]'::jsonb then raise exception 'Premature retry';end if;
 perform set_config('ob_test.receipts',receipts::text,true);
end $$;
reset role;
update public.email_log set next_attempt_at=now()-interval '1 minute' where id=current_setting('ob_test.retry')::uuid and next_attempt_at>now();
set local role service_role;
do $$
declare id uuid:=current_setting('ob_test.retry')::uuid;
begin
 if public.claim_confirmation_emails(3) is distinct from jsonb_build_array(jsonb_build_object('email_log_id',id,'attempt_count',2)) then raise exception 'Retry claim';end if;
 begin
  perform public.record_confirmation_email_outcome(id,1,'accepted','stale');
  raise exception 'Stale attempt accepted';
 exception when others then if sqlerrm<>'Current sending attempt required' then raise;end if;end;
 perform public.record_confirmation_email_outcome(id,2,'uncertain',null);
 if public.claim_confirmation_emails(3) is distinct from '[]'::jsonb then raise exception 'Ambiguous retry';end if;
end $$;
set local role authenticated;
do $$
declare w uuid:=current_setting('ob_test.open')::uuid; st text;
begin
 if (public.admin_communications_summary(w)->>'interrupted')::int is distinct from 1 then raise exception 'Interrupted delivery count';end if;
 foreach st in array array['delivered','bounced','sending'] loop
  if public.admin_list_confirmation_emails(w,st,10,0)->>'total' is distinct from '1' then raise exception 'Review count %',st;end if;
 end loop;
end $$;
select current_setting('ob_test.receipts')::jsonb receipts;
rollback;
