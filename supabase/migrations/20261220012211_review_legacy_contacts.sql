create table ob_private.legacy_contacts(
 season_id uuid references public.seasons(id),week_number int check(week_number between 1 and 18),
 source_name text check(length(source_name) between 1 and 150),
 email text check(length(email)<=254 and email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+[.][^[:space:]@,;<>]+$'),
 primary key(season_id,week_number,source_name,email)
);
alter table ob_private.legacy_contacts enable row level security;
revoke all on ob_private.legacy_contacts from public,anon,authenticated,service_role;

create function public.owner_legacy_contacts(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare review jsonb;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 review:=public.owner_legacy_review(p_season);
 if review is null then return null;end if;
 return (with scores as (
  select * from jsonb_to_recordset(review->'rows') as x(name text,matched boolean,calculated int,published int,games jsonb)
 ), contacts as (
  select lower(coalesce(m.display_name,c.source_name)) person,lower(c.email) email,c.week_number
  from ob_private.legacy_contacts c left join ob_private.legacy_name_map m
   on m.season_id=c.season_id and lower(m.source_name)=lower(c.source_name)
  where c.season_id=p_season
 ), conflicts as (
  select email from contacts group by email having count(distinct person)>1
 ), checked as (
  select s.name,s.matched,s.published,count(distinct c.email) n,min(c.email) address,
   max(c.week_number) last_week,coalesce(bool_or(c.email in(select email from conflicts)),false) shared
  from scores s left join contacts c on lower(s.name)=c.person group by s.name,s.matched,s.published
 ), proposed as (
  select a.name as source,b.name as target,a.calculated as extra,b.calculated as existing,b.published as total
  from scores a cross join scores b
  where a.published is null and b.published is not null and not b.matched
   and a.calculated+b.calculated=b.published and a.calculated>0
   and lower(split_part(a.name,' ',-1))=lower(split_part(b.name,' ',-1))
   and lower(left(a.name,1))=lower(left(b.name,1))
   and not exists(select 1 from jsonb_array_elements(a.games) x join jsonb_array_elements(b.games) y on x->>'week'=y->>'week')
   and not exists(select 1 from ob_private.legacy_name_map where season_id=p_season and source_name=a.name)
 )
 select jsonb_build_object('through_week',review->'through_week',
 'people',coalesce((select jsonb_agg(jsonb_build_object('name',name,'last_week',last_week,
 'contact',case when n=1 and not shared then left(address,1)||'***@'||split_part(address,'@',2) end,
 'state',case when not matched then 'Review scores' when n=0 then 'Missing email' when n>1 or shared then 'Check email' else 'Matched' end) order by published desc,name)
 from checked where published is not null),'[]'),
 'suggestions',coalesce((select jsonb_agg(to_jsonb(p) order by source,target) from proposed p),'[]')));
end $$;
create function public.owner_confirm_legacy_name(p_season uuid,p_expected jsonb,p_pair jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare snapshot jsonb; source_label text:=p_pair->>'source'; target_label text:=p_pair->>'target';
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 perform 1 from public.seasons where id=p_season and status in ('draft','active') for update;
 if not found or exists(select 1 from ob_private.postseason_qualification_snapshots where season_id=p_season) then raise exception 'Season locked';end if;
 snapshot:=public.owner_legacy_contacts(p_season);
 if snapshot is null or snapshot is distinct from p_expected or not exists(
  select 1 from jsonb_array_elements(snapshot->'suggestions') x where x=p_pair
 ) then raise exception 'Refresh name review';end if;
 insert into ob_private.legacy_name_map(season_id,source_name,display_name) values(p_season,source_label,target_label);
 if not exists(select 1 from jsonb_array_elements(public.owner_legacy_review(p_season)->'rows') x where x->>'name'=target_label and x->>'matched'='true')
 then raise exception 'Check combined scores';end if;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details) values(auth.uid(),'historical_name_confirmed','seasons',p_season,p_pair);
end $$;
revoke all on function public.owner_legacy_contacts(uuid),public.owner_confirm_legacy_name(uuid,jsonb,jsonb) from public,anon,service_role;
grant execute on function public.owner_legacy_contacts(uuid),public.owner_confirm_legacy_name(uuid,jsonb,jsonb) to authenticated;
