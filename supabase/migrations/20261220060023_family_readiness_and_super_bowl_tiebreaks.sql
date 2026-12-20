-- All four names, ranks, links and predictions stay in the private family tables.
alter table ob_private.family_entry add column sb_game uuid references public.nfl_games(id),
 add column sb_total integer, add column sb_margin integer, add column sb_at timestamptz,
 add constraint family_prediction_valid check (
 (sb_at is null and sb_game is null and sb_total is null and sb_margin is null)
 or (sb_at is not null and sb_game is not null and sb_total is not null and sb_margin is not null
 and sb_total between 1 and 1998 and sb_margin between 1 and least(sb_total,999)));
alter function ob_private.family_board(uuid) rename to family_totals;
create function ob_private.family_board(s uuid) returns jsonb
language sql stable set search_path='' as $$
 with final_game as (
 select m.game,g.home_score+g.away_score actual,abs(g.home_score-g.away_score) margin
 from ob_private.sb_match(s) m join public.nfl_games g on g.id=m.game
 where g.status='final' and g.home_score<>g.away_score
 and (select count(*) from ob_private.postseason_game_results where season_id=s)=13
 and exists(select from ob_private.postseason_game_results where season_id=s and game_id=m.game)
 ), rows as (
 select item,(item->>'points')::numeric pts,e.slot, f.game is not null as finished,
 case when f.game=e.sb_game then abs(e.sb_total-f.actual) end as distance,
 case when f.game=e.sb_game then abs(e.sb_margin-f.margin) end as margin_distance
 from jsonb_array_elements(ob_private.family_totals(s)) item
 join ob_private.family_entry e on e.season=s and e.slot=(item->>'slot')::int
 left join final_game f on true
 )
 select jsonb_agg(item||jsonb_build_object('finished',finished)
 order by pts desc,distance nulls last,margin_distance nulls last,slot) from rows
$$;
revoke all on function ob_private.family_board(uuid) from public,anon,authenticated,service_role;

alter function public.ob_family_owner(uuid,text,jsonb) set schema ob_private;
revoke all on function ob_private.ob_family_owner(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.ob_family_owner(s uuid,op text default 'review',args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; m record; ready boolean;
begin
 if ob_private.is_active_owner() is not true then raise exception 'Owner only'; end if;
 ready:=has_function_privilege('anon','public.ob_family_form(uuid,text,jsonb)','execute');
 if op in ('open','link') and not ready then raise exception 'Family release disabled';end if;
 result:=ob_private.ob_family_owner(s,op,args);
 select * into m from ob_private.sb_match(s);
 return coalesce(result,jsonb_build_object('state','unconfigured','people','[]'::jsonb))||
 jsonb_build_object('poolLocked',exists(select from ob_private.postseason_pool_locks where season_id=s),
 'enabled',ready and exists(select from ob_private.family_contest where season=s and released),
 'game',m.game,'kickoff',m.kickoff,'home',m.home,'away',m.away,'predicting',m.open,
 'predicted',coalesce((select jsonb_agg(slot) from ob_private.family_entry where season=s and sb_game=m.game),'[]'::jsonb));
end $$;
revoke all on function public.ob_family_owner(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ob_family_owner(uuid,text,jsonb) to authenticated;

alter function public.ob_family_form(uuid,text,jsonb) set schema ob_private;
revoke all on function ob_private.ob_family_form(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.ob_family_form(s uuid,secret text,entry jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; m record; e ob_private.family_entry%rowtype; pred jsonb:=entry->'prediction'; t int; d int;
begin
 result:=ob_private.ob_family_form(s,secret,case when pred is null then entry else null end);
 if result is null or result->>'status'<>'submitted' or jsonb_typeof(result->'board') is distinct from 'array' then return result; end if;
 select * into m from ob_private.sb_match(s);
 if not found then return result; end if;
 select * into strict e from ob_private.family_entry where season=s and receipt=(result->>'receipt')::uuid for update;
 if pred is not null and e.sb_at is null and m.open is true then
  if pred->>'game' is distinct from m.game::text or (pred->>'total' ~ '^[1-9][0-9]{0,3}$' and pred->>'margin' ~ '^[1-9][0-9]{0,2}$') is not true
   then raise exception 'Review matchup and prediction'; end if;
  t:=(pred->>'total')::int;d:=(pred->>'margin')::int;
  update ob_private.family_entry set sb_game=m.game,sb_total=t,sb_margin=d,sb_at=clock_timestamp()
   where season=s and slot=e.slot and sb_at is null and clock_timestamp()<m.kickoff returning * into e;
 end if;
 return result||jsonb_build_object('bowl',jsonb_build_object('game',m.game,'home',m.home,'away',m.away,'kickoff',m.kickoff,
 'state',case when e.sb_game=m.game then 'saved' when e.sb_at is not null then 'review' when m.open and clock_timestamp()<m.kickoff then 'open' else 'closed' end));
end $$;
revoke all on function public.ob_family_form(uuid,text,jsonb) from public,anon,authenticated,service_role;
