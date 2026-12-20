begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.admin_users where role='owner' and active),true) is not null;
set local role authenticated;
do $$
declare s uuid; a timestamptz:=now()+interval '1 day'; b timestamptz:=now()+interval '2 days'; j jsonb;
begin
 s:=public.admin_create_season(2097,'Private plan test');
 j:=public.owner_update_ranking_plan(s,0,a,b,false);
 if j->>'revision' is distinct from '1' or j->>'scheduled' is distinct from 'false' or j#>>'{positions,WR,needed}' is distinct from '30' then raise exception 'Bad plan';end if;
 begin perform public.owner_update_ranking_plan(s,0,a,b,false);raise exception 'Stale accepted';
 exception when others then if sqlerrm<>'Reload plan' then raise;end if;end;
 begin perform public.owner_update_ranking_plan(s,1,a,b,true);raise exception 'Early activation';
 exception when others then if sqlerrm<>'Saved dates and locked pool required' then raise;end if;end;
 begin perform public.owner_update_ranking_plan(s,1,b,a,false);raise exception 'Invalid dates accepted';
 exception when others then if sqlerrm<>'Invalid dates' then raise;end if;end;
 perform public.owner_update_ranking_plan(s,1,a,b+interval '1 day',false);
 if public.owner_ranking_plan(s)->>'revision' is distinct from '2' then raise exception 'Edit missing';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.owner_ranking_plan(s);raise exception 'Unauthorized read';exception when insufficient_privilege then null;end;
 begin perform public.owner_update_ranking_plan(s,2,a,b,false);raise exception 'Unauthorized save';exception when insufficient_privilege then null;end;
end $$;
select 'Owner plans passed' result;
rollback;
