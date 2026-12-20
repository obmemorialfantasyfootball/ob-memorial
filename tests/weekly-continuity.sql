-- Run through a privileged development SQL connection only. Always roll back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
select set_config('ob_test.run',gen_random_uuid()::text,true) is not null;
do $$
declare s uuid; c uuid; r uuid; w uuid; i int; n int; game uuid; buf uuid; gb uuid; grp uuid; player uuid; pos text; slate date;
begin
 for phase in 0..1 loop
 slate:=case when phase=0 then date '2096-12-16' else date '2025-12-14' end;
 s:=public.admin_create_season(case when phase=0 then 2096 else 2025 end,'Synthetic rollback season');
 c:=public.admin_create_contest(s,'regular','Synthetic weekly contest');
 r:=public.admin_create_official_rules(c);
 perform public.admin_approve_official_rules(r);
 w:=public.admin_create_week(c,1,'Synthetic week',slate,least(clock_timestamp()-interval '1 hour',slate::timestamptz-interval '3 days'),slate+time '17:00' at time zone 'UTC');
 perform public.admin_assign_rules(w,r);
 perform public.admin_build_weekly_groups(w);
 if coalesce(jsonb_array_length(public.admin_validate_sheet(w)->'errors'),0)=0 then raise exception 'Incomplete sheet accepted';end if;
 if phase=0 then perform public.admin_activate_season(s);else perform set_config('ob_test.past',s::text,true);end if;
 game:=(public.admin_import_schedule_game(s,'rollback',s::text,'BUF','GB',(slate+1)+time '01:20' at time zone 'UTC')->>'game_id')::uuid;
 select id into buf from public.nfl_teams where abbreviation='BUF';
 select id into gb from public.nfl_teams where abbreviation='GB';
 for i in 1..14 loop
   select id into grp from public.selection_groups where week_id=w and group_number=i;
   if i<13 then
     pos:=case when i<=2 then 'QB' when i<=6 then 'RB' when i<=10 then 'WR' when i=11 then 'TE' else 'K' end;
     player:=(public.admin_import_nfl_player('rollback',current_setting('ob_test.run')||i,'Test player '||i,pos)->>'player_id')::uuid;
     perform public.admin_import_game_roster(game,player,buf);
   end if;
 end loop;
 declare sheet jsonb; items jsonb; wrong jsonb;
 begin
  sheet:=public.admin_sheet_builder(w);
  if jsonb_array_length(sheet->'groups')<>14 or jsonb_array_length(sheet->'candidates')<>14 then raise exception 'Expected 14 candidates and groups';end if;
  select jsonb_agg(jsonb_build_object('grp',g->>'id','game',v->>'game','player',v->>'player','team',v->>'team') order by (g->>'number')::int)
  into items from jsonb_array_elements(sheet->'groups') g join jsonb_array_elements(sheet->'candidates') v
   on v->>'category'=g->>'category' and ((g->>'number')::int>12 or v->>'name'='Test player '||(g->>'number'));
  wrong:=jsonb_set(items,'{13,grp}',items->12->'grp');
  begin
   perform public.admin_add_sheet_batch(w,wrong);raise exception 'Wrong conference accepted';
  exception when others then if sqlerrm<>'Check group, game and roster' then raise;end if;end;
  begin
   perform public.admin_add_sheet_batch(w,jsonb_set(items,'{1}',items->0));raise exception 'Duplicate accepted';
  exception when others then if sqlerrm<>'Already on sheet' then raise;end if;end;
  if exists(select 1 from public.selection_options where week_id=w) then raise exception 'Partial save';end if;
  if public.admin_add_sheet_batch(w,items)<>14 then raise exception 'Missing options';end if;
 end;
 select id into grp from public.selection_groups where week_id=w and group_number=12;
 player:=(public.admin_import_nfl_player('rollback',current_setting('ob_test.run')||'k2','Alternate kicker','K')->>'player_id')::uuid;
 select id into gb from public.nfl_teams where abbreviation='IND';
 declare other uuid;
 begin
 other:=(public.admin_import_schedule_game(s,'rollback',s::text||'day','IND','TEN',slate+time '18:00' at time zone 'UTC')->>'game_id')::uuid;
 perform public.admin_import_game_roster(other,player,gb);
 perform public.admin_add_option(grp,player,null,other);
 end;
 perform public.admin_create_bonus(w,game,'Combined score?',true);
 if (public.admin_validate_sheet(w)->>'structurally_valid')::boolean is not true then raise exception 'Sheet invalid %',public.admin_validate_sheet(w);end if;

 if phase=0 then
  perform public.admin_open_week(w);
  perform set_config('ob_test.open',w::text,true);
 else
  perform set_config('ob_test.week',w::text,true);
 end if;
 end loop;
end $$;
set local role anon;
do $$
declare w uuid:=current_setting('ob_test.open')::uuid; f jsonb;
begin
 f:=public.get_open_entry_form(w);
 if jsonb_array_length(f->'groups') is distinct from 14 then raise exception 'Missing sheet'; end if;
 perform set_config('ob_test.form',f::text,true);
end $$;
set local role service_role;
do $$
declare w uuid:=current_setting('ob_test.open')::uuid; f jsonb:=current_setting('ob_test.form')::jsonb;
 picks uuid[]; answers jsonb; receipt uuid; address text;
begin
 for i in 1..3 loop
  address:='test-'||i||'-'||w||'@example.invalid';
  select array_agg((o->>'id')::uuid) into picks
  from jsonb_array_elements(f->'groups') g cross join lateral jsonb_array_elements(g->'options') o
  where (g->>'number')::int<>12 or (o->>'name'='Alternate kicker')=(i=3);
  answers:=jsonb_build_object(f->'bonus_questions'->0->>'id',case when i=1 then 3 else 42 end);
  receipt:=public.submit_entry(w,'Fixture '||i,address,picks,answers);
  if receipt is null then raise exception 'Receipt missing'; end if;
  perform set_config('ob_test.receipt'||i,receipt::text,true);
  begin
   perform public.submit_entry(w,'Duplicate',' '||upper(address)||' ',picks,answers);
   raise exception 'Duplicate accepted';
  exception when others then if sqlerrm<>'Entry already submitted' then raise;end if;end;
 end loop;
end $$;
set local role authenticated;
select public.admin_close_week(current_setting('ob_test.open')::uuid);
set local role service_role;
do $$
declare w uuid:=current_setting('ob_test.open')::uuid;
begin
 begin
  perform public.submit_entry(w,'Late','late@example.invalid',array[]::uuid[],'{}'::jsonb);
  raise exception 'Late submission passed';
 exception when others then if sqlerrm<>'Contest not open' then raise;end if;end;
end $$;
reset role;
-- Replay by the same participant, group number and NFL identity. Never alter the submitted week.
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; src uuid:=current_setting('ob_test.open')::uuid;
 e record; eid uuid; receipt jsonb; n int;
begin
 if (select count(distinct confirmation_id) from public.entries where week_id=src)<>3 then raise exception 'Receipt count';end if;
 for e in select * from public.entries where week_id=src loop
  select public.get_confirmation_receipt(l.id) into strict receipt from public.email_log l where l.entry_id=e.id;
  if jsonb_array_length(receipt->'picks') is distinct from 14 or receipt->>'confirmation_id' is distinct from current_setting('ob_test.receipt'||right(e.participant_name,1)) then raise exception 'Receipt mismatch';end if;
  insert into public.entries(week_id,participant_id,participant_name) values(w,e.participant_id,e.participant_name) returning id into eid;
  insert into public.entry_picks(entry_id,week_id,group_id,option_id)
   select eid,w,d.id,b.id from public.entry_picks ep join public.selection_options a on a.id=ep.option_id
   join public.selection_groups g on g.id=a.group_id join public.selection_groups d on d.week_id=w and d.group_number=g.group_number
   join public.selection_options b on b.group_id=d.id and b.player_id is not distinct from a.player_id and b.team_id is not distinct from a.team_id
   where ep.entry_id=e.id;
  get diagnostics n=row_count;
  if n<>14 then raise exception 'Incomplete replay';end if;
  insert into public.bonus_answers(entry_id,week_id,question_id,answer)
   select eid,w,b.id,a.answer from public.bonus_answers a cross join public.bonus_questions b where a.entry_id=e.id and b.week_id=w;
 end loop;
 update public.weeks set status='closed' where id=w;
end $$;
set local role authenticated;
select public.admin_activate_season(current_setting('ob_test.past')::uuid);
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; game uuid; team uuid; player uuid; s uuid; points numeric; other uuid; alt uuid; side uuid; rankings jsonb;
begin
 select o.game_id,o.player_id into strict game,player from public.selection_options o join public.selection_groups g on g.id=o.group_id where g.week_id=w and g.group_number=12 and o.game_id in (select id from public.nfl_games where external_game_id not like '%day');
 select o.game_id,o.player_id,ga.home_team_id into strict other,alt,side from public.selection_options o join public.nfl_games ga on ga.id=o.game_id where o.week_id=w and ga.external_game_id like '%day';
 perform public.admin_record_final_game_score(w,other,10,7,'Day game');
 perform public.admin_record_scoring_event(w,other,'rollback','daykick','field_goal',36,alt,side);
 perform public.admin_verify_game_scoring(w,other,'Day game reviewed');
 if public.admin_week_projection(w) ? 'weekly' then raise exception 'Early projection';end if;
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
end $$;
reset role;
savepoint season_overlap;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; prior uuid; returning_id uuid; absent_id uuid; eid uuid;
begin
 insert into public.weeks(contest_id,week_number,name,opens_at,deadline_at,status,scoring_rule_set_id,slate_date)
 select contest_id,2,'Other published week',opens_at+interval '7 days',deadline_at+interval '7 days','published',scoring_rule_set_id,slate_date+7
 from public.weeks where id=w returning id into prior;
 select (public.admin_week_projection(w)->'weekly'->1->>'participant_id')::uuid into returning_id;
 insert into public.participants(name,email) values ('Absent',gen_random_uuid()::text||'@example.invalid') returning id into absent_id;
 insert into public.entries(week_id,participant_id,participant_name) values(prior,returning_id,'Earlier name') returning id into eid;
 insert into public.entry_results(entry_id,week_id,pick_points,bonus_points,breakdown) values(eid,prior,5,0,'{}');
 insert into public.entries(week_id,participant_id,participant_name) values(prior,absent_id,'Absent') returning id into eid;
 insert into public.entry_results(entry_id,week_id,pick_points,bonus_points,breakdown) values(eid,prior,30,0,'{}');
end $$;
set local role authenticated;
do $$
declare board jsonb:=public.admin_week_projection(current_setting('ob_test.week')::uuid)->'season';
begin
 if jsonb_array_length(board)<>4 or board->0->>'participant_name'<>'Absent' or board->0->>'week_points' is not null
 or board->1->>'tied'<>'true' or board->2->>'tied'<>'true' or board->3->>'provisional_rank'<>'4'
 or not exists(select 1 from jsonb_array_elements(board) x where x->>'weeks_played'='2' and (x->>'total_points')::numeric=25)
 then raise exception 'Incorrect multi-week ranks';end if;
end $$;
rollback to season_overlap;
set local role authenticated;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; game uuid; other uuid; s uuid:=current_setting('ob_test.past')::uuid; points numeric; rankings jsonb;
begin
 select id into strict game from public.nfl_games where season_id=s and external_game_id not like '%day';
 select id into strict other from public.nfl_games where season_id=s and external_game_id like '%day';
 rankings:=public.admin_week_projection(w);
 if (select array_agg((x->>'total_points')::numeric order by (x->>'provisional_rank')::int) from jsonb_array_elements(rankings->'season') x) is distinct from array[25,20,16]::numeric[] then raise exception 'Projection mismatch';end if;
 begin
  perform public.admin_finalize_reviewed_week(w,rankings-'season');
  raise exception 'Stale review accepted';
 exception when others then if sqlerrm<>'Refresh weekly review' then raise;end if;end;
 perform public.admin_finalize_reviewed_week(w,rankings);
 if public.admin_week_projection(w)->'season' is distinct from rankings->'season' then raise exception 'Season mismatch';end if;
 rankings:=public.admin_preview_week_rankings(w);
 if jsonb_array_length(rankings)<>3 or (select array_agg((v->>'total_points')::numeric order by (v->>'provisional_rank')::int) from jsonb_array_elements(rankings) v)<>array[25,20,16]::numeric[] then raise exception 'Incorrect ranks %',rankings;end if;
 perform public.admin_reopen_scoring(w,'Exercise correction before publication');
 if public.admin_week_projection(w) ? 'weekly' then raise exception 'Reopened projections visible';end if;
 perform public.admin_verify_game_scoring(w,other,'Day game reviewed again');
 perform public.admin_verify_game_scoring(w,game,'Reviewed again');
 perform public.admin_finalize_week_scores(w);
end $$;
reset role;
savepoint tie_case;
update public.entry_results set pick_points=15,bonus_points=0 where week_id=current_setting('ob_test.week')::uuid;
set local role authenticated;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; snap jsonb:=public.admin_week_release_preview(w);
begin
 if snap->>'stage' is distinct from 'approve' then raise exception 'Tie approval unavailable';end if;
 perform public.admin_confirm_week_release(w,'approve',snap,'All three tied');
 if (select count(*) from public.entry_results where week_id=w and finishing_position=1)<>3 then raise exception 'Bad three-way tie';end if;
 perform public.admin_confirm_week_release(w,'publish',public.admin_week_release_preview(w),'Three-way tie');
end $$;
rollback to tie_case;
update public.entry_results set pick_points=15,bonus_points=0 where week_id=current_setting('ob_test.week')::uuid and total_points<25;
set local role authenticated;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid;
begin
 perform public.admin_confirm_week_release(w,'approve',public.admin_week_release_preview(w),'Shared second');
 perform public.admin_confirm_week_release(w,'publish',public.admin_week_release_preview(w),'Shared second');
 if (select array_agg(finishing_position::int order by finishing_position) from public.entry_results where week_id=w) is distinct from array[1,2,2] then raise exception 'Wrong shared second';end if;
end $$;
rollback to tie_case;
set local role authenticated;
do $$
declare w uuid:=current_setting('ob_test.week')::uuid; s uuid:=current_setting('ob_test.past')::uuid; rankings jsonb; points numeric;
begin
 rankings:=public.admin_week_release_preview(w);
 if rankings->>'stage'<>'approve' or rankings->'board'<>'[]'::jsonb then raise exception 'Approval stage';end if;
 begin
  perform public.admin_confirm_week_release(w,'publish',rankings,'Skip approval');
  raise exception 'Skipped approval';
 exception when others then if sqlerrm<>'Refresh release preview' then raise;end if;end;
 perform public.admin_confirm_week_release(w,'approve',rankings,'Three entries');
 rankings:=public.admin_week_release_preview(w);
 if jsonb_array_length(public.owner_board_roster(s)) is distinct from 3 then raise exception 'Roster';end if;
 perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->0->>'id')::uuid,'North');
 perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->2->>'id')::uuid,'South');
 begin
  perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->1->>'id')::uuid,'north');
  raise exception 'Duplicate alias allowed';
 exception when unique_violation then null;end;
 begin
  perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->1->>'id')::uuid,'test@example.com');
  raise exception 'Email alias allowed';
 exception when check_violation then null;end;
 if public.regular_boards(2025)->'rows' is distinct from '[]'::jsonb then raise exception 'Unpublished data exposed';end if;
 perform set_config('ob_test.board',s::text,true);
 begin
  perform public.admin_confirm_week_release(w,'publish',rankings,'Changed alias');
  raise exception 'Stale alias accepted';
 exception when others then if sqlerrm<>'Refresh release preview' then raise;end if;end;
 rankings:=public.admin_week_release_preview(w);
 if jsonb_array_length(rankings->'board')<>4 or rankings->>'stage'<>'publish' then raise exception 'Board mismatch';end if;
 perform public.admin_confirm_week_release(w,'publish',rankings,'Synthetic publication inside rollback');
 points:=(public.admin_preview_season_standings(s)->0->>'total_points')::numeric;
 if (select array_agg((v->>'total_points')::numeric order by (v->>'total_points')::numeric desc) from jsonb_array_elements(public.admin_preview_season_standings(s)) v) is distinct from array[25,20,16]::numeric[] then raise exception 'Season totals mismatch';end if;
 if points is distinct from 25 then raise exception 'Expected 25 points, got %',points;end if;
 begin
   perform public.admin_reopen_scoring(w,'Should fail');
   raise exception 'Published week reopened';
 exception when others then if sqlerrm<>'Unpublished scored week required' then raise; end if;end;
end $$;

reset role;
savepoint qualification_test;
do $$
declare s uuid:=current_setting('ob_test.past')::uuid; w uuid:=current_setting('ob_test.week')::uuid; prior uuid; pid uuid; eid uuid; snap jsonb;
begin
 if public.admin_preview_postseason_qualification(s)->>'status' is distinct from 'insufficient_participants' then raise exception 'Unexpected initial field';end if;
 insert into public.weeks(contest_id,week_number,name,opens_at,deadline_at,status,scoring_rule_set_id,slate_date)
 select contest_id,2,'Other published week',opens_at+interval '7 days',deadline_at+interval '7 days','closed',scoring_rule_set_id,slate_date+7
 from public.weeks where id=w returning id into prior;
 if public.admin_preview_postseason_qualification(s)->>'status' is distinct from 'regular_weeks_pending' then raise exception 'Open field';end if;
 for i in 1..8 loop
  insert into public.participants(name,email) values ('Extra '||i,gen_random_uuid()::text||'@example.invalid') returning id into pid;
  insert into public.entries(week_id,participant_id,participant_name) values(prior,pid,'Extra '||i) returning id into eid;
  insert into public.entry_results(entry_id,week_id,pick_points,bonus_points,breakdown) values(eid,prior,case when i<=6 then 50+i else 10 end,0,'{}');
 end loop;
 update public.weeks set status='published' where id=prior;
 snap:=public.admin_preview_postseason_qualification(s);
 if snap->>'status' is distinct from 'cutoff_tie' or jsonb_array_length(snap->'candidates')<>11 then raise exception 'Cutoff mismatch';end if;
 begin
  perform public.admin_lock_postseason_qualification(s,snap,'Tie');
  raise exception 'Tie lock accepted';
 exception when others then if sqlerrm<>'Qualification preview changed or not ready' then raise;end if;end;
 update public.entry_results set pick_points=9 where entry_id=eid;
end $$;
set local role authenticated;
do $$
declare s uuid:=current_setting('ob_test.past')::uuid; snap jsonb:=public.admin_preview_postseason_qualification(s);
begin
 begin
  perform public.admin_lock_postseason_qualification(s,snap-'status','Changed');
  raise exception 'Changed review accepted';
 exception when others then if sqlerrm<>'Qualification preview changed or not ready' then raise;end if;end;
 perform public.admin_lock_postseason_qualification(s,snap,'Practice review');
 if public.admin_get_locked_postseason_qualification(s)->'candidates' is distinct from snap->'candidates' then raise exception 'Lock mismatch';end if;
end $$;
rollback to qualification_test;
set local role anon;
do $$
begin
 if has_function_privilege('anon','public.owner_board_roster(uuid)','execute') or has_function_privilege('anon','public.owner_set_board_alias(uuid,uuid,text)','execute') then raise exception 'Owner access';end if;
 if public.regular_boards(2025)->'rows' is distinct from (
 select jsonb_agg(jsonb_build_object('alias',a,'place',pos,'week_number',wk,'weeks',1,'points',pts,'picks',pk,'bonus',pts-pk) order by wk nulls first,pos)
 from (values ('North',1,25,20),('South',2,16,16)) v(a,pos,pts,pk) cross join (values(null::integer),(1)) w(wk)
 ) then raise exception 'Unexpected public board %',public.regular_boards(2025);end if;
 if has_function_privilege('anon','public.get_published_week_results(uuid)','execute') then raise exception 'Review public access before rerunning';end if;
end $$;
set local role authenticated;
do $$
declare results jsonb:=public.get_published_week_results(current_setting('ob_test.week')::uuid)->'results';
begin
 if jsonb_array_length(results) is distinct from 3 or results::text like '%@%' then raise exception 'Public result error';end if;
 for i in 1..3 loop
  if results->(i-1)->>'participant_name' is distinct from 'Fixture '||i or (results->(i-1)->>'total_points')::numeric is distinct from (array[25,20,16])[i] then raise exception 'Standings mismatch %',results;end if;
 end loop;
end $$;
do $$
declare s uuid:=current_setting('ob_test.board')::uuid;
begin
 perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->0->>'id')::uuid,null);
 if jsonb_array_length(public.regular_boards(2025)->'rows') is distinct from 2 or public.regular_boards(2025)#>>'{rows,0,alias}' is distinct from 'South' or public.regular_boards(2025)#>>'{rows,0,place}' is distinct from '1' then raise exception 'Removal failed';end if;
 perform public.owner_set_board_alias(s,(public.owner_board_roster(s)->2->>'id')::uuid,null);
 if public.regular_boards(2025)->'rows' is distinct from '[]'::jsonb then raise exception 'Visibility reset';end if;
end $$;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true) is not null;
do $$
begin
 if public.get_published_week_results(current_setting('ob_test.week')::uuid) is not null then raise exception 'Non-admin read of private names';end if;
 begin
  perform public.owner_board_roster(current_setting('ob_test.board')::uuid);
  raise exception 'Non-owner roster read';
 exception when insufficient_privilege then null;end;
 begin
  perform public.owner_set_board_alias(current_setting('ob_test.board')::uuid,gen_random_uuid(),'Test');
  raise exception 'Non-owner write';
 exception when insufficient_privilege then null;end;
end $$;
select 'Public privacy passed. Three verified receipts, three duplicates blocked, late entry rejected, 42 picks replayed, signed-in totals 25/20/16' as result;
rollback;
