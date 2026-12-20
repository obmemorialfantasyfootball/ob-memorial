create table ob_private.legacy_score_sources(
 season_id uuid references public.seasons(id), through_week int check(through_week between 1 and 18),
 source_blob text not null check(source_blob ~ '^[0-9a-f]{40}$'), imported_at timestamptz default now() not null,
 primary key (season_id,through_week)
);
create table ob_private.legacy_week_scores(
 season_id uuid,through_week int,week_number int check(week_number between 1 and through_week),
 source_name text check(length(source_name) between 1 and 150),points int not null check(points>=0),
 primary key(season_id,through_week,week_number,source_name),
 foreign key(season_id,through_week) references ob_private.legacy_score_sources
);
create table ob_private.legacy_totals(
 season_id uuid,through_week int,display_name text check(length(display_name) between 1 and 150),
 points int not null check(points>=0),primary key(season_id,through_week,display_name),
 foreign key(season_id,through_week) references ob_private.legacy_score_sources
);
create table ob_private.legacy_name_map(
 season_id uuid,source_name text,display_name text not null,primary key(season_id,source_name)
);
alter table ob_private.legacy_score_sources enable row level security;
alter table ob_private.legacy_week_scores enable row level security;
alter table ob_private.legacy_totals enable row level security;
alter table ob_private.legacy_name_map enable row level security;
revoke all on ob_private.legacy_score_sources,ob_private.legacy_week_scores,ob_private.legacy_totals,ob_private.legacy_name_map from public,anon,authenticated,service_role;

create function public.owner_legacy_review(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare n int; result jsonb;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 select max(through_week) into n from ob_private.legacy_score_sources where season_id=p_season;
 if n is null then return null;end if;
 with scores as (
  select coalesce(m.display_name,w.source_name) as person,w.week_number,w.points,w.source_name
  from ob_private.legacy_week_scores w left join ob_private.legacy_name_map m using(season_id,source_name)
  where w.season_id=p_season and w.through_week=n
 ), per_person as (
  select person,sum(points) calculated,count(*) played,count(distinct week_number) distinct_weeks,
   jsonb_agg(jsonb_build_object('week',week_number,'points',points,'name',source_name) order by week_number,source_name) games
  from scores group by person
 ), totals as (
  select display_name,points from ob_private.legacy_totals where season_id=p_season and through_week=n
 ), compared as (
  select coalesce(person,display_name) as name,calculated,played,games,points as published,
   coalesce(calculated=points and played=distinct_weeks,false) as matched,
   rank() over(order by calculated desc nulls last) as place from per_person full join totals on person=display_name
 )
 select jsonb_build_object('through_week',n,'records',(select count(*) from scores),
 'weeks',(select count(distinct week_number) from scores),
 'matched',coalesce(bool_and(matched),false) and (select count(distinct week_number) from scores)=n,
 'rows',jsonb_agg(to_jsonb(c) order by place,name)) into result from compared c;
 return result;
end $$;
revoke all on function public.owner_legacy_review(uuid) from public,anon,service_role;
grant execute on function public.owner_legacy_review(uuid) to authenticated;
