-- Requires a development database without 2025. First run separately and wait for the two public responses.
-- select net.http_get(url:='https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=2025&seasontype=2') as ranks_id,
-- net.http_get(url:='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=2025&seasontype=3&week=1') as board_id;
-- In the same session as the test, set ob_test.ranks_id and ob_test.board_id to the returned IDs.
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

 declare j jsonb; result jsonb;
 begin
  insert into ob_private.playoff_fetch values(s,2025,current_setting('ob_test.ranks_id')::bigint,current_setting('ob_test.board_id')::bigint,clock_timestamp());
  j:=public.owner_playoff_schedule(s,false);
  if j->>'status' is distinct from 'ready' then raise exception 'Expected ready';end if;
  begin perform public.owner_approve_playoff_schedule(s,j-'requested');raise exception 'Changed accepted';
  exception when others then if sqlerrm<>'Refresh playoff schedule' then raise;end if;end;
  begin
   perform public.admin_import_schedule_game(s,'espn',j#>>'{games,5,external_id}',j#>>'{games,5,home}',j#>>'{games,5,away}',(j#>>'{games,5,kickoff}')::timestamptz+interval '1 hour');
   perform public.owner_approve_playoff_schedule(s,j);raise exception 'Conflict accepted';
  exception when others then if sqlerrm<>'Existing game conflict' then raise;end if;end;
  if exists(select from ob_private.postseason_eligible_teams where season_id=s) or exists(select from public.nfl_games where season_id=s) then raise exception 'Partial writes';end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin perform public.owner_approve_playoff_schedule(s,j);raise exception 'Non-owner';exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  result:=public.owner_approve_playoff_schedule(s,j);
  if result->>'approved' is distinct from '6' or (select string_agg(t.team,',' order by t.team) from ob_private.bye_clubs(s) t)<>'DEN,SEA' then raise exception 'Missing games or byes';end if;
  begin perform public.owner_approve_playoff_schedule(s,j);raise exception 'Replay accepted';
  exception when others then if sqlerrm<>'Refresh playoff schedule' then raise;end if;end;
 end;
end $$;
select 'Six games, 14 teams, DEN and SEA byes, changed preview and replay passed' result;
rollback;
