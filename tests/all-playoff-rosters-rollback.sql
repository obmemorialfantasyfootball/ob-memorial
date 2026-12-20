-- Synthetic eligibility and preferences. All activity stays in this transaction.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
do $$
declare s uuid; c uuid; r uuid; owner_id uuid:=auth.uid(); pid uuid; entrants uuid[]:='{}'; team uuid; player uuid; pos text; teams uuid[]; n int; evidence uuid; ath record;
begin
 insert into public.seasons(year,name,status) values (2095,'Playoff fetch test','draft') returning id into s;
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
 select array_agg(id order by abbreviation) into teams from public.nfl_teams;
 for i in 1..14 loop
  insert into ob_private.postseason_eligible_teams(season_id,team_id,approved_by) values(s,teams[i],owner_id);
 end loop;

 declare options jsonb; payload jsonb; chosen jsonb; result jsonb; changed uuid;
 begin
  for i in 1..6 loop
   insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
    values(s,'fixture',s::text||i,teams[i*2-1],teams[i*2],'2096-01-07 18:00Z') returning id into changed;
  end loop;
  select jsonb_agg(jsonb_build_object('team',abbreviation,'name','Sample '||i,'position','WR','external_id',(990000000000+i)::text) order by i)
   into payload from unnest(teams[1:14]) with ordinality a(t,i) join public.nfl_teams on id=t;
  options:=public.owner_playoff_rosters(s,payload||jsonb_build_array(payload->0));
  if (select count(*) from jsonb_array_elements(options->'rows') x where x->>'state'='duplicate')<>2 then raise exception 'Duplicate not flagged';end if;
  options:=public.owner_playoff_rosters(s,payload);
  if (select count(*) from jsonb_array_elements(options->'rows') x where x->>'state'='missing')<>2 then raise exception 'Missing game';end if;
  select jsonb_agg(x) into chosen from jsonb_array_elements(options->'rows') x where x->>'state'='available';
  begin
   update public.nfl_games set kickoff_at=kickoff_at+interval '1 hour' where id=changed;
   perform public.owner_confirm_playoff_rosters(s,2095,chosen);raise exception 'Stale accepted';
  exception when others then if sqlerrm<>'Refresh playoff rosters' then raise;end if;end;
  begin
   perform public.owner_confirm_playoff_rosters(s,2094,chosen);raise exception 'Wrong season accepted';
  exception when others then if sqlerrm<>'Review season' then raise;end if;end;
  -- Existing game evidence is reused, including for a club with no upcoming game.
  insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
   values(s,'fixture',s::text||'-previous',teams[13],teams[15],'2095-12-10 18:00Z') returning id into evidence;
  player:=(public.admin_import_nfl_player('espn',payload->12->>'external_id',payload->12->>'name','WR')->>'player_id')::uuid;
  perform public.admin_import_game_roster(evidence,player,teams[13]);
  options:=public.owner_playoff_rosters(s,payload);
  if not exists(select from jsonb_array_elements(options->'rows') x where x->>'player_id'=player::text and x->>'state'='available' and x->>'assign'='false') then raise exception 'Saved evidence missing';end if;
  select jsonb_agg(x) into chosen from jsonb_array_elements(options->'rows') x where x->>'state'='available';
  result:=public.owner_confirm_playoff_rosters(s,2095,chosen);
  if result is distinct from '{"added":27,"players":13,"defenses":14,"assigned":12}'::jsonb then raise exception 'Count mismatch';end if;
  if (select count(*) from ob_private.postseason_pool where season_id=s and evidence_game_id is not null)<>13 then raise exception 'Evidence missing';end if;
  begin
   perform public.owner_confirm_playoff_rosters(s,2095,chosen);raise exception 'Repeat accepted';
  exception when others then if sqlerrm<>'Refresh playoff rosters' then raise;end if;end;
 end;
end $$;
select '14 teams, 2 missing games, 1 saved roster, 12 assignments, 14 defenses and stale checks passed' result;
rollback;
