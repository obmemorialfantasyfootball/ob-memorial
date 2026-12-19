begin;
set local role service_role;
do $$
declare k text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
begin
 for i in 1..12 loop
  if public.consume_submission_limit(k) is distinct from (i<=10) then raise exception 'Limit mismatch'; end if;
 end loop;
 if not public.consume_submission_limit(reverse(k)) then raise exception 'Second bucket denied'; end if;
end $$;
reset role;
do $$ begin
 if has_function_privilege('anon','public.consume_submission_limit(text)','execute') or has_function_privilege('authenticated','public.consume_submission_limit(text)','execute') then raise exception 'Unexpected permission'; end if;
end $$;
select 'Rate limit and permissions passed' result;
rollback;
