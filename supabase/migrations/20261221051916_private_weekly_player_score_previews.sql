create table ob_private.weekly_score_previews (
 season_year integer not null, week_number integer not null check (week_number between 1 and 18),
 report jsonb not null check (jsonb_array_length(report->'groups')=14),
 prepared_at timestamptz not null default now(),primary key(season_year,week_number)
);
alter table ob_private.weekly_score_previews enable row level security;
revoke all on ob_private.weekly_score_previews from public,anon,authenticated,service_role;
create function public.admin_weekly_score_preview(p_year integer,p_week integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if ob_private.is_active_admin() is not true then raise exception 'Administrator required' using errcode='42501'; end if;
 return (select report from ob_private.weekly_score_previews where season_year=p_year and week_number=p_week);
end $$;
revoke all on function public.admin_weekly_score_preview(integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.admin_weekly_score_preview(integer,integer) to authenticated;
