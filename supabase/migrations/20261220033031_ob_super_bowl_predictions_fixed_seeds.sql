create table ob_private.sb_picks(
 season_id uuid not null references public.seasons(id),
 participant_id uuid not null references public.participants(id),
 game_id uuid not null references public.nfl_games(id),
 link_hash text unique not null check(link_hash ~ '^[a-f0-9]{64}$'),
 guess_total integer, guess_margin integer, submitted_at timestamptz,
 primary key(season_id,participant_id),
 check ((submitted_at is null and guess_total is null and guess_margin is null)
 or (submitted_at is not null and guess_total is not null and guess_margin is not null
 and guess_total between 1 and 1998 and guess_margin between 1 and least(999,guess_total)))
);
alter table ob_private.sb_picks enable row level security;
revoke all on ob_private.sb_picks from public,anon,authenticated,service_role;

-- An approved NFL matchup must match both final conference winners.
create function ob_private.sb_match(s uuid)
returns table(game uuid,home text,away text,kickoff timestamptz,open boolean)
language sql stable set search_path='' as $$
 with winners as (
  select case when g.home_score>g.away_score then g.home_team_id else g.away_team_id end team
  from ob_private.postseason_games p join public.nfl_games g on g.id=p.game_id and g.season_id=s
  where p.season_id=s and p.playoff_round='conference' and g.status='final' and g.home_score<>g.away_score
 )
 select g.id,h.abbreviation::text,a.abbreviation::text,g.kickoff_at,
  (g.status='scheduled' and g.kickoff_at>clock_timestamp() and ss.status='active')
 from ob_private.postseason_games p join public.nfl_games g on g.id=p.game_id and g.season_id=s
 join public.seasons ss on ss.id=s
 join public.nfl_teams h on h.id=g.home_team_id join public.nfl_teams a on a.id=g.away_team_id
 where p.season_id=s and p.playoff_round='super_bowl'
 and (select count(*) from ob_private.postseason_games where season_id=s and playoff_round='super_bowl')=1
 and (select count(*) from ob_private.postseason_games where season_id=s and playoff_round='conference')=2
 and (select count(distinct team) from winners where team in(g.home_team_id,g.away_team_id))=2
 and exists(select from ob_private.postseason_publications where season_id=s)
$$;
revoke all on function ob_private.sb_match(uuid) from public,anon,authenticated;

create function public.owner_sb_links(p_season uuid,p_game uuid default null,p_person uuid default null,p_hash text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m record; people jsonb; seeds uuid[];
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 perform 1 from public.seasons where id=p_season for update;
 select * into m from ob_private.sb_match(p_season);
 if not found then
  if p_person is not null then raise exception 'Matchup unavailable';end if;
  return jsonb_build_object('state','waiting');
 end if;
 select participant_order into seeds from ob_private.postseason_draft_policies where season_id=p_season;
 if cardinality(seeds) is distinct from 10 then raise exception 'Review qualifiers';end if;
 if p_person is not null then
  if m.open is not true or p_game is distinct from m.game or not(p_person=any(seeds)) or p_hash is null then raise exception 'Unavailable';end if;
  insert into ob_private.sb_picks(season_id,participant_id,game_id,link_hash)
  values(p_season,p_person,m.game,p_hash)
  on conflict(season_id,participant_id) do update set link_hash=excluded.link_hash,game_id=excluded.game_id
   where ob_private.sb_picks.submitted_at is null;
  if not found then raise exception 'Already submitted';end if;
 end if;
 select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'seed',ord,
 'state',case when b.submitted_at is not null then 'Submitted' when b.game_id=m.game then 'Link issued' else 'Pending' end) order by ord)
 into people from unnest(seeds) with ordinality t(pid,ord) join public.participants p on p.id=pid
 left join ob_private.sb_picks b on b.participant_id=pid and b.season_id=p_season;
 return jsonb_build_object('state',case when m.open then 'open' else 'closed' end,
  'home',m.home,'away',m.away,'game',m.game,'kickoff',m.kickoff,'people',people);
end $$;
revoke all on function public.owner_sb_links(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.owner_sb_links(uuid,uuid,uuid,text) to authenticated;

create function public.sb_prediction(p_season uuid,p_hash text,p_total integer default null,p_margin integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m record; b ob_private.sb_picks%rowtype;
begin
 if not exists(select from ob_private.sb_picks where season_id=p_season and link_hash=p_hash) then return null;end if;
 perform 1 from public.seasons where id=p_season for update;
 select * into m from ob_private.sb_match(p_season);
 if not found then return null;end if;
 select * into b from ob_private.sb_picks where season_id=p_season and link_hash=p_hash and game_id=m.game for update;
 if not found then return null;end if;
 if p_total is not null or p_margin is not null then
  if b.submitted_at is not null then return jsonb_build_object('status','submitted');end if;
  if m.open is not true or clock_timestamp()>=m.kickoff then return jsonb_build_object('status','closed');end if;
  update ob_private.sb_picks set guess_total=p_total,guess_margin=p_margin,submitted_at=clock_timestamp()
   where season_id=p_season and participant_id=b.participant_id and submitted_at is null;
  return jsonb_build_object('status','saved');
 end if;
 return jsonb_build_object('home',m.home,'away',m.away,'kickoff',m.kickoff,'status',
  case when b.submitted_at is not null then 'submitted' when m.open then 'open' else 'closed' end);
end $$;
revoke all on function public.sb_prediction(uuid,text,integer,integer) from public,anon,authenticated;
grant execute on function public.sb_prediction(uuid,text,integer,integer) to service_role;
CREATE OR REPLACE FUNCTION public.admin_approve_postseason_draft_order(p_season uuid, p_order uuid[], p_mode text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if; perform 1 from ob_private.postseason_draft_config where season_id=p_season for update; if not found then raise exception 'Draft configuration required'; end if; if p_order is null or array_ndims(p_order)<>1 or cardinality(p_order)<>10 or (select count(distinct x) from unnest(p_order) x)<>10 or exists(select 1 from unnest(p_order) x where not exists(select 1 from ob_private.postseason_qualification_snapshots s cross join lateral jsonb_array_elements(s.candidates) c where s.season_id=p_season and c->>'participant_id'=x::text)) then raise exception 'Order must contain all ten qualifiers exactly once'; end if; if p_mode is null or p_mode not in ('snake','fixed') or p_reason is null or length(trim(p_reason)) not between 1 and 1000 then raise exception 'Invalid draft policy'; end if; 
 if p_mode<>'fixed' or exists(
  select 1 from (
   select (c->>'provisional_rank')::int as pos,
     lag((c->>'provisional_rank')::int) over(order by slot) as prev
   from unnest(p_order) with ordinality as t(pid,slot)
   join ob_private.postseason_qualification_snapshots q on q.season_id=p_season
   cross join lateral jsonb_array_elements(q.candidates) c
   where (c->>'participant_id')::uuid=pid
  ) z where pos is null or pos not between 1 and 10 or pos<prev
 ) then raise exception 'Use fixed rounds in regular season standings order';end if;
 insert into ob_private.postseason_draft_policies(season_id,participant_order,round_order,approved_by,reason) values(p_season,p_order,p_mode,auth.uid(),trim(p_reason)); end $function$
;
CREATE OR REPLACE FUNCTION public.admin_preview_postseason_standings(p_season uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare j jsonb; n integer;begin if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501'; end if; if not exists(select 1 from ob_private.postseason_publications where season_id=p_season) then raise exception 'Published rosters required'; end if; select count(*) into n from ob_private.postseason_game_results where season_id=p_season; with scores as (select r.participant_id,sum(coalesce(case when p.player_id is null then (select (x->>'event_points')::numeric from jsonb_array_elements(g.points->'defenses') x where x->>'team_id'=p.team_id::text) else (select (x->>'total')::numeric from jsonb_array_elements(g.points->'players') x where x->>'player_id'=p.player_id::text) end,0)) total from ob_private.postseason_rosters r join ob_private.postseason_pool p on p.season_id=r.season_id and p.id=r.candidate_id left join ob_private.postseason_game_results g on g.season_id=r.season_id where r.season_id=p_season group by r.participant_id),
 final as (
   select g.id,g.home_score+g.away_score actual_total,abs(g.home_score-g.away_score) actual_margin
   from ob_private.postseason_games pg join public.nfl_games g on g.id=pg.game_id and g.season_id=pg.season_id
   join ob_private.postseason_game_results gr on gr.season_id=pg.season_id and gr.game_id=g.id
   where pg.season_id=p_season and pg.playoff_round='super_bowl' and g.status='final' and n=13
 ), ranked as (
   select s.participant_id,p.name participant_name,s.total,
   rank() over(order by s.total desc,
    abs(b.guess_total-f.actual_total) nulls last,
    abs(b.guess_margin-f.actual_margin) nulls last,
    case when f.id is not null then array_position(dp.participant_order,s.participant_id) end
   ) provisional_rank
   from scores s join public.participants p on p.id=s.participant_id
   left join final f on true
   left join ob_private.sb_picks b on b.season_id=p_season and b.participant_id=s.participant_id and b.game_id=f.id
   left join ob_private.postseason_draft_policies dp on dp.season_id=p_season
 ) select coalesce(jsonb_agg(to_jsonb(ranked) order by provisional_rank,participant_id),'[]'::jsonb) into j from ranked; return jsonb_build_object('standings',j,'approved_games',n,'publishable',false); end $function$
;
