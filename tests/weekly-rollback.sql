-- Run through a privileged development SQL connection only. Always roll back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; c uuid; r uuid; w uuid; i int; n int; game uuid; buf uuid; gb uuid; grp uuid; player uuid; pos text;
begin
 s:=public.admin_create_season(2096,'Synthetic rollback season');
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
 w:=public.admin_create_week(c,1,'Synthetic week','2096-12-16',clock_timestamp()-interval '1 hour','2096-12-16 17:00:00+00');
 perform public.admin_assign_rules(w,r);
 perform public.admin_build_weekly_groups(w);
 begin
  perform public.admin_build_weekly_groups(w);
  raise exception 'Existing groups changed';
 exception when others then if sqlerrm<>'This draft already has groups. No changes made.' then raise;end if;end;
 if (select count(*) from public.selection_groups where week_id=w and required_picks=1)<>14 then raise exception 'Wrong group count';end if;
 if coalesce(jsonb_array_length(public.admin_validate_sheet(w)->'errors'),0)=0 then raise exception 'Incomplete sheet accepted';end if;
 perform public.admin_activate_season(s);
 game:=(public.admin_import_schedule_game(s,'rollback',s::text,'BUF','GB','2096-12-17 01:20:00+00')->>'game_id')::uuid;
 select id into buf from public.nfl_teams where abbreviation='BUF';
 select id into gb from public.nfl_teams where abbreviation='GB';
 for i in 1..14 loop
   select id into grp from public.selection_groups where week_id=w and group_number=i;
   if i<13 then
     pos:=case when i<=2 then 'QB' when i<=6 then 'RB' when i<=10 then 'WR' when i=11 then 'TE' else 'K' end;
     player:=(public.admin_import_nfl_player('rollback',s::text||i,'Test player '||i,pos)->>'player_id')::uuid;
     perform public.admin_import_game_roster(game,player,buf);
     perform public.admin_add_option(grp,player,null,game);
   else
     perform public.admin_add_option(grp,null,case when i=13 then gb else buf end,game);
   end if;
 end loop;
 perform public.admin_create_bonus(w,game,'Combined score?',true);
 if (public.admin_validate_sheet(w)->>'structurally_valid')::boolean is not true then raise exception 'Sheet invalid %',public.admin_validate_sheet(w);end if;
 perform public.admin_open_week(w);
 perform set_config('ob_test.week',w::text,true);
end $$;
set local role anon;
do $$
declare f jsonb; w uuid:=current_setting('ob_test.week')::uuid;
begin
 f:=public.get_open_entry_form(w);
 if coalesce(jsonb_array_length(f->'groups'),0)<>14 or coalesce(jsonb_array_length(f->'bonus_questions'),0)<>1 then raise exception 'Unexpected public form';end if;
 if not exists(select from jsonb_array_elements(public.get_open_contests()) x where x->>'week_id'=w::text) then raise exception 'Missing week';end if;
end $$;
set local role service_role;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; f jsonb; picks uuid[]; answers jsonb; receipt uuid;
begin
 f:=public.get_open_entry_form(w);
 select array_agg((item->'options'->0->>'id')::uuid) into picks from jsonb_array_elements(f->'groups') item;
 answers:=jsonb_build_object(f->'bonus_questions'->0->>'id',42);
 receipt:=public.submit_entry(w,'Synthetic participant','Synthetic@example.invalid',picks,answers);
 if receipt is null then raise exception 'No receipt';end if;
 begin
   perform public.submit_entry(w,'Duplicate participant','  synthetic@EXAMPLE.invalid  ',picks,answers);
   raise exception 'Duplicate accepted';
 exception when others then
   if sqlerrm<>'Entry already submitted' then raise; end if;
 end;
 if public.submit_entry(w,'Second participant','second@example.invalid',picks,answers) is not distinct from receipt then raise exception 'Receipt reused'; end if;
end $$;
reset role;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid;
begin
 if (select count(*) from public.entries where week_id=w)<>2 or
 (select count(*) from public.entry_picks where week_id=w)<>28 or
 (select count(*) from public.email_log l join public.entries e on e.id=l.entry_id where e.week_id=w)<>2 then raise exception 'Unexpected write counts';end if;
end $$;
set local role authenticated;
select public.admin_close_week(current_setting('ob_test.week')::uuid);
reset role;
select 'Form, entries, duplicate rejection and closure passed' as result;
rollback;
