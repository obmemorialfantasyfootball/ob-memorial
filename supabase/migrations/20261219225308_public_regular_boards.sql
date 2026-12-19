-- Only explicit season aliases can appear. No fallback to entry names.
create table ob_private.regular_aliases (
 season_id uuid references public.seasons(id) on delete cascade,
 participant_id uuid references public.participants(id) on delete cascade,
 alias text not null check (alias = btrim(alias) and length(alias) between 1 and 40
   and alias ~ '^[[:alnum:]][[:alnum:] .''_-]*$'),
 primary key (season_id,participant_id)
);
create unique index regular_alias_unique on ob_private.regular_aliases(season_id,lower(alias));
alter table ob_private.regular_aliases enable row level security;
revoke all on ob_private.regular_aliases from public, anon, authenticated;

create function public.owner_board_roster(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',r.participant_id,'name',r.n,'alias',a.alias)
   order by r.n,r.participant_id),'[]') from (
   select distinct on(e.participant_id) e.participant_id,e.participant_name n
   from public.entries e join public.weeks w on w.id=e.week_id join public.contests c on c.id=w.contest_id
   where c.season_id=p_season and c.kind='regular'
   order by e.participant_id,w.week_number desc,e.submitted_at desc,e.id
 ) r left join ob_private.regular_aliases a on a.season_id=p_season and a.participant_id=r.participant_id);
end $$;

create function public.owner_set_board_alias(p_season uuid,p_participant uuid,p_alias text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if not exists(select 1 from public.entries e join public.weeks w on w.id=e.week_id
  join public.contests c on c.id=w.contest_id where c.season_id=p_season and c.kind='regular'
  and e.participant_id=p_participant) then raise exception 'No regular entry for this season'; end if;
 if p_alias is null then
  delete from ob_private.regular_aliases where season_id=p_season and participant_id=p_participant;
 else
  insert into ob_private.regular_aliases values(p_season,p_participant,btrim(p_alias))
  on conflict(season_id,participant_id) do update set alias=excluded.alias;
 end if;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details)
 values(auth.uid(),'regular_visibility_changed','participants',p_participant,
 jsonb_build_object('season',p_season,'visible',p_alias is not null));
end $$;
revoke all on function public.owner_board_roster(uuid),public.owner_set_board_alias(uuid,uuid,text) from public,anon;
grant execute on function public.owner_board_roster(uuid),public.owner_set_board_alias(uuid,uuid,text) to authenticated;

create function public.regular_boards(p_year integer default null) returns jsonb
language sql stable security definer set search_path='' as $$
 with visible as (
  select s.year,w.week_number,a.alias,r.pick_points,r.bonus_points,r.total_points
  from public.entry_results r join public.entries e on e.id=r.entry_id and e.week_id=r.week_id
  join public.weeks w on w.id=r.week_id join public.contests c on c.id=w.contest_id
  join public.seasons s on s.id=c.season_id
  join ob_private.regular_aliases a on a.season_id=s.id and a.participant_id=e.participant_id
  where c.kind='regular' and w.status='published' and s.status in ('active','archived')
 ), selected as (select * from visible where year=coalesce(p_year,(select max(year) from visible))),
 totals as (
  select week_number,alias,count(*) weeks,sum(pick_points) picks,sum(bonus_points) bonus,sum(total_points) points
  from selected group by grouping sets ((week_number,alias),(alias))
 ), ranked as (
  select *, rank() over(partition by week_number order by points desc) as place from totals
 )
 select jsonb_build_object('years',array(select distinct year from visible order by year desc),
 'year',(select max(year) from selected),
 'rows',coalesce((select jsonb_agg(to_jsonb(r) order by week_number desc nulls first,place,alias) from ranked r),'[]'))
$$;
revoke all on function public.regular_boards(integer) from public;
grant execute on function public.regular_boards(integer) to anon,authenticated;
