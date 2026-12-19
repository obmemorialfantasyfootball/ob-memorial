create function public.admin_upcoming_matchups() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'away',a.abbreviation,'home',h.abbreviation,'kickoff',g.kickoff_at,'year',s.year,
 'assigned',coalesce((select jsonb_agg(jsonb_build_object('external_id',p.external_player_id,'name',p.name,'position',p.position,'team',t.abbreviation))
 from public.nfl_game_rosters r join public.nfl_players p on p.id=r.player_id join public.nfl_teams t on t.id=r.team_id
 where r.game_id=g.id and p.external_source='espn'),'[]')) order by g.kickoff_at,a.abbreviation),'[]')
 from public.nfl_games g join public.seasons s on s.id=g.season_id
 join public.nfl_teams a on a.id=g.away_team_id join public.nfl_teams h on h.id=g.home_team_id
 where s.status in ('draft','active') and g.status='scheduled' and g.kickoff_at>now()
 and extract(isodow from g.kickoff_at at time zone 'America/New_York')=7
 and (g.kickoff_at at time zone 'America/New_York')::time>=time '13:00');
end $$;

create function public.admin_save_matchup(p_game uuid,p_kickoff timestamptz,p_year integer,p_players jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare g public.nfl_games%rowtype; row_data record; team uuid; person jsonb; assignment jsonb; added integer:=0; saved integer:=0;
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 select * into g from public.nfl_games where id=p_game for update;
 if not found or g.status is distinct from 'scheduled' or g.kickoff_at is null or g.kickoff_at is distinct from p_kickoff or g.kickoff_at<=clock_timestamp()
 or extract(isodow from g.kickoff_at at time zone 'America/New_York')<>7 or (g.kickoff_at at time zone 'America/New_York')::time<time '13:00'
 or not exists(select 1 from public.seasons where id=g.season_id and year=p_year and status in ('draft','active'))
 then raise exception 'Refresh the scheduled game';end if;
 if jsonb_typeof(p_players) is distinct from 'array' or jsonb_array_length(p_players) not between 1 and 100
 or (select count(distinct x->>'external_id') from jsonb_array_elements(p_players) x)<>jsonb_array_length(p_players)
 then raise exception 'Expected distinct players';end if;
 for row_data in select * from jsonb_to_recordset(p_players) as r(external_id text,name text,position text,club text) order by external_id loop
  select id into team from public.nfl_teams where abbreviation=row_data.club and id in (g.home_team_id,g.away_team_id);
  if not found or row_data.external_id!~'^[0-9]{1,20}$' or row_data.position is null or row_data.position not in ('QB','RB','WR','TE','K')
   or row_data.name ~ '[[:cntrl:]]' then raise exception 'Invalid roster selection';end if;
  person:=public.admin_import_nfl_player('espn',row_data.external_id,row_data.name,row_data.position);
  if person->>'status'='conflict' then raise exception 'Player identity conflict';end if;
  assignment:=public.admin_import_game_roster(g.id,(person->>'player_id')::uuid,team);
  if assignment->>'status'='conflict' then raise exception 'Game assignment conflict';end if;
  if assignment->>'status'='inserted' then added:=added+1;else saved:=saved+1;end if;
 end loop;
 return jsonb_build_object('added',added,'unchanged',saved);
end $$;
revoke all on function public.admin_upcoming_matchups(), public.admin_save_matchup(uuid,timestamptz,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.admin_upcoming_matchups(), public.admin_save_matchup(uuid,timestamptz,integer,jsonb) to authenticated;
