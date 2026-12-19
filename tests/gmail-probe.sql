begin;
insert into ob_private.gmail_probe default values;
set local role service_role;
do $$ declare x uuid:=public.ob_claim_gmail_probe();
begin
 if x is null or public.ob_claim_gmail_probe() is not null then raise exception 'single claim failed';end if;
 if not public.ob_finish_gmail_probe(x,'accepted') or public.ob_finish_gmail_probe(x,'uncertain') then raise exception 'single finish failed';end if;
 if has_function_privilege('anon','public.ob_claim_gmail_probe()','execute') or has_function_privilege('authenticated','public.ob_finish_gmail_probe(uuid,text)','execute') then raise exception 'access';end if;
end $$;
reset role;
select outcome from ob_private.gmail_probe;
rollback;
