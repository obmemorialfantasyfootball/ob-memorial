create table ob_private.ranking_plans(
 season_id uuid primary key references public.seasons(id),
 opens_at timestamptz not null, deadline_at timestamptz not null,
 revision integer not null check(revision>0),updated_by uuid not null references auth.users(id),
 updated_at timestamptz not null default now(),
 check(isfinite(opens_at) and isfinite(deadline_at) and deadline_at>opens_at)
);
alter table ob_private.ranking_plans enable row level security;
revoke all on ob_private.ranking_plans from public,anon,authenticated,service_role;

create function public.owner_ranking_plan(p_season uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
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
 from (select pos,needed,count(c.id) added,count(c.id) filter(where c.player_id is null or c.evidence_game_id is not null) verified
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
end $$;

create function public.owner_update_ranking_plan(p_season uuid,p_revision integer,p_opens timestamptz,p_deadline timestamptz,p_schedule boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare plan ob_private.ranking_plans%rowtype;
begin
 if not ob_private.is_active_owner() then raise exception 'Owner required' using errcode='42501';end if;
 perform 1 from public.seasons where id=p_season and status in ('draft','active') for update;
 if not found or exists(select from ob_private.postseason_preference_windows where season_id=p_season) then raise exception 'Unavailable or scheduled';end if;
 select * into plan from ob_private.ranking_plans where season_id=p_season for update;
 if p_revision is distinct from coalesce(plan.revision,0) or p_schedule is null then raise exception 'Reload plan';end if;
 if p_opens is null or p_deadline is null or not isfinite(p_opens) or not isfinite(p_deadline) or p_opens<=clock_timestamp() or p_deadline<=p_opens then raise exception 'Invalid dates';end if;
 if p_schedule then
  if p_opens is distinct from plan.opens_at or p_deadline is distinct from plan.deadline_at or
   not exists(select from ob_private.postseason_pool_locks where season_id=p_season)
   then raise exception 'Saved dates and locked pool required';end if;
  perform public.admin_schedule_postseason_preferences(p_season,p_opens,p_deadline);
 else
  insert into ob_private.ranking_plans(season_id,opens_at,deadline_at,revision,updated_by)
  values(p_season,p_opens,p_deadline,p_revision+1,auth.uid())
  on conflict(season_id) do update set opens_at=excluded.opens_at,deadline_at=excluded.deadline_at,
   revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now();
 end if;
 insert into public.audit_log(actor_user_id,action,entity_type,entity_id,details)
 values(auth.uid(),case when p_schedule then 'ranking_window_scheduled' else 'ranking_plan_saved' end,'seasons',p_season,
 jsonb_build_object('opens_at',p_opens,'deadline_at',p_deadline,'revision',case when p_schedule then p_revision else p_revision+1 end));
 return public.owner_ranking_plan(p_season);
end $$;
revoke all on function public.owner_ranking_plan(uuid),public.owner_update_ranking_plan(uuid,integer,timestamptz,timestamptz,boolean) from public,anon,service_role;
grant execute on function public.owner_ranking_plan(uuid),public.owner_update_ranking_plan(uuid,integer,timestamptz,timestamptz,boolean) to authenticated;
