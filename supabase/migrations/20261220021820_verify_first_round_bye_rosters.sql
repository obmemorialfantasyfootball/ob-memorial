create table ob_private.bye_fetch(
 season_id uuid references public.seasons(id),team_id uuid references public.nfl_teams(id),
 request_id bigint not null,requested timestamptz not null,players jsonb,primary key(season_id,team_id)
);
create table ob_private.bye_evidence(
 season_id uuid,candidate_id uuid,team_id uuid not null,player_id uuid not null,
 source_row jsonb not null,requested timestamptz not null,approved_by uuid not null references auth.users(id),
 approved_at timestamptz not null default now(),primary key(season_id,candidate_id),
 foreign key(season_id,candidate_id) references ob_private.postseason_pool(season_id,id) on delete cascade
);
alter table ob_private.bye_fetch enable row level security;
alter table ob_private.bye_evidence enable row level security;
revoke all on ob_private.bye_fetch,ob_private.bye_evidence from public,anon,authenticated,service_role;

create function ob_private.bye_clubs(s uuid) returns table(team_id uuid,team text,espn text)
language sql stable set search_path='' as $$
 with clubs as (
  select t.id,t.abbreviation,t.conference from ob_private.postseason_eligible_teams e join public.nfl_teams t on t.id=e.team_id where e.season_id=s
 ), games as (
  select g.home_team_id h,g.away_team_id a from ob_private.postseason_games p join public.nfl_games g on p.game_id=g.id
  where p.season_id=s and g.season_id=s and p.playoff_round='wild_card'
 ), byes as (
  select * from clubs c where not exists(select from games where c.id in(h,a))
 )
 select b.id,b.abbreviation::text,'{"ARI":22,"ATL":1,"BAL":33,"BUF":2,"CAR":29,"CHI":3,"CIN":4,"CLE":5,"DAL":6,"DEN":7,"DET":8,"GB":9,"HOU":34,"IND":11,"JAX":30,"KC":12,"LV":13,"LAC":24,"LAR":14,"MIA":15,"MIN":16,"NE":17,"NO":18,"NYG":19,"NYJ":20,"PHI":21,"PIT":23,"SF":25,"SEA":26,"TB":27,"TEN":10,"WAS":28}'::jsonb->>b.abbreviation from byes b
 where (select count(*) from games)=6 and (select count(*) from clubs)=14
 and (select count(*) from byes)=2 and (select count(distinct conference) from byes)=2
 and (select count(*) from games join clubs x on x.id=h join clubs y on y.id=a where x.conference=y.conference)=6
$$;

create function ob_private.bye_parse(doc jsonb,club text,espn text,yr int) returns jsonb
language sql immutable set search_path='' as $$
 with rows as (
  select a->>'id' external_id,trim(a->>'fullName') as name,a#>>'{position,abbreviation}' as position
  from jsonb_array_elements(doc->'athletes') g cross join lateral jsonb_array_elements(g->'items') a
  where g->>'position' in ('offense','specialTeam') and a#>>'{status,type}'='active'
   and a#>>'{position,abbreviation}' in ('QB','RB','WR','TE','K')
   and doc#>>'{team,id}'=espn and doc#>>'{season,year}'=yr::text
   and coalesce('{"JAC":"JAX","WSH":"WAS","LA":"LAR"}'::jsonb->>(doc#>>'{team,abbreviation}'),doc#>>'{team,abbreviation}')=club
 )
 select jsonb_agg(to_jsonb(r) order by position,name,external_id) from rows r
 having count(*) between 1 and 70 and count(distinct external_id)=count(*)
 and bool_and(coalesce(external_id,'')~'^[0-9]{1,20}$' and length(coalesce(name,'')) between 1 and 200 and name!~'[[:cntrl:]]')
$$;

create function public.owner_bye_rosters(p_season uuid,p_fetch boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare yr int; c record; job ob_private.bye_fetch%rowtype; response record; parsed jsonb; result jsonb;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 select year into yr from public.seasons where id=p_season and status='active' for update;
 if not found then return '{"status":"inactive"}';end if;
 perform 1 from ob_private.postseason_draft_config where season_id=p_season for update;
 if exists(select from ob_private.postseason_pool_locks where season_id=p_season) then return '{"status":"locked"}';end if;
 if (select count(*) from ob_private.bye_clubs(p_season))<>2 then return '{"status":"schedule"}';end if;
 for c in select * from ob_private.bye_clubs(p_season) order by team loop
  select * into job from ob_private.bye_fetch where season_id=p_season and team_id=c.team_id;
  if job.requested is null or job.requested<now()-interval '10 minutes' or (job.players is null and job.requested<now()-interval '30 seconds') then
   if not coalesce(p_fetch,false) then return '{"status":"expired"}';end if;
   if not public.admin_consume_nfl_retrieval_limit() then return '{"status":"limited"}';end if;
   insert into ob_private.bye_fetch values(p_season,c.team_id,net.http_get(url:='https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/'||c.espn||'/roster',timeout_milliseconds:=12000),clock_timestamp(),null)
   on conflict(season_id,team_id) do update set request_id=excluded.request_id,requested=excluded.requested,players=null;
  elsif job.players is null then
   select status_code,content into response from net._http_response where id=job.request_id;
   if not found then continue;end if;
   parsed:=null;
   if response.status_code=200 and octet_length(response.content)<=2097152 then
    begin parsed:=ob_private.bye_parse(response.content::jsonb,c.team,c.espn,yr);exception when others then parsed:=null;end;
   end if;
   if parsed is null then return '{"status":"failed"}';end if;
   update ob_private.bye_fetch set players=parsed where season_id=p_season and team_id=c.team_id;
  end if;
 end loop;
 if (select count(*) from ob_private.bye_fetch f join ob_private.bye_clubs(p_season) b using(team_id)
     where f.season_id=p_season and f.players is not null)<>2 then return '{"status":"pending"}';end if;
 with players as (
  select b.team,b.team_id,f.requested,x->>'external_id' external_id,x->>'name' name,x->>'position' as position,
   count(*) over(partition by x->>'external_id') copies
  from ob_private.bye_fetch f join ob_private.bye_clubs(p_season) b using(team_id) cross join lateral jsonb_array_elements(f.players) x
  where f.season_id=p_season
 ), opts as (
  select r.team,r.team_id,r.requested,r.external_id,r.name,r.position,
   case when r.copies>1 then 'duplicate'
    when n.id is not null and (n.name,n.position) is distinct from (r.name,r.position) then 'identity'
    when p.id is not null then case when p.team_id=r.team_id then 'existing' else 'conflict' end
    when exists(select from public.nfl_game_rosters rr join public.nfl_games g on rr.game_id=g.id
     where rr.player_id=n.id and g.season_id=p_season and rr.team_id<>r.team_id) then 'conflict'
    else 'available' end state
  from players r left join public.nfl_players n on n.external_source='espn' and n.external_player_id=r.external_id
  left join ob_private.postseason_pool p on p.season_id=p_season and p.player_id=n.id
 )
 select jsonb_agg(to_jsonb(o) order by team,position,name,external_id) into result from opts o;
 return jsonb_build_object('status','ready','rows',result);
end $$;
create function public.owner_add_bye_players(p_season uuid,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; item jsonb; person jsonb; candidate uuid; n int;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Invalid selections';end if;
 n:=jsonb_array_length(p_rows);
 if n not between 1 and 140 or n<>(select count(distinct x->>'external_id') from jsonb_array_elements(p_rows) x) then raise exception 'Invalid selections';end if;
 snapshot:=public.owner_bye_rosters(p_season,false);
 if snapshot->>'status' is distinct from 'ready' or exists(
  select from jsonb_array_elements(p_rows) x where not exists(select from jsonb_array_elements(snapshot->'rows') y where x=y and y->>'state'='available')
 ) then raise exception 'Reload bye rosters';end if;
 for item in select x from jsonb_array_elements(p_rows) x order by x->>'external_id' loop
  person:=public.admin_import_nfl_player('espn',item->>'external_id',item->>'name',item->>'position');
  if person->>'status'='conflict' then raise exception 'Identity changed';end if;
  candidate:=public.admin_add_postseason_candidate(p_season,(person->>'player_id')::uuid,(item->>'team_id')::uuid);
  insert into ob_private.bye_evidence(season_id,candidate_id,team_id,player_id,source_row,requested,approved_by)
   values(p_season,candidate,(item->>'team_id')::uuid,(person->>'player_id')::uuid,item,(item->>'requested')::timestamptz,auth.uid());
 end loop;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details) values(auth.uid(),'bye_roster_approved','seasons',p_season,
 jsonb_build_object('added',n,'players',(select jsonb_agg(x->>'external_id') from jsonb_array_elements(p_rows) x)));
 return jsonb_build_object('added',n,'players',n,'defenses',0);
end $$;

create function ob_private.bye_confirmed(p ob_private.postseason_pool) returns boolean
language sql stable set search_path='' as $$
 select exists(select from ob_private.bye_evidence e join public.nfl_players n on n.id=e.player_id
  join ob_private.bye_clubs(p.season_id) b on b.team_id=e.team_id
  where e.season_id=p.season_id and e.candidate_id=p.id and e.team_id=p.team_id and e.player_id=p.player_id
   and n.external_source='espn' and n.external_player_id=e.source_row->>'external_id'
   and n.name=e.source_row->>'name' and n.position=p.position and n.position=e.source_row->>'position')
$$;
revoke all on function ob_private.bye_clubs(uuid),ob_private.bye_parse(jsonb,text,text,int),ob_private.bye_confirmed(ob_private.postseason_pool),public.owner_bye_rosters(uuid,boolean),public.owner_add_bye_players(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.owner_bye_rosters(uuid,boolean),public.owner_add_bye_players(uuid,jsonb) to authenticated;
CREATE OR REPLACE FUNCTION public.admin_list_postseason_candidates(p_season uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501'; end if; return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(n.name,t.abbreviation||' Defense'),'position',p.position,'team',t.abbreviation,'verified',(p.evidence_game_id is not null or ob_private.bye_confirmed(p))) order by p.position,coalesce(n.name,t.abbreviation),p.id),'[]'::jsonb) from ob_private.postseason_pool p join public.nfl_teams t on t.id=p.team_id left join public.nfl_players n on n.id=p.player_id where p.season_id=p_season); end $function$
;
CREATE OR REPLACE FUNCTION public.admin_lock_postseason_pool(p_season uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if; perform 1 from ob_private.postseason_draft_config where season_id=p_season for update; if not found then raise exception 'Draft configuration required'; end if; if p_reason is null or length(trim(p_reason)) not between 1 and 1000 then raise exception 'Review reason required'; end if; if not (public.admin_preview_postseason_pool(p_season)->>'capacity_ready')::boolean then raise exception 'Insufficient pool capacity'; end if; if exists(select 1 from ob_private.postseason_pool p where p.season_id=p_season and (not exists(select 1 from ob_private.postseason_eligible_teams t where t.season_id=p_season and t.team_id=p.team_id) or (p.player_id is not null and not ob_private.bye_confirmed(p) and not exists(select 1 from public.nfl_game_rosters r join public.nfl_games g on g.id=r.game_id where g.id=p.evidence_game_id and g.season_id=p_season and r.player_id=p.player_id and r.team_id=p.team_id)))) then raise exception 'Unverified pool candidate'; end if; insert into ob_private.postseason_pool_locks(season_id,approved_by,reason) values(p_season,auth.uid(),trim(p_reason)); end $function$
;
CREATE OR REPLACE FUNCTION public.owner_ranking_plan(p_season uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 select jsonb_build_object(
 'season',s.status,'revision',coalesce(p.revision,0),
 'opens_at',coalesce(w.opens_at,p.opens_at),'deadline_at',coalesce(w.deadline_at,p.deadline_at),
 'scheduled',w.season_id is not null,'closed',w.closed_at is not null,
 'qualified',q.season_id is not null,'initialized',d.season_id is not null,
 'teams',(select count(*) from ob_private.postseason_eligible_teams where season_id=s.id),
 'pool_locked',l.season_id is not null,
 'order_type',(select round_order from ob_private.postseason_draft_policies where season_id=s.id),
 'positions',(select jsonb_object_agg(pos,jsonb_build_object('needed',needed,'added',added,'verified',verified))
 from (select pos,needed,count(c.id) added,count(c.id) filter(where c.player_id is null or (c.evidence_game_id is not null or ob_private.bye_confirmed(c))) verified
 from (values ('QB',10),('RB',20),('WR',30),('TE',10),('K',10),('DST',10)) v(pos,needed)
 left join ob_private.postseason_pool c on c.season_id=s.id and c.position::text=v.pos group by pos,needed) stats)
 ) into result from public.seasons s
 left join ob_private.ranking_plans p on p.season_id=s.id
 left join ob_private.postseason_preference_windows w on w.season_id=s.id
 left join ob_private.postseason_qualification_snapshots q on q.season_id=s.id
 left join ob_private.postseason_draft_config d on d.season_id=s.id
 left join ob_private.postseason_pool_locks l on l.season_id=s.id
 where s.id=p_season;
 if result is null then raise exception 'Season unavailable';end if;
 return result;
end $function$
;
