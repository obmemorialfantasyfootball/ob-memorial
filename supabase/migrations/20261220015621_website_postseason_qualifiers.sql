create table ob_private.website_qualifiers(
 season_id uuid references public.seasons(id), participant_id uuid references public.participants(id),
 display_name text not null, approved_by uuid not null references auth.users(id),
 approved_at timestamptz not null default now(),
 primary key(season_id,participant_id),unique(season_id,display_name)
);
alter table ob_private.website_qualifiers enable row level security;
revoke all on ob_private.website_qualifiers from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_preview_postseason_qualification(p_season uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare standings jsonb; candidates jsonb; n integer; pending integer; wk integer; valid boolean; begin
 -- The published roster is fixed for imported seasons. Never fill gaps with other entrants.
 if not ob_private.is_active_admin() then raise exception 'Administrator required' using errcode='42501';end if;
 if exists(select 1 from ob_private.website_qualifiers where season_id=p_season) then
  select max(through_week) into wk from ob_private.legacy_score_sources where season_id=p_season;
  with games as (
   select coalesce(m.display_name,w.source_name) label,week_number,points
   from ob_private.legacy_week_scores w left join ob_private.legacy_name_map m using(season_id,source_name)
   where w.season_id=p_season and w.through_week=wk
  ), totals as (
   select label,sum(points) score,count(distinct week_number) played,count(*) records from games group by label
  ), roster as (
   select q.participant_id,q.display_name participant_name,t.played weeks_played,
    t.score total_points,rank() over(order by t.score desc) provisional_rank
   from ob_private.website_qualifiers q join totals t on t.label=q.display_name
    join ob_private.legacy_totals l on l.season_id=q.season_id and l.through_week=wk and l.display_name=q.display_name and l.points=t.score
   where q.season_id=p_season and t.records=t.played
  )
  select coalesce(jsonb_agg(to_jsonb(r) order by provisional_rank,participant_name),'[]'),count(*),
   (select count(distinct week_number) from games)=wk and (select count(*) from totals)=10
   and (select count(*) from ob_private.legacy_totals where season_id=p_season and through_week=wk)=10
   and (select count(*) from ob_private.website_qualifiers where season_id=p_season)=10
  into candidates,n,valid from roster r;
  select count(*) into pending from public.weeks w join public.contests c on c.id=w.contest_id
   where c.season_id=p_season and c.kind='regular' and (w.status<>'published' or w.week_number>wk);
  return jsonb_build_object('source','website','through_week',wk,'candidates',candidates,'candidate_count',n,
    'cutoff_tie',false,'unpublished_weeks',pending,'status',case when n<>10 or valid is not true then 'website_review'
    when pending>0 then 'regular_weeks_pending' else 'preview_ready' end);
 end if;
 standings:=public.admin_preview_season_standings(p_season); select coalesce(jsonb_agg(x order by ord),'[]'::jsonb) into candidates from jsonb_array_elements(standings) with ordinality as t(x,ord) where (x->>'provisional_rank')::integer<=10; n:=jsonb_array_length(candidates); select count(*) into pending from public.weeks w join public.contests c on c.id=w.contest_id where c.season_id=p_season and c.kind='regular' and w.status<>'published'; return jsonb_build_object('candidates',candidates,'candidate_count',n,'cutoff_tie',n>10,'unpublished_weeks',pending,'status',case when pending>0 then 'regular_weeks_pending' when n>10 then 'cutoff_tie' when n<10 then 'insufficient_participants' else 'preview_ready' end); end $function$
;
