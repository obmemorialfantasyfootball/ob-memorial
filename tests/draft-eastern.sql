begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; c uuid; w uuid;
begin
 s:=public.admin_create_season(2027,'Temporary DST test');
 c:=public.admin_create_contest(s,'regular','Temporary weekly test');
 w:=public.admin_create_week(c,1,'Before clock change','2027-11-07','2027-11-05T17:00:00Z','2027-11-07T18:00:00Z');
 perform public.admin_edit_week(w,'Edited week','2027-11-07','2027-11-05T17:00:00Z','2027-11-07T17:45:00Z');
 if not exists(select from public.weeks where id=w and status='draft' and (opens_at at time zone 'America/New_York')=timestamp '2027-11-05 13:00' and (deadline_at at time zone 'America/New_York')=timestamp '2027-11-07 12:45') then raise exception 'Eastern conversion failed';end if;
 begin
 perform public.admin_edit_week(w,'Too late','2027-11-07','2027-11-05T17:00:00Z','2027-11-07T18:01:00Z');
 raise exception 'Late cutoff accepted';
 exception when others then if sqlerrm<>'Invalid weekly configuration' then raise;end if;end;
end $$;
select 'DST, draft edit and cutoff passed' result;
rollback;
