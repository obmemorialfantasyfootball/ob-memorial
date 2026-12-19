begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active order by created_at limit 1),true) is not null;
set local role authenticated;
do $$
declare s uuid; a jsonb; b jsonb; c jsonb; matches jsonb:='[{"external_id":"fixture_401671827","home":"ATL","away":"CAR","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671840","home":"DAL","away":"WAS","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671844","home":"GB","away":"CHI","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671826","home":"TEN","away":"HOU","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671837","home":"IND","away":"JAX","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671831","home":"NE","away":"BUF","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671841","home":"PHI","away":"NYG","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671828","home":"TB","away":"NO","kickoff":"2098-01-05T18:00:00.000Z"},{"external_id":"fixture_401671838","home":"DEN","away":"KC","kickoff":"2098-01-05T21:25:00.000Z"},{"external_id":"fixture_401671839","home":"LV","away":"LAC","kickoff":"2098-01-05T21:25:00.000Z"},{"external_id":"fixture_401671830","home":"LAR","away":"SEA","kickoff":"2098-01-05T21:25:00.000Z"},{"external_id":"fixture_401671833","home":"NYJ","away":"MIA","kickoff":"2098-01-05T21:25:00.000Z"},{"external_id":"fixture_401671845","home":"ARI","away":"SF","kickoff":"2098-01-05T21:25:00.000Z"},{"external_id":"fixture_401671843","home":"DET","away":"MIN","kickoff":"2098-01-06T01:20:00.000Z"}]';
begin
 s:=public.admin_create_season(2097,'Synthetic schedule');
 a:=public.admin_import_schedule_batch(s,'fixture',matches);
 b:=public.admin_import_schedule_batch(s,'fixture',matches);
 c:=public.admin_import_schedule_batch(s,'fixture',jsonb_set(matches,'{0,kickoff}','"2098-01-05T23:55:00Z"'));
 if (a->>'inserted')::int is distinct from 14 or (b->>'unchanged')::int is distinct from 14 or (c->>'conflicts')::int is distinct from 1 or (c->>'unchanged')::int is distinct from 13 then raise exception 'Unexpected import results'; end if;
 if (select count(*) from public.nfl_games where season_id=s)<>14 or exists(select from public.nfl_games where season_id=s and kickoff_at='2098-01-05T23:55:00Z') then raise exception 'Conflict changed stored games';end if;
end $$;
select '14 inserted, 14 unchanged on replay, one changed kickoff protected' result;
rollback;
