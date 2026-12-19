-- Run through a privileged development SQL connection only. Always roll back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; c uuid; r uuid; w uuid; i int; n int;
begin
 s:=public.admin_create_season(2099,'Synthetic rollback season');
 c:=public.admin_create_contest(s,'regular','Synthetic weekly contest');
 r:=public.admin_create_official_rules(c);
 select count(*) into n from public.scoring_rules where rule_set_id=r;
 if n<>58 then raise exception 'Rule count mismatch %',n;end if;
 if exists(
   with expected as (
    select e,y,case when e='passing_td' then 4+2*(y/15)
      when e='field_goal' then case when y<20 then 4 when y<30 then 5 when y<40 then 6 when y<50 then 8 when y<60 then 10 else 13 end
      else 8+2*(y/10) end pts
    from unnest(array['passing_td','rushing_td','receiving_td','return_td','defense_return_td','field_goal']) e
    cross join generate_series(0,99) y
   )
   select 1 from expected left join public.scoring_rules t on t.rule_set_id=r and t.event_type=e and y between t.min_distance and coalesce(t.max_distance,999)
   group by e,y,pts having count(t.points)<>1 or max(t.points)<>pts
 ) then raise exception 'Distance mismatch';end if;
 if exists(select * from (values ('extra_point',1),('two_point_conversion',4),('safety',5),('shutout',10)) f except select event_type,points from public.scoring_rules where rule_set_id=r) then raise exception 'Fixed points mismatch';end if;
 perform public.admin_approve_official_rules(r);
 w:=public.admin_create_week(c,1,'Synthetic week','2099-09-13','2099-09-07 12:00:00+00','2099-09-13 17:00:00+00');
 perform public.admin_assign_rules(w,r);
 for i in 1..14 loop perform public.admin_create_group(w,i,'Sample group '||i,1);end loop;
 if coalesce(jsonb_array_length(public.admin_validate_sheet(w)->'errors'),0)=0 then raise exception 'Incomplete sheet accepted';end if;
end $$;
select 'rollback fixture passed' as result;
rollback;
