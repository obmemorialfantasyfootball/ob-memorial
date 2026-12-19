create function public.admin_build_weekly_groups(p_week uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  labels constant text[] := array['QB','QB','RB','RB','RB','RB','WR','WR','WR','WR','TE','K','NFC D/ST','AFC D/ST'];
begin
  perform ob_private.require_draft_week(p_week);
  if exists(select from public.selection_groups where week_id=p_week) then
    raise exception 'This draft already has groups. No changes made.';
  end if;
  for i in 1..14 loop
    perform public.admin_create_group(p_week,i,labels[i],1);
  end loop;
  return jsonb_build_object('groups_created',14,'picks_per_group',1,'status','Draft only. Add options and a bonus question before opening.');
end $$;
revoke all on function public.admin_build_weekly_groups(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_build_weekly_groups(uuid) to authenticated;
