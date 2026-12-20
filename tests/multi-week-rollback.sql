-- Run through a privileged development SQL connection only. Always roll back.
begin;
-- Set to yes for a first-place tie and shared positions.
select set_config('ob_test.tie','no',true);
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
 game:=(public.admin_import_schedule_game(s,'rollback',s::text,'BUF','GB','2025-12-15 01:20:00+00')->>'game_id')::uuid;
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
 select id into grp from public.selection_groups where week_id=w and group_number=12;
 player:=(public.admin_import_nfl_player('rollback',s::text||'k2','Alternate kicker','K')->>'player_id')::uuid;
 select id into gb from public.nfl_teams where abbreviation='IND';
 declare other uuid;
 begin
 other:=(public.admin_import_schedule_game(s,'rollback',s::text||'day','IND','TEN','2025-12-14 18:00+00')->>'game_id')::uuid;
 perform public.admin_import_game_roster(other,player,gb);
 perform public.admin_add_option(grp,player,null,other);
 end;
 perform public.admin_create_bonus(w,game,'Combined score?',true);
 if (public.admin_validate_sheet(w)->>'structurally_valid')::boolean is not true then raise exception 'Sheet invalid %',public.admin_validate_sheet(w);end if;
 perform set_config('ob_test.week',w::text,true);
end $$;
reset role;
-- A separate historical fixture respects the slate identity lock on submitted weeks.
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; pid uuid; eid uuid;
begin
 for i in 1..3 loop
 insert into public.participants(name,email) values ('Fixture','fixture-'||i||w||'@example.invalid') returning id into pid;
 insert into public.entries(week_id,participant_id,participant_name) values(w,pid,'Fixture '||i) returning id into eid;
 insert into public.entry_picks(entry_id,week_id,group_id,option_id) select eid,w,o.group_id,o.id from public.selection_options o join public.selection_groups gr on gr.id=o.group_id join public.nfl_games ga on ga.id=o.game_id where o.week_id=w and (gr.group_number<>12 or (ga.external_game_id like '%day')=(i=3));
 insert into public.bonus_answers(entry_id,week_id,question_id,answer) select eid,w,id,to_jsonb(case when i=1 or (i=2 and current_setting('ob_test.tie')='yes') then 3 else 42 end) from public.bonus_questions where week_id=w;
 end loop;
 update public.weeks set status='closed' where id=w;
end $$;
set local role authenticated;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; game uuid; team uuid; player uuid; s uuid; points numeric; other uuid; alt uuid; side uuid; rankings jsonb;
begin
 select o.game_id,o.player_id into strict game,player from public.selection_options o join public.selection_groups g on g.id=o.group_id where g.week_id=w and g.group_number=12 and o.game_id in (select id from public.nfl_games where external_game_id not like '%day');
 select o.game_id,o.player_id,ga.home_team_id into strict other,alt,side from public.selection_options o join public.nfl_games ga on ga.id=o.game_id where o.week_id=w and ga.external_game_id like '%day';
 perform public.admin_record_final_game_score(w,other,10,7,'Day game');
 perform public.admin_record_scoring_event(w,other,'rollback','daykick','field_goal',36,alt,side);
 perform public.admin_verify_game_scoring(w,other,'Day game reviewed');
 if (public.admin_scoring_readiness(w)->>'all_games_verified')::boolean then raise exception 'Premature readiness'; end if;
 select home_team_id,season_id into team,s from public.nfl_games where id=game;
 perform public.admin_record_final_game_score(w,game,3,0,'Synthetic final');
 perform public.admin_record_scoring_event(w,game,'rollback','kick','field_goal',50,player,team);
 perform public.admin_record_scoring_event(w,game,'rollback','shutout','shutout',null,null,team);
 begin
   perform public.admin_finalize_week_scores(w);
   raise exception 'Unverified scores finalized';
 exception when others then if sqlerrm<>'All required games must be verified' then raise; end if;end;
 perform public.admin_verify_game_scoring(w,game,'Synthetic score review');
 perform public.admin_finalize_week_scores(w);
 rankings:=public.admin_preview_week_rankings(w);
 if current_setting('ob_test.tie')='yes' then
   if rankings->0->>'tied' is distinct from 'true' or rankings->1->>'provisional_rank' is distinct from '1' or rankings->2->>'provisional_rank' is distinct from '3' then raise exception 'Unexpected tie ranks'; end if;
   perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->0->>'id')::uuid,'North');
   perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->1->>'id')::uuid,'East');
   perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->2->>'id')::uuid,'West');
   perform public.admin_confirm_week_release(w,'approve',public.admin_week_release_preview(w),'Approve shared places');
   perform public.admin_confirm_week_release(w,'publish',public.admin_week_release_preview(w),'Share first place');
   if (select array_agg(finishing_position::int order by finishing_position) from public.entry_results where week_id=w) is distinct from array[1,1,3] then raise exception 'Wrong official tie ranks';end if;
   if (select array_agg((r->>'place')::int order by (r->>'place')::int) from jsonb_array_elements(public.regular_boards(2025)->'rows') r where r->>'week_number' is not null) is distinct from array[1,1,3] then raise exception 'Wrong public tie ranks';end if;
   return;
 end if;
 if jsonb_array_length(rankings)<>3 or (select array_agg((v->>'total_points')::numeric order by (v->>'provisional_rank')::int) from jsonb_array_elements(rankings) v)<>array[25,20,16]::numeric[] then raise exception 'Incorrect ranks %',rankings;end if;
 perform public.admin_reopen_scoring(w,'Exercise correction before publication');
 perform public.admin_verify_game_scoring(w,other,'Day game reviewed again');
 perform public.admin_verify_game_scoring(w,game,'Reviewed again');
 perform public.admin_finalize_week_scores(w);
 perform public.admin_approve_untied_week_positions(w,'Three entries');
 perform public.admin_publish_week_results(w,'Synthetic publication inside rollback');
 points:=(public.admin_preview_season_standings(s)->0->>'total_points')::numeric;
 if points is distinct from 25 then raise exception 'Expected 25 points, got %',points;end if;
 begin
   perform public.admin_reopen_scoring(w,'Should fail');
   raise exception 'Published week reopened';
 exception when others then if sqlerrm<>'Unpublished scored week required' then raise; end if;end;
end $$;
select case when current_setting('ob_test.tie')='yes' then 'Tie ranks 1/1/3 approved and published' else 'Two games, 3 entries, 25/20/16, reopening, publishing and lock passed' end as result;
rollback;
