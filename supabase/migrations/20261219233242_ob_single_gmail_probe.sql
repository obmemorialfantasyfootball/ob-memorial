-- Only an explicitly inserted singleton permits a one-time synthetic handoff.
create table ob_private.gmail_probe(
 singleton boolean primary key default true check(singleton),
 id uuid unique not null default gen_random_uuid(),
 expires_at timestamptz not null default (now()+interval '30 minutes'),
 claimed_at timestamptz,
 finished_at timestamptz,
 outcome text check (outcome in ('accepted','uncertain'))
);
alter table ob_private.gmail_probe enable row level security;
revoke all on ob_private.gmail_probe from public,anon,authenticated;
create function public.ob_claim_gmail_probe() returns uuid
language sql security definer set search_path='' as $$
 update ob_private.gmail_probe set claimed_at=clock_timestamp()
 where singleton and claimed_at is null and expires_at>clock_timestamp() returning id
$$;
create function public.ob_finish_gmail_probe(p_id uuid,p_result text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update ob_private.gmail_probe set finished_at=clock_timestamp(),outcome=p_result
 where id=p_id and claimed_at is not null and finished_at is null and p_result in ('accepted','uncertain');
 return found;
end $$;
revoke all on function public.ob_claim_gmail_probe(),public.ob_finish_gmail_probe(uuid,text) from public,anon,authenticated;
grant execute on function public.ob_claim_gmail_probe(),public.ob_finish_gmail_probe(uuid,text) to service_role;

