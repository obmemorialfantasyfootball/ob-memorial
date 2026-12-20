-- Appended to the four-person rehearsal fixture by coverage.py, always rolled back.
 insert into public.nfl_games(season_id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at)
 values(s,'fixture',s::text,teams[1],teams[2],'2026-01-10 18:00Z') returning id into g;
 insert into ob_private.postseason_games(season_id,game_id,playoff_round,approved_by) values(s,g,'wild_card',actor);
 insert into public.nfl_game_rosters(game_id,player_id,team_id)
 select g,player_id,team_id from ob_private.postseason_pool where season_id=s and player_id is not null and team_id in(teams[1],teams[2]);
 if (public.admin_get_postseason_scoring_requirements(s,g)->'required_players') @> jsonb_build_array(first_q) then raise exception 'Unreleased picks leaked';end if;
 perform public.ob_family_owner(s,'publish');
 perform public.admin_approve_postseason_event_rules(s,rs,'Family rehearsal');
 perform public.admin_approve_postseason_yardage_policy(s,20,10,10,'fractional','Family rehearsal');
 a:=public.admin_get_postseason_scoring_requirements(s,g);
 if not ((a->'required_players') @> jsonb_build_array(first_q)) then raise exception 'Missing family quarterback';end if;
 if exists(select from ob_private.postseason_rosters where season_id=s) then raise exception 'Unexpected official picks';end if;
 select jsonb_agg(jsonb_build_object('player_id',player_id,'passing',0,'rushing',0,'receiving',0)) into yards from public.nfl_game_rosters where game_id=g and player_id<>first_q;
 begin
  perform public.admin_import_reviewed_postseason_scoring(s,g,'fixture',6,3,yards,'[]','Missing QB test');
  raise exception 'Accepted missing yards';
 exception when others then if sqlerrm<>'Required player yardage missing' then raise;end if;end;
 begin
  perform public.admin_record_postseason_final_score(s,g,6,3,'Partial test');
  a:=public.admin_preview_postseason_game_points(s,g);
  perform public.admin_approve_postseason_game_points(s,g,a,'Missing player test');
  raise exception 'Approved missing stats';
 exception when others then if sqlerrm<>'Drafted player statistics missing' then raise;end if;end;
 yards:=yards||jsonb_build_array(jsonb_build_object('player_id',first_q,'passing',242,'rushing',32,'receiving',0));
 perform public.admin_import_reviewed_postseason_scoring(s,g,'fixture',6,3,yards,jsonb_build_array(jsonb_build_object('external_id','qb-run','event_type','rushing_td','distance_yards',1,'player_id',first_q,'team_id',teams[1])),'Verified sample');
 a:=public.admin_preview_postseason_game_points(s,g);
 perform public.admin_approve_postseason_game_points(s,g,a,'Family rehearsal');
 b:=public.ob_family_form(s,keys[1])->'board';
 if (b->0->>'points')::numeric is distinct from 23.3 then raise exception 'Wrong total %',b->0->>'points';end if;
 -- Place that same quarterback on a synthetic official team after the family-only check.
 insert into public.participants(name,email) values ('Synthetic roster','test-'||s||'@example.invalid') returning id into q;
 insert into ob_private.postseason_rosters(season_id,participant_id,candidate_id,round_no,turn_no)
 select s,q,id,1,1 from ob_private.postseason_pool where season_id=s and player_id=first_q;
 if (select count(*) from ob_private.scoring_candidates(s) sc join ob_private.postseason_pool cp on cp.id=sc.candidate_id and cp.season_id=s where cp.player_id=first_q)<>1 then raise exception 'Duplicated player';end if;
 a:=public.admin_preview_postseason_standings(s);
 if not exists(select from jsonb_array_elements(a->'standings') x where x->>'participant_id'=q::text and (x->>'total')::numeric=23.3) then raise exception 'Official score mismatch';end if;
 if (public.ob_family_form(s,keys[1])#>>'{board,0,points}')::numeric is distinct from 23.3 then raise exception 'Family score changed';end if;
 perform set_config('family.test',jsonb_build_object('family_only_points',b->0->'points','missing_import_blocked',true,'missing_approval_blocked',true,'shared_player_once_per_contest',true)::text,true);
end $$;
select current_setting('family.test')::jsonb as tested;
rollback;
