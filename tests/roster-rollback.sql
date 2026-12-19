-- Run through a privileged development SQL connection only. Always roll back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; g uuid; t uuid; batch jsonb; a jsonb; n int;
begin
 s:=public.admin_create_season(2097,'Temporary roster check');
 g:=(public.admin_import_schedule_game(s,'fixture',s::text,'IND','BUF','2097-11-03 18:00:00+00')->>'game_id')::uuid;
 select id into strict t from public.nfl_teams where abbreviation='IND';
 select jsonb_agg(jsonb_build_object('player_id',p->>'player_id','team_id',t)) into batch
 from jsonb_array_elements(public.admin_lookup_player_ids('espn','["4429084","4429684","4431459"]')) p;
 a:=public.admin_import_roster_batch(g,batch);
 if a->>'inserted' is distinct from '3' then raise exception 'Roster insertion failed';end if;
 a:=public.admin_import_roster_batch(g,batch);
 if a->>'unchanged' is distinct from '3' then raise exception 'Roster retry failed';end if;
 select count(distinct p.id) into n from public.nfl_game_rosters r join public.nfl_players p on p.id=r.player_id
 where r.game_id=g and r.team_id=t and p.external_source='espn' and p.external_player_id in ('4429084','4429684','4431459');
 if n<>3 then raise exception 'Scoring roster mismatch';end if;
end $$;
select '3 assigned, 3 unchanged, 3 matched' result;
rollback;
