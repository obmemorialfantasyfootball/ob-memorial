-- Run through a privileged development SQL connection only. Always roll back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; g uuid; c uuid; w uuid;
begin
 select season_id,id into strict s,g from public.nfl_games where external_source='espn' and external_game_id='401873131';
 c:=public.admin_create_contest(s,'regular','Temporary kickoff check');
 w:=public.admin_create_week(c,15,'Temporary week','2026-12-20','2026-12-15 12:00+00','2026-12-20 17:00+00');
 perform set_config('ob_test.week',w::text,true);
end $$;
reset role;
update public.weeks set status='closed' where id=current_setting('ob_test.week')::uuid;
set local role authenticated;
do $$
declare g uuid;
begin
 select id into strict g from public.nfl_games where external_source='espn' and external_game_id='401873131';
 begin
  perform public.admin_record_final_game_score(current_setting('ob_test.week')::uuid,g,0,0,'Rollback check');
  raise exception 'Early final allowed';
 exception when others then if sqlerrm<>'Game has not started' then raise; end if;end;
end $$;
select 'Early final rejected' result;
rollback;
