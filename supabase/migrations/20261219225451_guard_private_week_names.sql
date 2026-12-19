CREATE OR REPLACE FUNCTION public.get_published_week_results(p_week uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select jsonb_build_object('week_id',w.id,'season',s.year,'week_number',w.week_number,'name',w.name,'results',coalesce((select jsonb_agg(jsonb_build_object('participant_name',e.participant_name,'pick_points',r.pick_points,'bonus_points',r.bonus_points,'total_points',r.total_points,'finishing_position',r.finishing_position) order by r.finishing_position,e.id) from public.entry_results r join public.entries e on e.id=r.entry_id where r.week_id=w.id),'[]'::jsonb)) from public.weeks w join public.contests c on c.id=w.contest_id join public.seasons s on s.id=c.season_id where ob_private.is_active_admin() and w.id=p_week and w.status='published' and c.kind='regular' and s.status in ('active','archived') $function$;
