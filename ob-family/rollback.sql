-- Execute only as one transaction. No participant privileges are granted.
begin;
set local statement_timeout='10s';
set local lock_timeout='2s';
do $$
declare
 s uuid; actor uuid; teams uuid[]; player uuid; pos text; t uuid; g uuid;
 q uuid; first_q uuid; opts jsonb; a jsonb; b jsonb; pool jsonb; pref jsonb; payload jsonb;
 keys text[]:='{}'; seen int; n int; snap jsonb;
begin
 select user_id into strict actor from public.admin_users where active and role='owner';
 perform set_config('request.jwt.claim.sub',actor::text,true);
 insert into public.seasons(year,name,status) values(2027,'Family rollback rehearsal','draft') returning id into s;
 insert into ob_private.postseason_qualification_snapshots(season_id,candidates,approved_by,reason)
 select s,jsonb_agg(jsonb_build_object('participant_id',gen_random_uuid(),'participant_name','Sample '||i,'provisional_rank',i)),actor,'Rollback only' from generate_series(1,10) i;
 insert into ob_private.postseason_draft_config(season_id,created_by) values(s,actor);
 select array_agg(id order by abbreviation) into teams from public.nfl_teams;
 for i in 1..14 loop
  insert into ob_private.postseason_eligible_teams(season_id,team_id,approved_by) values(s,teams[i],actor);
 end loop;
 foreach pos in array array['QB','RB','WR','TE','K','DST'] loop
  n:=case pos when 'WR' then 30 when 'RB' then 20 else 10 end;
  for i in 1..n loop
   t:=teams[(i-1)%14+1];player:=null;
   if pos<>'DST' then
    insert into public.nfl_players(external_source,external_player_id,name,position) values('fixture',s::text||pos||i,'Sample '||pos||i,pos) returning id into player;
   end if;
   insert into ob_private.postseason_pool(season_id,player_id,team_id,position) values(s,player,t,pos) returning id into q;
   if pos='QB' and i=1 then first_q:=player;end if;
  end loop;
 end loop;
 insert into ob_private.postseason_pool_locks(season_id,approved_by,reason) values(s,actor,'Synthetic data only');
 opts:=jsonb_build_object('order',array['A','B','C','D'],'deadline',now()+interval '1 day');
 a:=public.ob_family_owner(s,'setup',opts);
 if (a->>'players')::int is distinct from 90 then raise exception 'Pool mismatch';end if;
 begin
  perform public.ob_family_owner(s,'open',opts);
  raise exception 'Lock failed';
 exception when others then if sqlerrm<>'Family release disabled' then raise;end if;end;
 -- Test only the uncommitted synthetic season. Anonymous access stays revoked.
 update ob_private.family_contest set released=true where season=s;
 perform ob_private.ob_family_owner(s,'open',opts);
 for i in 1..4 loop
  keys:=array_append(keys,replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''));
  perform ob_private.ob_family_owner(s,'link',jsonb_build_object('slot',i,'label',chr(64+i),'hash',encode(sha256(convert_to(keys[i],'UTF8')),'hex')));
 end loop;
 if public.ob_family_form(s,repeat('0',64)) is not null then raise exception 'Unknown link';end if;
 pool:=public.ob_family_form(s,keys[1])->'candidates';
 select jsonb_object_agg(p,ids) into pref from (select x->>'position' p,jsonb_agg(x->>'id' order by x->>'name') ids from jsonb_array_elements(pool) x group by 1) z;
 payload:=jsonb_build_object('preferences',pref,'priorities',array['QB','RB','RB','WR','WR','WR','TE','K','DST']);
 for i in 1..4 loop
  a:=public.ob_family_form(s,keys[i],payload);
  b:=public.ob_family_form(s,keys[i],payload);
  if a->>'receipt' is null or a->>'receipt' is distinct from b->>'receipt' or b->>'board' is not null then raise exception 'Receipt or early release';end if;
 end loop;
 snap:=public.ob_family_owner(s,'close');
 select count(distinct p->>'id') into seen from jsonb_array_elements(snap->'board') x cross join lateral jsonb_array_elements(x->'roster') p;
 if seen<>36 or public.ob_family_form(s,keys[2])->>'board' is not null then raise exception 'Roster check';end if;
 perform public.ob_family_owner(s,'publish');
 insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
 values(s,'fixture',s::text,teams[1],teams[2],'2028-01-10 18:00Z') returning id into g;
 insert into ob_private.postseason_games(season_id,game_id,playoff_round,approved_by) values(s,g,'wild_card',actor);
 insert into ob_private.postseason_game_results(season_id,game_id,approved_by,reason,points)
 values(s,g,actor,'Simulated only',jsonb_build_object('players',jsonb_build_array(jsonb_build_object('player_id',first_q,'total',12.35)),'defenses','[]'::jsonb));
 a:=public.ob_family_form(s,keys[3])->'board';
 if jsonb_array_length(a) is distinct from 4 or (a->0->>'points')::numeric is distinct from 12.35 then raise exception 'Score mismatch';end if;
 if exists(select from ob_private.postseason_rosters where season_id=s) or exists(select from ob_private.postseason_preferences where season_id=s) then raise exception 'Isolation failed';end if;
 perform set_config('family.test',jsonb_build_object('unique_picks',seen,'teams',jsonb_array_length(a),'points',a->0->'points','entries',(select count(distinct receipt) from ob_private.family_entry where season=s))::text,true);
 -- Exercise the shared matchup gate and a four-way tie. Roll back all fixture rows.
 update public.seasons set status='active' where id=s;
 insert into ob_private.postseason_draft_policies(season_id,participant_order,round_order,approved_by,reason) select s,array_agg(gen_random_uuid()),'fixed',actor,'Rehearsal' from generate_series(1,10);
 insert into ob_private.postseason_draft_results(season_id,result,approved_by,reason) select s,jsonb_build_object('status','simulation_complete','picks',jsonb_agg(i)),actor,'Rehearsal' from generate_series(1,90) i;
 insert into ob_private.postseason_publications(season_id,published_by,rosters)
 select s,actor,jsonb_agg(i) from generate_series(1,10) i;
 update ob_private.postseason_game_results set points='{"players":[],"defenses":[]}' where season_id=s;
 for i in 2..13 loop
  insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at,status,home_score,away_score)
  values(s,'fixture',s::text||'-'||i,teams[case when i=12 then 2 else 1 end],teams[case when i=11 then 3 when i=12 then 4 else 2 end],'2028-02-10 23:00Z','scheduled',null,null) returning id into g;
  insert into ob_private.postseason_games(season_id,game_id,playoff_round,approved_by)
  values(s,g,case when i<=6 then 'wild_card' when i<=10 then 'divisional' when i<=12 then 'conference' else 'super_bowl' end,actor);
  if i<13 then
   update public.nfl_games set status='final',home_score=21,away_score=10 where id=g;
   insert into ob_private.postseason_game_results(season_id,game_id,approved_by,reason,points) values(s,g,actor,'Rehearsal','{"players":[],"defenses":[]}');
  end if;
 end loop;
 for i in 1..3 loop
  b:=public.ob_family_form(s,keys[i],jsonb_build_object('prediction',jsonb_build_object('game',g,'total',(array[50,52,51])[i],'margin',(array[8,4,10])[i])));
  if b#>>'{bowl,state}' is distinct from 'saved' then raise exception 'Prediction unavailable';end if;
 end loop;
 update public.nfl_games set status='final',home_score=27,away_score=24 where id=g;
 insert into ob_private.postseason_game_results(season_id,game_id,approved_by,reason,points) values(s,g,actor,'Rehearsal','{"players":[],"defenses":[]}');
 b:=public.ob_family_form(s,keys[4],jsonb_build_object('prediction',jsonb_build_object('game',g,'total',51,'margin',3)));
 if b#>>'{bowl,state}' is distinct from 'closed' or (select array_agg((x->>'slot')::int order by i) from jsonb_array_elements(b->'board') with ordinality z(x,i)) is distinct from array[3,2,1,4] then raise exception 'Tiebreak or late pick error';end if;
 update ob_private.family_entry set sb_margin=2 where season=s and slot=1;
 b:=public.ob_family_form(s,keys[1]);
 if b#>>'{board,1,slot}' is distinct from '1' then raise exception 'Slot fallback failed';end if;
 perform set_config('family.test',(current_setting('family.test')::jsonb||'{"games":13,"tiebreakers":3,"late_guess":"blocked"}'::jsonb)::text,true);
end $$;
select current_setting('family.test')::jsonb as rehearsal;
rollback;
