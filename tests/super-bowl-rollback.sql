-- Derived from draft-rollback.sql. Run only as a complete rollback in an isolated test window.
-- Simulates the historical clock transactionally, and forces a ten-way tie before publication.
-- Synthetic eligibility and preferences. All activity stays in this transaction.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
do $$
declare s uuid; c uuid; r uuid; owner_id uuid:=auth.uid(); pid uuid; entrants uuid[]:='{}'; team uuid; player uuid; pos text; teams uuid[]; n int; evidence uuid; ath record;
begin
 insert into public.seasons(year,name,status) values (2025,'Draft simulation','draft') returning id into s;
 c:=public.admin_create_contest(s,'regular','Synthetic rules');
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
 perform public.admin_activate_season(s);
 perform set_config('ob_test.rules',r::text,true);
 perform set_config('ob_test.season',s::text,true);
 for i in 1..10 loop
  insert into public.participants(name,email) values ('Participant '||i,'test-'||i||'-'||s||'@example.invalid') returning id into pid;
  entrants:=array_append(entrants,pid);
 end loop;
 insert into ob_private.postseason_qualification_snapshots(season_id,candidates,approved_by,reason)
 select s,jsonb_agg(jsonb_build_object('participant_id',x,'participant_name','Participant '||ord,'provisional_rank',ord)),owner_id,'Rollback test' from unnest(entrants) with ordinality t(x,ord);
 insert into ob_private.postseason_draft_config(season_id,created_by) values(s,owner_id);
 select array_agg(id order by abbreviation) into teams from public.nfl_teams;
 for i in 1..14 loop
  insert into ob_private.postseason_eligible_teams(season_id,team_id,approved_by) values(s,teams[i],owner_id);
 end loop;
 foreach pos in array array['QB','RB','WR','TE','K','DST'] loop
  n:=case pos when 'WR' then 30 when 'RB' then 20 else 10 end;
  for i in 1..n loop
   team:=teams[(i-1)%14+1];player:=null;
   if pos<>'DST' then
    insert into public.nfl_players(external_source,external_player_id,name,position) values('fixture',s::text||pos||i,'Sample '||pos||i,pos) returning id into player;
   end if;
   insert into ob_private.postseason_pool(season_id,player_id,team_id,position) values(s,player,team,pos);
  end loop;
 end loop;
 begin
  perform public.admin_lock_postseason_pool(s,'Before evidence');
  raise exception 'Unverified pool accepted';
 exception when others then if sqlerrm<>'Unverified pool candidate' then raise;end if;end;
 for i in 1..7 loop
  insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
  values(s,'fixture',s::text||'-evidence-'||i,teams[2*i-1],teams[2*i],'2025-12-28 18:00Z') returning id into evidence;
  for ath in select id,player_id,team_id from ob_private.postseason_pool where season_id=s and player_id is not null and team_id in (teams[2*i-1],teams[2*i]) loop
   insert into public.nfl_game_rosters(game_id,player_id,team_id) values(evidence,ath.player_id,ath.team_id);
   perform public.admin_verify_postseason_candidate(s,ath.id,evidence);
  end loop;
 end loop;
 -- Rebuild the verified fixture via the owner bulk path. Keep one player to test skips.
 delete from ob_private.postseason_pool where season_id=s and player_id is distinct from
  (select player_id from ob_private.postseason_pool where season_id=s and player_id is not null order by player_id limit 1);
 declare opts jsonb; chosen jsonb; first_row jsonb; receipt jsonb; old_actor text:=auth.uid()::text;
 begin
  opts:=public.owner_pool_options(s);
  if jsonb_array_length(opts->'rows')<>94 or (select count(*) from jsonb_array_elements(opts->'rows') x where x->>'state'='existing')<>1 then raise exception 'Expected 80 players and 14 defenses';end if;
  select jsonb_agg(x order by x->>'name') into chosen from jsonb_array_elements(opts->'rows') x
    where x->>'state'='available' and (x->>'position'<>'DST' or (x->>'team_id')::uuid=any(teams[1:10]));
  select x into strict first_row from jsonb_array_elements(chosen) x where x->>'position'='QB' limit 1;
  -- A newer roster on a non-playoff team must revoke the previous option.
  begin
   insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
    values(s,'fixture',s::text||'-trade',teams[15],teams[16],'2025-12-29 18:00Z') returning id into evidence;
   insert into public.nfl_game_rosters(game_id,player_id,team_id) values(evidence,(first_row->>'player_id')::uuid,teams[15]);
   perform public.owner_add_pool_batch(s,chosen);raise exception 'Outdated roster accepted';
  exception when others then if sqlerrm<>'Reload playoff rosters' then raise;end if;end;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin perform public.owner_pool_options(s);raise exception 'Unauthorized read';exception when insufficient_privilege then null;end;
  begin perform public.owner_add_pool_batch(s,chosen);raise exception 'Unauthorized add';exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',old_actor,true);
  begin perform public.owner_add_pool_batch(s,chosen||jsonb_build_array(first_row));raise exception 'Duplicate accepted';
  exception when others then if sqlerrm<>'Invalid selection' then raise;end if;end;
  begin perform public.owner_add_pool_batch(s,chosen||jsonb_build_array(first_row||jsonb_build_object('team_id',teams[15])));raise exception 'Wrong team accepted';
  exception when others then if sqlerrm<>'Reload playoff rosters' then raise;end if;end;
  if (select count(*) from ob_private.postseason_pool where season_id=s)<>1 then raise exception 'Partial import';end if;
  receipt:=public.owner_add_pool_batch(s,chosen);
  if receipt is distinct from '{"added":89,"players":79,"defenses":10}'::jsonb then raise exception 'Unexpected counts';end if;
  begin perform public.owner_add_pool_batch(s,chosen);raise exception 'Replay accepted';
  exception when others then if sqlerrm<>'Reload playoff rosters' then raise;end if;end;
  perform public.admin_lock_postseason_pool(s,'Reviewed eligibility');
  if public.owner_pool_options(s)->>'status' is distinct from 'locked' then raise exception 'Pool open';end if;
  begin perform public.owner_add_pool_batch(s,chosen);raise exception 'Locked write';
  exception when others then if sqlerrm<>'Reload playoff rosters' then raise;end if;end;
 end;
 perform public.owner_update_ranking_plan(s,0,now()+interval '1 hour',now()+interval '2 hours',false);
 begin
  perform public.owner_update_ranking_plan(s,1,now()+interval '1 hour',now()+interval '3 hours',true);
  raise exception 'Changed deadline accepted';
 exception when others then if sqlerrm<>'Saved dates and locked pool required' then raise;end if;end;
 if public.owner_update_ranking_plan(s,1,now()+interval '1 hour',now()+interval '2 hours',true)->>'scheduled' is distinct from 'true' then raise exception 'Missing schedule';end if;
 begin
  perform public.owner_update_ranking_plan(s,1,now()+interval '1 hour',now()+interval '2 hours',true);
  raise exception 'Repeat schedule accepted';
 exception when others then if sqlerrm<>'Unavailable or scheduled' then raise;end if;end;
 -- Advance the synthetic fixture into its open window for submission tests.
 update ob_private.postseason_preference_windows set opens_at=now()-interval '2 hours',deadline_at=now()+interval '1 hour' where season_id=s;
 begin
  perform public.admin_approve_postseason_draft_order(s,entrants,'snake','Should fail');
  raise exception 'Snake allowed';
 exception when others then if sqlerrm<>'Use fixed rounds in regular season standings order' then raise;end if;end;
 begin
  perform public.admin_approve_postseason_draft_order(s,array(select x from unnest(entrants) with ordinality t(x,i) order by i desc),'fixed','Should fail');
  raise exception 'Reversed allowed';
 exception when others then if sqlerrm<>'Use fixed rounds in regular season standings order' then raise;end if;end;
 perform public.admin_approve_postseason_draft_order(s,entrants,'fixed','Fixed order from original playoff letter');
end $$;
savepoint group_test;
set local role authenticated;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; j jsonb:=public.owner_draft_group(s); ids uuid[]; who text:=auth.uid()::text;
begin
 select array_agg((p->>'participant_id')::uuid order by (p->>'draft_slot')::integer) into ids from jsonb_array_elements(j->'people') p;
 if j->>'gate' is distinct from 'ready' or j->>'available' is distinct from '10' or j->>'mode' is distinct from 'fixed'
  or j::text like '%test-%' or j::text like '%token_hash%' then raise exception 'Group preview';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.owner_queue_draft_group(s,j,ids);raise exception 'Unauthorized';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',who,true);
 begin perform public.owner_queue_draft_group(s,j,array[ids[1],ids[1]]);raise exception 'Duplicate';exception when others then if sqlerrm<>'Invalid selection' then raise;end if;end;
 begin perform public.owner_queue_draft_group(s,j,array[ids[1],gen_random_uuid()]);raise exception 'Outside';exception when others then if sqlerrm<>'Refresh invitation review' then raise;end if;end;
 begin perform public.owner_queue_draft_group(s,j-'mode',ids);raise exception 'Stale';exception when others then if sqlerrm<>'Refresh invitation review' then raise;end if;end;
 if public.owner_queue_draft_group(s,j,ids[1:3])<>3 then raise exception 'First group';end if;
 begin perform public.owner_queue_draft_group(s,j,ids);raise exception 'Replay';exception when others then if sqlerrm<>'Refresh invitation review' then raise;end if;end;
 j:=public.owner_draft_group(s);
 if j->>'available' is distinct from '7' then raise exception 'Invalid remaining';end if;
 begin perform public.owner_queue_draft_group(s,j,ids);raise exception 'Existing';exception when others then if sqlerrm<>'Refresh invitation review' then raise;end if;end;
 if public.owner_queue_draft_group(s,j,ids[4:10])<>7 then raise exception 'Second group';end if;
 if public.owner_draft_group(s)->>'gate' is distinct from 'none' then raise exception 'Unexpected recipients';end if;
end $$;
set local role service_role;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; j jsonb;
begin
 for i in 1..10 loop
  j:=public.ob_claim_draft_invite(lpad(i::text,64,'0'),s,now()-interval '1 minute');
  if j->>'email' not like '%@example.invalid' or j->>'delivery_id' is null then raise exception 'Bad invitation';end if;
 end loop;
 if public.ob_claim_draft_invite(repeat('b',64),s,now()-interval '1 minute') is not null then raise exception 'Extra invitation';end if;
end $$;
rollback to group_test;
savepoint invitation_through_receipt;
set local role authenticated;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; j jsonb:=public.owner_draft_group(s);
begin
 if public.owner_queue_draft_group(s,j,array[(j->'people'->0->>'participant_id')::uuid])<>1 then raise exception 'Queue failed';end if;
end $$;
set local role service_role;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; h text:=repeat('c',64); start_time timestamptz:=now()-interval '1 minute';
 invite jsonb; f jsonb; prefs jsonb; confirmation uuid; mail jsonb;
begin
 invite:=public.ob_claim_draft_invite(h,s,start_time);
 if invite->>'email' is null or invite->>'email' not like '%@example.invalid' then raise exception 'Unexpected recipient';end if;
 perform public.finish_postseason_invitation((invite->>'delivery_id')::uuid,'accepted','synthetic-only');
 f:=public.get_private_postseason_form(s,h);
 if f->>'status' is distinct from 'open' or jsonb_array_length(f->'candidates')<>90 then raise exception 'Missing choices';end if;
 select jsonb_object_agg(pos,ids) into prefs from (select x->>'position' pos,jsonb_agg(x->>'id' order by x->>'id' desc) ids from jsonb_array_elements(f->'candidates') x group by 1) q;
 confirmation:=public.submit_postseason_ranked_preferences(s,h,prefs,'["WR","QB","RB","WR","RB","TE","WR","K","DST"]'::jsonb);
 mail:=public.ob_claim_draft_receipt(s,start_time);
 if confirmation is null or mail->>'receipt' is distinct from confirmation::text or mail->>'email' is distinct from invite->>'email'
  or public.get_private_postseason_form(s,h)->>'confirmation_id' is distinct from confirmation::text then raise exception 'Receipt mismatch';end if;
 if public.ob_finish_draft_receipt((mail->>'id')::uuid,'accepted') is distinct from true or public.ob_claim_draft_receipt(s,start_time) is not null then raise exception 'Duplicate receipt';end if;
end $$;
rollback to invitation_through_receipt;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; entrants uuid[];
begin
 select participant_order into entrants from ob_private.postseason_draft_policies where season_id=s;
 for i in 1..10 loop
  perform public.admin_issue_postseason_invitation(s,entrants[i],lpad(i::text,64,'0'),now()+interval '30 minutes');
 end loop;
end $$;
savepoint delivery_test;
set local role authenticated;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; j jsonb:=public.admin_draft_communications(s); pid uuid:=(j->'people'->0->>'participant_id')::uuid;
begin
 if j->>'window' is distinct from 'Open' or jsonb_array_length(j->'people')<>10 then raise exception 'Missing invitations';end if;
 perform public.admin_queue_postseason_invitation(s,pid);
 if public.admin_draft_communications(s)->'people'->0->>'status' is distinct from 'pending' then raise exception 'Missing pending state';end if;
 begin
  perform public.admin_issue_postseason_invitation(s,pid,repeat('e',64),now()+interval '1 hour');
  raise exception 'Rotated pending invitation';
 exception when others then if sqlerrm<>'Review existing delivery before replacing invitation' then raise;end if;end;
end $$;
set local role service_role;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; j jsonb;
begin
 if public.ob_claim_draft_invite(repeat('a',64),s,now()+interval '1 hour') is not null then raise exception 'Old invite';end if;
 j:=public.ob_claim_draft_invite(repeat('a',64),s,now()-interval '1 minute');
 if j->>'season_id' is distinct from s::text or public.ob_claim_draft_invite(repeat('b',64),s,now()-interval '1 minute') is not null then raise exception 'Invite claim';end if;
 perform public.finish_postseason_invitation((j->>'delivery_id')::uuid,'uncertain',null);
end $$;
rollback to delivery_test;

savepoint expiration_test;
update ob_private.postseason_invitations set issued_at=now()-interval '1 hour',expires_at=now()-interval '1 minute'
 where season_id=current_setting('ob_test.season')::uuid and token_hash=decode(lpad('1',64,'0'),'hex');
set local role service_role;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; h text; prefs jsonb; f jsonb;
begin
 f:=public.get_private_postseason_form(s,lpad('2',64,'0'));
 if f->>'status' is distinct from 'open' then raise exception 'Missing control';end if;
 select jsonb_object_agg(pos,ids) into prefs from (select x->>'position' pos,jsonb_agg(x->>'id' order by x->>'name',x->>'team') ids from jsonb_array_elements(f->'candidates') x group by 1) q;
 foreach h in array array[lpad('1',64,'0'),repeat('e',64),'invalid',null::text] loop
  if public.get_private_postseason_form(s,h) is not null then raise exception 'Invalid form access';end if;
  begin
   perform public.submit_postseason_ranked_preferences(s,h,prefs,'["QB","RB","WR","TE","RB","WR","WR","K","DST"]'::jsonb);
   raise exception 'Invalid submission accepted';
  exception when insufficient_privilege then if sqlerrm<>'Invalid invitation' then raise;end if;end;
 end loop;
end $$;
rollback to expiration_test;
set local role service_role;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; h text; f jsonb; prefs jsonb; receipt uuid;
begin
 if public.get_private_postseason_form(s,repeat('e',64)) is not null then raise exception 'Unknown token accepted';end if;
 for i in 1..10 loop
  h:=lpad(i::text,64,'0');f:=public.get_private_postseason_form(s,h);
  if (f->>'status') is distinct from 'open' or jsonb_array_length(f->'candidates')<>90 then raise exception 'Form unavailable'; end if;
  select jsonb_object_agg(pos,ids) into prefs from (select x->>'position' pos,jsonb_agg(x->>'id' order by x->>'id') ids from jsonb_array_elements(f->'candidates') x group by 1) q;
  receipt:=public.submit_postseason_ranked_preferences(s,h,prefs,'["QB","RB","WR","TE","RB","WR","WR","K","DST"]'::jsonb);
  if receipt is null or (public.get_private_postseason_form(s,h)->>'confirmation_id')::uuid is distinct from receipt then raise exception 'Missing receipt';end if;
 end loop;
end $$;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; j jsonb;
begin
 if public.ob_claim_draft_receipt(s,now()+interval '1 minute') is not null then raise exception 'Old receipt';end if;
 for i in 1..10 loop
  j:=public.ob_claim_draft_receipt(s,now()-interval '1 minute');
  if j->>'receipt' is null or j->>'email' not like '%@example.invalid' or not public.ob_finish_draft_receipt((j->>'id')::uuid,case when i=1 then 'uncertain' else 'accepted' end) then raise exception 'Missing receipt';end if;
  if public.ob_finish_draft_receipt((j->>'id')::uuid,'accepted') then raise exception 'Duplicate finish';end if;
 end loop;
 if public.ob_claim_draft_receipt(s,now()-interval '1 minute') is not null then raise exception 'Duplicate claim';end if;
end $$;
reset role;
update ob_private.postseason_preference_windows set deadline_at=now()-interval '1 minute' where season_id=current_setting('ob_test.season')::uuid;
set local role authenticated;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; j jsonb;
begin
 perform public.admin_close_postseason_preferences(s);
 j:=public.admin_draft_communications(s);
 if (select count(*) from jsonb_array_elements(j->'people') x where x->>'receipt_status'='accepted')<>9 or (select count(*) from jsonb_array_elements(j->'people') x where x->>'receipt_status'='uncertain')<>1 then raise exception 'Wrong receipt outcomes';end if;
 if j->>'window' is distinct from 'Closed' or (select count(*) from jsonb_array_elements(j->'people') x where x->>'submitted'='true' and x->>'submitted_at' is not null)<>10
 or j::text ~ 'token_hash|confirmation_id|@|roster_priorities|preferences' then raise exception 'Status mismatch';end if;
 begin
  perform public.admin_issue_postseason_invitation(s,(j->'people'->0->>'participant_id')::uuid,repeat('e',64),now()+interval '1 hour');
  raise exception 'Receipt link rotated';
 exception when others then if sqlerrm<>'Rankings already submitted' then raise;end if;end;
 j:=public.admin_simulate_postseason_draft(s);
 if j->>'assigned_count' is distinct from '90' or (select count(distinct x->>'candidate_id') from jsonb_array_elements(j->'picks') x)<>90 then raise exception 'Draft incomplete';end if;
 if exists(select from generate_series(10,89) i where j->'picks'->i->>'participant_id' is distinct from j->'picks'->(i%10)->>'participant_id') then raise exception 'Wrong fixed order';end if;
 begin
  perform public.admin_approve_postseason_draft(s,j-'picks','Changed allocation');
  raise exception 'Changed allocation accepted';
 exception when others then if sqlerrm<>'Simulation changed; review again' then raise;end if;end;
 perform public.admin_approve_postseason_draft(s,j,'Reviewed synthetic allocation');
 perform public.admin_materialize_postseason_rosters(s);
 if public.postseason_boards(2025)->>'year' is not null then raise exception 'Draft visible before roster release';end if;
 perform public.admin_publish_postseason_rosters(s);
end $$;
set local role anon;
do $$
declare j jsonb:=public.get_published_postseason_rosters(current_setting('ob_test.season')::uuid);
begin
 if public.postseason_boards(2025)->'rosters' is distinct from j or public.postseason_boards(2025)->>'standings' is not null then raise exception 'Roster-only release failed';end if;
 if coalesce(jsonb_array_length(j),0)<>10 or j::text like '%@%' or j::text like '%token_hash%' or j::text like '%participant_id%' then raise exception 'Public roster privacy or availability';end if;
end $$;
reset role;
-- Synthetic bracket. Home team wins every game. Original OB yardage rates.
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; a uuid[]; g uuid;
 home integer[]:=array[1,3,5,7,9,11,1,5,9,11,1,9,1];
 away integer[]:=array[2,4,6,8,10,12,3,7,13,14,5,11,9];
 rnd text; c uuid; r uuid;
begin
 r:=current_setting('ob_test.rules')::uuid;
 perform public.admin_approve_postseason_event_rules(s,r,'Test only');
 perform public.admin_approve_postseason_yardage_policy(s,20,10,10,'fractional','Original OB playoff letter');
 select array_agg(id order by abbreviation) into a from public.nfl_teams;
 for i in 1..13 loop
  rnd:=case when i<=6 then 'wild_card' when i<=10 then 'divisional' when i<=12 then 'conference' else 'super_bowl' end;
  insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
   values(s,'fixture',s::text||i,a[home[i]],a[away[i]],'2026-01-05 18:00:00+00'::timestamptz+i*interval '2 day') returning id into g;
  perform public.admin_approve_postseason_game(s,g,rnd);
  insert into public.nfl_game_rosters(game_id,player_id,team_id)
   select g,player_id,team_id from ob_private.postseason_pool where season_id=s and player_id is not null and team_id in (a[home[i]],a[away[i]]);
 end loop;
end $$;
savepoint letter_example;
set local role authenticated;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; g uuid; home uuid; qb uuid; wr uuid; yards jsonb; events jsonb; points jsonb;
begin
 select id,home_team_id into strict g,home from public.nfl_games where season_id=s and external_game_id=s::text||'1';
 select r.player_id into strict qb from public.nfl_game_rosters r join public.nfl_players p on p.id=r.player_id where r.game_id=g and r.team_id=home and p.position='QB' limit 1;
 select r.player_id into strict wr from public.nfl_game_rosters r join public.nfl_players p on p.id=r.player_id where r.game_id=g and r.team_id=home and p.position='WR' limit 1;
 select jsonb_agg(jsonb_build_object('player_id',player_id,'passing',case when player_id=qb then 242 else 0 end,'rushing',case when player_id=qb then 32 else 0 end,'receiving',case when player_id=wr then 15 else 0 end)) into yards from public.nfl_game_rosters where game_id=g;
 select jsonb_agg(jsonb_build_object('external_id',e,'team_id',home,'player_id',pid,'event_type',e,'distance_yards',dist)) into events from (values ('passing_td',qb,15),('receiving_td',wr,15),('rushing_td',qb,1),('shutout',null::uuid,null::int)) v(e,pid,dist);
 perform public.admin_import_reviewed_postseason_scoring(s,g,'fixture',12,0,yards,events,'Original QB scoring example');
 points:=public.admin_preview_postseason_game_points(s,g);
 if not exists(select from jsonb_array_elements(points->'players') x where (x->>'player_id')::uuid=qb and (x->>'yardage_points')::numeric=15.3 and (x->>'event_points')::numeric=14 and (x->>'total')::numeric=29.3) then raise exception 'QB example failed';end if;
 if not exists(select from jsonb_array_elements(points->'players') x where (x->>'player_id')::uuid=wr and (x->>'total')::numeric=11.5) then raise exception 'Receiver scoring failed';end if;
end $$;
rollback to letter_example;
reset role;
do $$
declare s uuid:=current_setting('ob_test.season')::uuid; athlete uuid; old_stats jsonb; revised jsonb; match record; yards jsonb; events jsonb; j jsonb; n integer:=0;
begin
 for match in select id,home_team_id from public.nfl_games where season_id=s and external_game_id not like '%-evidence-%' order by kickoff_at loop
  n:=n+1;
  if n=1 and public.owner_sb_links(s)->>'state' is distinct from 'waiting' then raise exception 'Opened early';end if;
  if n=13 then
   -- Simulate the historical pregame clock inside this rollback only.
   execute replace(pg_get_functiondef('ob_private.sb_match(uuid)'::regprocedure),'clock_timestamp()',quote_literal('2026-01-31 17:00+00')||'::timestamptz');
   execute replace(pg_get_functiondef('public.sb_prediction(uuid,text,integer,integer)'::regprocedure),'clock_timestamp()',quote_literal('2026-01-31 17:00+00')||'::timestamptz');
   j:=public.owner_sb_links(s);
   if j->>'state' is distinct from 'open' then raise exception 'Not open %',j->>'state';end if;
   perform public.owner_sb_links(s,match.id,(j->'people'->0->>'id')::uuid,repeat('b',64));
   for k in 1..5 loop
    perform public.owner_sb_links(s,match.id,(j->'people'->(k-1)->>'id')::uuid,lpad(k::text,64,'a'));
    if public.sb_prediction(s,repeat('b',64)) is not null then raise exception 'Old link active';end if;
    if k=5 then exit;end if;
    if public.sb_prediction(s,lpad(k::text,64,'a'),case when k=1 then 4 else 3 end,case when k=2 then 3 else 2 end)->>'status' is distinct from 'saved' then raise exception 'Save failed';end if;
    if public.sb_prediction(s,lpad(k::text,64,'a'),1,1)->>'status' is distinct from 'submitted' then raise exception 'Replay failed';end if;
   end loop;
   execute replace(pg_get_functiondef('ob_private.sb_match(uuid)'::regprocedure),'17:00+00','18:00+00');
   execute replace(pg_get_functiondef('public.sb_prediction(uuid,text,integer,integer)'::regprocedure),'17:00+00','18:00+00');
   if public.sb_prediction(s,lpad('5',64,'a'),1,1)->>'status' is distinct from 'closed' then raise exception 'Late submission';end if;
  end if;
  select jsonb_agg(jsonb_build_object('player_id',player_id,'passing',20,'rushing',10,'receiving',10)) into yards from public.nfl_game_rosters where game_id=match.id;
  select jsonb_agg(jsonb_build_object('external_id',e,'event_type',e,'team_id',match.home_team_id)) into events from unnest(array['safety','shutout']) e;
  perform public.admin_import_reviewed_postseason_scoring(s,match.id,'fixture',2,0,yards,events,'Synthetic review');
  j:=public.admin_preview_postseason_game_points(s,match.id);
  perform public.admin_approve_postseason_game_points(s,match.id,j,'Synthetic approval');
  if n=1 then
   -- Reopen one game, correct one player, then reject both stale edits and stale approvals.
   if jsonb_array_length(j->'players')=0 or exists(select from jsonb_array_elements(j->'players') x join public.nfl_players pl on pl.id=(x->>'player_id')::uuid where (x->>'total')::numeric is distinct from case when pl.position='K' then 0 else 3 end) then raise exception 'Expected three yardage points';end if;
   select (x->>'player_id')::uuid into strict athlete from jsonb_array_elements(j->'players') x join public.nfl_players pl on pl.id=(x->>'player_id')::uuid where (x->>'total')::numeric=3 and pl.position='QB' order by pl.name limit 1;
   old_stats:=public.admin_get_postseason_yardage_record(s,match.id,athlete);
   begin
    perform public.admin_correct_postseason_yardage(s,match.id,athlete,old_stats,40,15,10,'fixture','Attempt before reopening');
    raise exception 'Approved game changed without reopening';
   exception when others then if sqlerrm<>'Approved postseason game locked' then raise;end if;end;
   begin
    perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
    perform public.admin_reopen_postseason_game(s,match.id,j,'Unauthorized');
    raise exception 'Unauthorized reopen';
   exception when insufficient_privilege then null;end;
   begin
    perform public.admin_reopen_postseason_game(s,match.id,'{}','Old preview');
    raise exception 'Reopened from stale preview';
   exception when others then if sqlerrm<>'Approved snapshot changed' then raise;end if;end;
   perform public.admin_reopen_postseason_game(s,match.id,j,'Practice yardage review');
   perform public.admin_correct_postseason_yardage(s,match.id,athlete,old_stats,40,15,10,'fixture','Practice correction');
   begin
    perform public.admin_correct_postseason_yardage(s,match.id,athlete,old_stats,20,10,10,'fixture','Stale edit');
    raise exception 'Stale correction accepted';
   exception when others then if sqlerrm<>'Statistics changed or missing' then raise;end if;end;
   begin
    perform public.admin_approve_postseason_game_points(s,match.id,j,'Old preview');
    raise exception 'Approved from stale preview';
   exception when others then if sqlerrm<>'Preview changed' then raise;end if;end;
   revised:=public.admin_preview_postseason_game_points(s,match.id);
   if revised is distinct from jsonb_set(j,'{players}',(select jsonb_agg(case when (x->>'player_id')::uuid=athlete then x||'{"yardage_points":4.5,"total":4.5}'::jsonb else x end order by ord) from jsonb_array_elements(j->'players') with ordinality a(x,ord))) then raise exception 'Incorrect point change';end if;
   perform public.admin_approve_postseason_game_points(s,match.id,revised,'Corrected game');
   j:=public.admin_preview_postseason_standings(s);
   perform public.admin_publish_postseason_standings(s,j,'Intermediate test');
   if public.postseason_boards(2025)#>>'{standings,approved_games}' is distinct from '1' or jsonb_array_length(public.postseason_boards(2025)->'games') is distinct from 1 or public.postseason_boards(2025)->>'championship' is not null then raise exception 'Intermediate release failed';end if;
   begin
    perform public.admin_publish_postseason_championship(s,j,'Too early');
    raise exception 'Early championship accepted';
   exception when others then if sqlerrm<>'Complete final schedule required' then raise;end if;end;
  end if;
 end loop;
 update ob_private.postseason_game_results set points='{"players":[],"defenses":[]}' where season_id=s;
 j:=public.admin_preview_postseason_standings(s);
 if (select array_agg(array_position(dp.participant_order,(x->>'participant_id')::uuid) order by (x->>'provisional_rank')::int) from jsonb_array_elements(j->'standings') x cross join ob_private.postseason_draft_policies dp where season_id=s) is distinct from array[3,4,2,1,5,6,7,8,9,10] then raise exception 'Wrong ranks';end if;
 begin
  perform public.admin_publish_postseason_championship(s,j,'Stale game snapshot');
  raise exception 'Stale standings allowed';
 exception when others then if sqlerrm<>'Publish current standings and all 13 games before the championship' then raise; end if;end;
 perform public.admin_publish_postseason_standings(s,j,'Final standings before title');
 perform public.admin_publish_postseason_championship(s,j,'Final test only');
 begin
  perform public.admin_reopen_postseason_game(s,match.id,public.admin_preview_postseason_game_points(s,match.id),'Late edit');
  raise exception 'Published championship reopened';
 exception when others then if sqlerrm<>'Published championship locked' then raise;end if;end;
end $$;
set local role anon;
do $$
declare j jsonb:=public.get_published_postseason_championship(current_setting('ob_test.season')::uuid);
begin
 if public.postseason_boards(2025)->'championship' is distinct from j or public.postseason_boards(2025)::text ~* 'guess_total|guess_margin|link_hash|participant_id|token_hash|email|@|player_id|season_id' or public.postseason_boards(1900)->>'rosters' is not null then raise exception 'Public snapshot mismatch';end if;
 if coalesce(jsonb_array_length(public.get_published_postseason_games(current_setting('ob_test.season')::uuid)),0)<>13 or coalesce(jsonb_array_length(j),0)<>10 or j::text like '%@%' or j::text like '%participant_id%' then raise exception 'Unsafe or missing championship';end if;
end $$;
select 'Ten-way tie, rotated link, kickoff, replay, seed enforcement, 29.3 QB, ten receipts, 90 fixed picks, rosters, 13 game approvals, corrected yardage, championship lock, intermediate and championship results passed' as result;
rollback;
