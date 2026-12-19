-- Run through a privileged development SQL connection only. Always roll back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; c uuid; r uuid; w uuid; i int; n int; game uuid; buf uuid; gb uuid; grp uuid; player uuid; pos text;
begin
 s:=public.admin_create_season(2025,'Synthetic rollback season');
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
 w:=public.admin_create_week(c,1,'Synthetic week','2025-12-14','2025-12-10 12:00:00+00','2025-12-14 17:00:00+00');
 perform public.admin_assign_rules(w,r);
 for i in 1..14 loop perform public.admin_create_group(w,i,'Sample group '||i,1);end loop;
 if coalesce(jsonb_array_length(public.admin_validate_sheet(w)->'errors'),0)=0 then raise exception 'Incomplete sheet accepted';end if;
 perform public.admin_activate_season(s);
 game:=(public.admin_import_schedule_game(s,'rollback',s::text,'IND','GB','2025-12-15 01:20:00+00')->>'game_id')::uuid;
 select id into buf from public.nfl_teams where abbreviation='IND';
 select id into gb from public.nfl_teams where abbreviation='GB';
 for i in 1..14 loop
   select id into grp from public.selection_groups where week_id=w and group_number=i;
   if i<13 then
     pos:=case when i<=2 then 'QB' when i<=6 then 'RB' when i<=10 then 'WR' when i=11 then 'TE' else 'K' end;
     if i in (1,7,11) then
       select id into strict player from public.nfl_players where external_source='espn' and external_player_id=case i when 1 then '4429084' when 7 then '4429684' else '4431459' end and position=pos;
     else
       player:=(public.admin_import_nfl_player('rollback',s::text||i,'Test player '||i,pos)->>'player_id')::uuid;
     end if;
     perform public.admin_import_game_roster(game,player,buf);
     perform public.admin_add_option(grp,player,null,game);
   else
     perform public.admin_add_option(grp,null,case when i=13 then gb else buf end,game);
   end if;
 end loop;
 perform public.admin_create_bonus(w,game,'Combined score?',true);
 if (public.admin_validate_sheet(w)->>'structurally_valid')::boolean is not true then raise exception 'Sheet invalid %',public.admin_validate_sheet(w);end if;
 perform set_config('ob_test.week',w::text,true);
end $$;
reset role;
-- A separate historical fixture respects the slate identity lock on submitted weeks.
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; pid uuid; eid uuid;
begin
 insert into public.participants(name,email) values ('Fixture','fixture-'||w||'@example.invalid') returning id into pid;
 insert into public.entries(week_id,participant_id,participant_name) values(w,pid,'Fixture') returning id into eid;
 insert into public.entry_picks(entry_id,week_id,group_id,option_id) select eid,w,group_id,id from public.selection_options where week_id=w;
 insert into public.bonus_answers(entry_id,week_id,question_id,answer) select eid,w,id,'42'::jsonb from public.bonus_questions where week_id=w;
 update public.weeks set status='closed' where id=w;
end $$;
set local role authenticated;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; game uuid; team uuid; player uuid; s uuid; points numeric;
begin
 select o.game_id,o.player_id into strict game,player from public.selection_options o join public.selection_groups g on g.id=o.group_id where g.week_id=w and g.group_number=12;
 select home_team_id,season_id into team,s from public.nfl_games where id=game;
 perform public.admin_record_final_game_score(w,game,15,7,'Synthetic final');
 perform public.admin_record_scoring_event(w,game,'rollback','kick','field_goal',50,player,team);
 for player in select o.player_id from public.selection_options o join public.selection_groups g on g.id=o.group_id where g.week_id=w and g.group_number in (1,7,11) loop
   perform public.admin_record_scoring_event(w,game,'rollback',player::text,
      case when exists(select 1 from public.nfl_players where id=player and position='QB') then 'passing_td' else 'receiving_td' end,30,player,team);
 end loop;
 begin
   perform public.admin_finalize_week_scores(w);
   raise exception 'Unverified scores finalized';
 exception when others then if sqlerrm<>'All required games must be verified' then raise; end if;end;
 perform public.admin_verify_game_scoring(w,game,'Synthetic score review');
 perform public.admin_finalize_week_scores(w);
 if (select count(*) from public.player_results pr join public.nfl_players p on p.id=pr.player_id
 where pr.week_id=w and pr.game_id=game and p.external_source='espn' and
 (p.external_player_id,pr.points) in (('4429084',8),('4429684',14),('4431459',14)))<>3
 then raise exception 'Individual totals mismatch'; end if;
 select sum(pr.points) into points from public.player_results pr where pr.week_id=w;
 if points is distinct from 46 then raise exception 'Expected 46 points, got %',points; end if;
end $$;
select '46 simulated points verified' result;
rollback;
