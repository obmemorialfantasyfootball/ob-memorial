create table ob_private.week_availability_fetch (
 singleton boolean primary key default true check(singleton),
 request_id bigint,
 requested_at timestamptz
);
alter table ob_private.week_availability_fetch enable row level security;
revoke all on ob_private.week_availability_fetch from public,anon,authenticated,service_role;
insert into ob_private.week_availability_fetch(singleton) values(true);
create function public.admin_week_availability(p_week uuid,p_refresh boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare yr integer; wname text; slate date; job ob_private.week_availability_fetch%rowtype; response record; doc jsonb; data_time timestamptz; rows jsonb;
begin
 if not ob_private.is_active_admin() then raise exception 'Admin required' using errcode='42501';end if;
 select s.year,w.name,w.slate_date into yr,wname,slate from public.weeks w join public.contests c on c.id=w.contest_id join public.seasons s on s.id=c.season_id where w.id=p_week and w.status in ('draft','open');
 if not found then return jsonb_build_object('status','inactive');end if;
 select * into job from ob_private.week_availability_fetch where singleton for update;
 if coalesce(p_refresh,false) and (job.request_id is null or job.requested_at<clock_timestamp()-interval '60 seconds') then
   if not public.admin_consume_nfl_retrieval_limit() then return jsonb_build_object('status','limited');end if;
   update ob_private.week_availability_fetch set request_id=net.http_get(url:='https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries',headers:='{"accept":"application/json"}'::jsonb,timeout_milliseconds:=20000),requested_at=clock_timestamp() where singleton;
   return jsonb_build_object('status','pending');
 end if;
 if job.request_id is null or job.requested_at<clock_timestamp()-interval '10 minutes' then return jsonb_build_object('status','expired');end if;
 select status_code,content,error_msg,timed_out into response from net._http_response where id=job.request_id;
 if not found then
  return jsonb_build_object('status',case when job.requested_at<clock_timestamp()-interval '40 seconds' then 'failed' else 'pending' end);
 end if;
 if response.status_code is distinct from 200 or response.timed_out or coalesce(octet_length(response.content),0) not between 1 and 20000000 then return jsonb_build_object('status','failed');end if;
 begin
  doc:=response.content::jsonb;
  data_time:=(doc->>'timestamp')::timestamptz;
  if doc->>'status' is distinct from 'success' or doc->'season'->>'year' is distinct from yr::text or data_time is null or data_time<clock_timestamp()-interval '24 hours' or data_time>clock_timestamp()+interval '10 minutes' or jsonb_array_length(doc->'injuries') is distinct from 32 then return jsonb_build_object('status','failed');end if;
  if exists(select 1 from jsonb_array_elements(doc->'injuries') t where jsonb_typeof(t->'injuries') is distinct from 'array') then return jsonb_build_object('status','failed');end if;
  with evidence as (
    select substring(i->'athlete'->'links'->0->>'href' from '^https://www\.espn\.com/nfl/player/_/id/([0-9]+)(/|$)') espn_id,
    i->'athlete'->'team'->>'abbreviation' club,i->>'status' as designation,
    (i->>'date') as updated,i->>'shortComment' as note
    from jsonb_array_elements(doc->'injuries') t cross join lateral jsonb_array_elements(t->'injuries') i
  ), indexed as (
    select *,count(*) over(partition by espn_id) copies from evidence where espn_id is not null
  ), options as (
    select g.group_number,p.name,p.position,p.external_source,p.external_player_id,r.team_count,r.club
    from public.selection_options o join public.selection_groups g on g.id=o.group_id join public.nfl_players p on p.id=o.player_id
    cross join lateral (select count(*) as team_count,min(t.abbreviation) as club from public.nfl_game_rosters gr join public.nfl_teams t on t.id=gr.team_id where gr.game_id=o.game_id and gr.player_id=p.id) r
    where o.week_id=p_week and o.eligible
  ), matched as (
    select o.*,i.club as espn_team,i.designation,i.updated,i.note,
    case when o.team_count<>1 then 'Roster unconfirmed'
      when i.espn_id is null then 'Unconfirmed'
      when i.club is null then 'Team unconfirmed'
      when (case i.club when 'WSH' then 'WAS' when 'JAC' then 'JAX' else i.club end)<>o.club then 'Team mismatch'
      when i.designation='Active' and (case when i.updated ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$' then i.updated::timestamptz end) between clock_timestamp()-interval '7 days' and clock_timestamp()+interval '10 minutes' then 'Active — provisional'
      when i.designation='Active' then 'Status needs refresh'
      when i.designation in ('Questionable','Doubtful','Out','Injured Reserve','Suspended','Physically Unable to Perform','Non-Football Injury','PUP','Probable','Day-To-Day') then i.designation
      else 'Review status' end availability
    from options o left join indexed i on o.external_source='espn' and i.espn_id=o.external_player_id and i.copies=1
  )
  select coalesce(jsonb_agg(jsonb_build_object('group',group_number,'player',name,'position',position,'team',club,'feed_team',espn_team,'status',availability,'designation',designation,'updated',updated,'review',availability<>'Active — provisional','note',case when availability<>'Active — provisional' then left(note,300) end,'source',case when external_source='espn' and external_player_id ~ '^[0-9]+$' then 'https://www.espn.com/nfl/player/_/id/'||external_player_id end) order by (availability='Active — provisional'), group_number,name),'[]'::jsonb) into rows from matched;
 exception when others then return jsonb_build_object('status','failed');end;
 return jsonb_build_object('status','ready','week',wname,'slate',slate,'feed_time',data_time,'requested_at',job.requested_at,'players',rows,'defenses',(select count(*) from public.selection_options where week_id=p_week and team_id is not null and eligible));
end $$;
revoke execute on function public.admin_week_availability(uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_week_availability(uuid,boolean) to authenticated;