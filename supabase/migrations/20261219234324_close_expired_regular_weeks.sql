create function ob_private.close_expired_regular_weeks() returns integer
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 with due as (
  select w.id from public.weeks w join public.contests c on c.id=w.contest_id
  where c.kind='regular' and w.status='open' and w.deadline_at<=statement_timestamp()
  order by w.id for update of w skip locked
 )
 update public.weeks w set status='closed' from due
 where w.id=due.id and w.status='open' and w.deadline_at<=statement_timestamp();
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function ob_private.close_expired_regular_weeks() from public, anon,authenticated,service_role;
create extension if not exists pg_cron;
select cron.schedule('ob-close-expired-regular-weeks','* * * * *','select ob_private.close_expired_regular_weeks()');

