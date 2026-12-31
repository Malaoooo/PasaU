-- Read-only checks for a complete PasaU database after harden_marketplace_access.
-- Can be run as the schema owner with the Supabase SQL editor or psql.
do $check$
declare
  endpoint text;
  role_name text;
begin
  if exists (
    select from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.prosecdef or p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype))
      and (has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('authenticated', p.oid, 'execute'))
  ) then raise exception 'Direct access to a privileged public function'; end if;

  if not exists (select from pg_proc where oid = 'public.pasau_locked()'::regprocedure
      and proconfig @> array['search_path=""']) then
    raise exception 'Unpinned pilot switch';
  end if;
  if has_schema_privilege('anon', 'pasau_private', 'usage') then
    raise exception 'Guest has access to the private schema';
  end if;
  foreach role_name in array array['anon','authenticated'] loop
    if not has_column_privilege(role_name,'public.waitlist','email','insert')
       or has_column_privilege(role_name,'public.waitlist','created_at','insert') then
      raise exception 'Unexpected waitlist rights for %', role_name;
    end if;
    if exists (
      select from pg_class c where c.relnamespace = 'pasau_private'::regnamespace
        and c.relkind = 'r' and (not c.relrowsecurity
          or has_table_privilege(role_name,c.oid,'select,insert,update,delete'))
    ) then raise exception '% has direct access to an internal table', role_name; end if;
  end loop;

  foreach endpoint in array array['bump_view(bigint)', 'queue_count(bigint)', 'check_guardian_invite(text)']
  loop
    if not has_function_privilege('anon', 'public.' || endpoint, 'execute') then
      raise exception 'Missing guest access to %', endpoint;
    end if;
  end loop;
  foreach endpoint in array array[
    'admin_stats()', 'claim_listing(bigint)', 'queue_position(bigint)',
    'unread_counts()', 'create_guardian_invite()', 'guardian_overview()',
    'accept_meetup(bigint)', 'cancel_meetup(bigint)', 'wanted_matches(bigint)'
  ] loop
    if has_function_privilege('anon', 'public.' || endpoint, 'execute')
       or not has_function_privilege('authenticated', 'public.' || endpoint, 'execute') then
      raise exception 'Unexpected access to %', endpoint;
    end if;
  end loop;
  if has_function_privilege('authenticated', 'public.is_blocked(uuid,uuid)', 'execute') then
    raise exception 'Block lookup is exposed';
  end if;

  if exists (
    select from pg_policies where schemaname = 'public'
      and regexp_replace(concat(qual, ' ', with_check), 'SELECT auth\.uid\(\)', '', 'gi')
        like '%auth.uid()%'
  ) then raise exception 'Per-row identity lookup in a public policy'; end if;
  if exists (
    select tablename from pg_policies
    where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd in ('ALL','SELECT')
      and roles && array['public','authenticated']::name[]
    group by tablename having count(*) > 1
  ) then raise exception 'Overlapping authenticated read policies'; end if;
end $check$;
