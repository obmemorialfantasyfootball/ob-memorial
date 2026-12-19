begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; g uuid; t timestamptz:='2096-12-16T18:00:00Z';
p jsonb:='[{"external_id":"999999999999991","name":"Fixture A","position":"WR","club":"BUF"},{"external_id":"999999999999992","name":"Fixture B","position":"QB","club":"GB"}]';
bad jsonb;
begin
 s:=public.admin_create_season(2096,'Synthetic matchup');
 g:=(public.admin_import_schedule_game(s,'rollback',s::text,'BUF','GB',t)->>'game_id')::uuid;
 if public.admin_save_matchup(g,t,2096,p) is distinct from '{"added":2,"unchanged":0}'::jsonb then raise exception 'insert';end if;
 if public.admin_save_matchup(g,t,2096,p) is distinct from '{"added":0,"unchanged":2}'::jsonb then raise exception 'duplicate';end if;
 if not exists(select from jsonb_array_elements(public.admin_upcoming_matchups()) v where v->>'id'=g::text and jsonb_array_length(v->'assigned')=2) then raise exception 'saved roster';end if;
 bad:=jsonb_set(jsonb_set(p,'{0,external_id}','"999999999999990"'),'{1,club}','"BUF"');
 begin
 perform public.admin_save_matchup(g,t,2096,bad);raise exception 'wrong team accepted';
 exception when others then if sqlerrm<>'Game assignment conflict' then raise;end if;end;
 if exists(select from public.nfl_players where external_player_id='999999999999990') then raise exception 'partial write';end if;
 begin
 perform public.admin_save_matchup(g,t+interval '1 hour',2096,p);raise exception 'stale game accepted';
 exception when others then if sqlerrm<>'Refresh the scheduled game' then raise;end if;end;
end $$;
select 'Two-team import, replay, rollback and stale game passed' result;
rollback;
