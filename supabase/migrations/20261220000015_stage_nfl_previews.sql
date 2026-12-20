create extension if not exists pg_net with schema extensions;
create table ob_private.nfl_preview_cache(
 key text primary key, target jsonb not null, attempted timestamptz, claimed timestamptz,
 nonce uuid, request_id bigint, refreshed timestamptz, payload jsonb, error text
);
alter table ob_private.nfl_preview_cache enable row level security;
revoke all on ob_private.nfl_preview_cache from public,anon,authenticated;
create function ob_private.queue_nfl_preview() returns text language plpgsql security invoker set search_path='' as $$
declare today date:=(now() at time zone 'America/New_York')::date;
 sunday date:=today+(7-extract(isodow from today)::int)%7; job record; token uuid:=gen_random_uuid(); rid bigint;
begin
 if not pg_try_advisory_xact_lock(609421795) then return 'busy';end if;
 with targets as (
 select 'schedule:'||sunday as k,jsonb_build_object('date',sunday,'kind','schedule') as spec
 where exists(select 1 from public.seasons s where s.status in ('active','draft') and sunday between make_date(s.year,8,1) and make_date(s.year+1,2,28))
 union all
 select 'roster:'||g.id,jsonb_build_object('kind','roster','game',g.id,'year',s.year,'away',a.abbreviation,'home',h.abbreviation,'kickoff',g.kickoff_at)
 from public.nfl_games g join public.seasons s on s.id=g.season_id
 join public.nfl_teams a on a.id=g.away_team_id join public.nfl_teams h on h.id=g.home_team_id
 where s.status in ('draft','active') and g.status='scheduled' and g.kickoff_at>now()
 and (g.kickoff_at at time zone 'America/New_York')::date=sunday
 and (g.kickoff_at at time zone 'America/New_York')::time>=time '13:00'
 )
 select t.* into job from targets t left join ob_private.nfl_preview_cache c on c.key=t.k
 where c.attempted is null or c.target<>t.spec or c.attempted<now()-case when c.refreshed>=c.attempted then interval '6 hours' else interval '1 hour' end
 order by c.attempted nulls first,t.k desc limit 1;
 if not found then return 'idle';end if;
 select net.http_post(url:='https://tzjxlyllodwhuypzmmfa.supabase.co/functions/v1/ob-nfl-previews',
  headers:=jsonb_build_object('Content-Type','application/json','X-OB-Job',token),body:='{}'::jsonb,timeout_milliseconds:=30000) into rid;
 insert into ob_private.nfl_preview_cache as c(key,target,attempted,nonce,request_id)
 values(job.k,job.spec,now(),token,rid)
 on conflict(key) do update set target=excluded.target,attempted=now(),nonce=token,claimed=null,request_id=rid,error=null,
 payload=case when c.target=excluded.target then c.payload end,refreshed=case when c.target=excluded.target then c.refreshed end;
 return job.spec->>'kind';
end $$;
revoke all on function ob_private.queue_nfl_preview() from public,anon,authenticated,service_role;

create function public.ob_claim_nfl_preview(p_nonce uuid) returns jsonb language sql security definer set search_path='' as $$
 update ob_private.nfl_preview_cache set claimed=clock_timestamp() where nonce=p_nonce and claimed is null and attempted>now()-interval '2 minutes' returning target
$$;
create function public.ob_finish_nfl_preview(p_nonce uuid,p_data jsonb,p_error text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if num_nonnulls(p_data,p_error)<>1 or octet_length(p_data::text)>200000 then raise exception 'Invalid result';end if;
 update ob_private.nfl_preview_cache set nonce=null,error=left(p_error,80),payload=coalesce(p_data,payload),
 refreshed=case when p_data is not null then clock_timestamp() else refreshed end
 where nonce=p_nonce and claimed is not null and attempted>now()-interval '3 minutes';
 return found;
end $$;
revoke all on function public.ob_claim_nfl_preview(uuid),public.ob_finish_nfl_preview(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.ob_claim_nfl_preview(uuid),public.ob_finish_nfl_preview(uuid,jsonb,text) to service_role;
create function public.admin_nfl_preview(p_key text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 return (select jsonb_build_object('target',target,'attempted',attempted,'refreshed',refreshed,'error',error,
 'data',case when refreshed>=attempted and refreshed>now()-interval '7 hours' then payload end)
 from ob_private.nfl_preview_cache where key=p_key);
end $$;
revoke all on function public.admin_nfl_preview(text) from public,anon,authenticated,service_role;
grant execute on function public.admin_nfl_preview(text) to authenticated;
