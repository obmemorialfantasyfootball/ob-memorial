-- Synthetic eligibility and preferences. All activity stays in this transaction.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
do $$
declare s uuid; c uuid; r uuid; owner_id uuid:=auth.uid(); pid uuid; entrants uuid[]:='{}'; team uuid; player uuid; pos text; teams uuid[]; n int; evidence uuid; ath record;
begin
 insert into public.seasons(year,name,status) values (2025,'Draft simulation','draft') returning id into s;
 c:=public.admin_create_contest(s,'regular','Synthetic rules');
 r:=public.admin_create_official_rules(c);
 perform public.admin_approve_official_rules(r);
 perform public.admin_activate_season(s);
 perform set_config('ob_test.rules',r::text,true);
 perform set_config('ob_test.season',s::text,true);
 for i in 1..10 loop
  insert into public.participants(name,email) values ('Participant '||i,'test-'||i||'-'||s||'@example.invalid') returning id into pid;
  entrants:=array_append(entrants,pid);
 end loop;
 insert into ob_private.postseason_qualification_snapshots(season_id,candidates,approved_by,reason)
 select s,jsonb_agg(jsonb_build_object('participant_id',x,'participant_name','Participant '||ord)),owner_id,'Rollback test' from unnest(entrants) with ordinality t(x,ord);
 insert into ob_private.postseason_draft_config(season_id,created_by) values(s,owner_id);
 select array_agg(id order by (rn=7),conference,rn) into teams from
 (select id,conference,row_number() over(partition by conference order by abbreviation) rn from public.nfl_teams) z where rn<=7;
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

 declare response jsonb; picks jsonb; wrong jsonb; ts timestamptz:=clock_timestamp(); cnt int;
 begin
  if public.owner_bye_rosters(s,false)->>'status' is distinct from 'schedule' then raise exception 'Incomplete schedule';end if;
  for i in 1..6 loop
   insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
   values(s,'fixture',s::text||'-wc-'||i,teams[2*i-1],teams[2*i],'2026-01-10 18:00Z') returning id into evidence;
   perform public.admin_approve_postseason_game(s,evidence,'wild_card');
  end loop;
  if (select count(*) from ob_private.bye_clubs(s))<>2 then raise exception 'Wrong byes';end if;
  response:=public.owner_bye_rosters(s,true);
  select count(*) into cnt from ob_private.bye_fetch where season_id=s;
  if response->>'status' is distinct from 'pending' or cnt<>2 then raise exception 'Expected exactly two queued club requests: %, %',response,cnt;end if;
  update ob_private.bye_fetch set requested=now()-interval '15 minutes' where season_id=s;
  for i in 13..14 loop
   insert into ob_private.bye_fetch values(s,teams[i],-i,ts,jsonb_build_array(jsonb_build_object('external_id','990000000000'||i,'name','Test Bye '||i,'position','QB'))) on conflict(season_id,team_id) do update set players=excluded.players,requested=ts;
  end loop;
  response:=public.owner_bye_rosters(s,false);
  picks:=response->'rows';
  if jsonb_array_length(picks) is distinct from 2 then raise exception 'Missing teams';end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin perform public.owner_add_bye_players(s,picks);raise exception 'Unauthorized';exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  wrong:=jsonb_set(picks,'{1,team_id}',to_jsonb(teams[1]));
  begin perform public.owner_add_bye_players(s,wrong);raise exception 'Tampered';exception when others then if sqlerrm<>'Reload bye rosters' then raise;end if;end;
  begin
   update ob_private.bye_fetch set requested=now()-interval '11 minutes' where season_id=s;
   perform public.owner_add_bye_players(s,picks);raise exception 'Stale';
  exception when others then if sqlerrm<>'Reload bye rosters' then raise;end if;end;
  select count(*) into cnt from public.nfl_game_rosters;
  perform public.owner_add_bye_players(s,picks);
  if (select count(*) from public.nfl_game_rosters)<>cnt or (select count(*) from ob_private.bye_evidence where season_id=s)<>2 then raise exception 'Evidence error';end if;
  if public.owner_ranking_plan(s)#>>'{positions,QB,verified}' is distinct from '12' then raise exception 'Wrong readiness';end if;
  if (select count(*) from jsonb_array_elements(public.admin_list_postseason_candidates(s)) x where x->>'name' like 'Test Bye%' and x->>'verified'='true')<>2 then raise exception 'Review mismatch';end if;
  begin perform public.owner_add_bye_players(s,picks);raise exception 'Replay';exception when others then if sqlerrm<>'Reload bye rosters' then raise;end if;end;
  begin
   delete from ob_private.bye_evidence where season_id=s;
   perform public.admin_lock_postseason_pool(s,'Failed check');raise exception 'Invalid lock';
  exception when others then if sqlerrm<>'Unverified pool candidate' then raise;end if;end;
  perform public.admin_lock_postseason_pool(s,'Bye rehearsal');
  if public.owner_bye_rosters(s,false)->>'status' is distinct from 'locked' then raise exception 'Unlocked';end if;
 end;
end $$;
select 'Two byes, separate evidence, no game assignments, owner checks, stale checks and lock passed' result;
rollback;
