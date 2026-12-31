-- Run after the Phase 8 marketplace rollout. No changes to account or listing data.
-- Keep the existing pause value, including on installations that have reopened.
set local lock_timeout = '4s';
set local search_path = pg_catalog, public, pg_temp;
alter function public.pasau_locked() set search_path = '';

-- Users interact through the marketplace API. Only the database should dispatch
-- triggers. This does not alter the triggers, their owners or their bindings.
do $triggers$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
      and p.proname in (
        'guardian_meetup_alerts', 'guardian_unlinked', 'handle_new_user',
        'listing_defaults', 'match_wanted', 'no_guardians', 'notification_prefs',
        'notify_interest', 'notify_message', 'notify_queue_join', 'notify_savers',
        'notify_vouch', 'notify_wanted', 'notify_wanted_reply', 'pasau_block_new_accounts',
        'pasau_block_new_posts', 'queue_moved', 'require_school_email',
        'rls_auto_enable', 'verify_school_email'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
  end loop;
end $triggers$;

-- These tables are used only by internal routines. Explicitly deny browser
-- roles even if a future grant or permissive policy is added by mistake.
do $private_tables$
declare
  t text;
begin
  foreach t in array array['deal_rules', 'delivery', 'devices', 'pickup_locations', 'report_files']
  loop
    execute format('revoke all on table pasau_private.%I from public, anon, authenticated', t);
    execute format('create policy internal_only on pasau_private.%I as restrictive
      for all to anon, authenticated using (false) with check (false)', t);
  end loop;
end $private_tables$;

-- The public campus waitlist accepts only the normalized email sent by the form.
-- Let the database set the timestamp, and keep the list unreadable by visitors.
revoke insert on public.waitlist from public, anon, authenticated;
grant insert (email) on public.waitlist to anon, authenticated;
alter policy "anyone joins the waitlist" on public.waitlist to anon, authenticated
  with check (char_length(email) <= 254 and email = lower(btrim(email))
    and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- One SELECT policy per role and table. Preserve the original OR conditions
-- and leave the restrictive two-step-login policies in force.
drop policy "admins see all profiles" on public.profiles;
alter policy "see your own profile" on public.profiles
  using (id = (select auth.uid()) or (select public.is_admin()));
alter policy "see your own profile" on public.profiles rename to "self or admin reads profile";

drop policy "admins see reports" on public.reports;
alter policy "see your own reports" on public.reports
  using (reporter_id = (select auth.uid()) or (select public.is_admin()));
alter policy "see your own reports" on public.reports rename to "reporter or admin reads report";

drop policy "seller sees the queue" on public.queue_entries;
alter policy "see own queue spot" on public.queue_entries
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.listings l
    where l.id = queue_entries.listing_id and l.seller_id = (select auth.uid())
  ));
alter policy "see own queue spot" on public.queue_entries rename to "student or seller reads queue spot";

-- Guests never need to query conversations, transactions or admin permissions.
alter policy "anyone browses listings" on public.listings to anon
  using (status <> 'removed');
alter policy "anyone browses listings" on public.listings rename to "guests browse visible listings";
drop policy if exists "admins and buyers see removed listings" on public.listings;
create policy "members browse listings and related history" on public.listings
  for select to authenticated using (
    status <> 'removed' or seller_id = (select auth.uid()) or reserved_by = (select auth.uid())
    or (select public.is_admin())
    or exists (select 1 from public.conversations c
               where c.listing_id = listings.id and c.buyer_id = (select auth.uid()))
    or exists (select 1 from public.transactions t
               where t.listing_id = listings.id and t.buyer_id = (select auth.uid()))
  );

-- Photos already have a read policy. Split the former FOR ALL policy into writes.
drop policy "sellers manage own photos" on public.listing_photos;
create policy "seller adds photos" on public.listing_photos for insert to authenticated
  with check ((select auth.uid()) = (select l.seller_id from public.listings l where l.id = listing_photos.listing_id));
create policy "seller edits photos" on public.listing_photos for update to authenticated
  using ((select auth.uid()) = (select l.seller_id from public.listings l where l.id = listing_photos.listing_id))
  with check ((select auth.uid()) = (select l.seller_id from public.listings l where l.id = listing_photos.listing_id));
create policy "seller removes photos" on public.listing_photos for delete to authenticated
  using ((select auth.uid()) = (select l.seller_id from public.listings l where l.id = listing_photos.listing_id));

-- Reuse the installed predicates to preserve campus-specific checks. Evaluate
-- row-independent session lookups once per statement. Never cache is_blocked(a,b)
-- or any other condition that depends on row values.
do $policies$
declare
  p record;
  predicate text;
  check_expr text;
  new_using text;
  new_check text;
begin
  for p in
    select tablename, policyname, cmd, qual, with_check from pg_policies
    where schemaname = 'public' and tablename in (
      'blocks', 'conversation_reads', 'conversations', 'guardian_alerts',
      'guardian_invites', 'guardian_links', 'listings', 'meetup_codes', 'meetups',
      'messages', 'notifications', 'offers', 'profiles', 'queue_entries',
      'reports', 'saves', 'transactions', 'verification_requests', 'vouches',
      'wanted_pings', 'wanted_posts', 'wanted_replies'
    )
  loop
    new_using := p.qual;
    new_check := p.with_check;
    foreach predicate in array array['auth.uid()', 'is_admin()', 'is_suspended()']
    loop
      if position('SELECT ' || predicate in new_using) = 0 then
        new_using := replace(new_using, predicate, '(select ' || predicate || ')');
      end if;
      if position('SELECT ' || predicate in new_check) = 0 then
        new_check := replace(new_check, predicate, '(select ' || predicate || ')');
      end if;
    end loop;
    if new_using is distinct from p.qual or new_check is distinct from p.with_check then
      -- An omitted UPDATE check defaults to USING in Postgres.
      check_expr := coalesce(new_check, case when p.cmd = 'UPDATE' then new_using end);
      execute format('alter policy %I on public.%I%s%s', p.policyname, p.tablename,
        coalesce(' using (' || new_using || ')', ''),
        coalesce(' with check (' || check_expr || ')', ''));
    end if;
  end loop;
end $policies$;

-- Require the same second factor on legacy signed-in RPCs as on table access.
-- Policy helpers (including mfa_ok itself) must also work during internal jobs.
create function pasau_private.require_session() returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then
    raise exception 'Finish signing in first.' using errcode = '42501';
  end if;
end $$;
revoke all on function pasau_private.require_session() from public, anon, authenticated;
grant execute on function pasau_private.require_session() to authenticated;

-- Move the existing implementations, retaining their identity, ownership and
-- policy dependencies. SQL-standard bodies bind names at creation, so anon
-- needs no USAGE on the private schema. Keep pasau_private out of the Data API.
-- Preserve public signatures, defaults, volatility and return shapes for PostgREST.
do $rpc$
declare
  f record;
  guest boolean;
  guard text;
  args text;
  signature text;
  moved integer := 0;
begin
  for f in
    select p.proname, p.pronargs, p.proretset, p.provolatile, p.proconfig,
           pg_get_function_arguments(p.oid) as declaration,
           pg_get_function_identity_arguments(p.oid) as identity_args,
           pg_get_function_result(p.oid) as result_type
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
      and p.proname in (
        'accept_guardian_invite', 'accept_meetup', 'admin_reject_verification',
        'admin_remove_listing', 'admin_set_report', 'admin_set_user', 'admin_stats',
        'bump_view', 'cancel_meetup', 'check_guardian_invite', 'claim_listing',
        'confirm_handover', 'create_guardian_invite', 'guardian_concern',
        'guardian_overview', 'is_admin', 'is_blocked', 'is_guardian', 'is_suspended',
        'mfa_ok', 'my_family', 'propose_meetup', 'queue_count', 'queue_position',
        'renew_listing', 'unread_counts'
      )
    order by p.proname
  loop
    if not coalesce(f.proconfig @> array['search_path=""'], false) then
      raise exception 'Check the search path of % before moving it', f.proname;
    end if;

    guest := f.proname in ('bump_view', 'queue_count', 'check_guardian_invite');
    guard := case when guest or f.proname in (
      'is_admin', 'is_blocked', 'is_guardian', 'is_suspended', 'mfa_ok'
    ) then '' else 'select pasau_private.require_session();' end;
    select coalesce(string_agg('$' || i, ', ' order by i), '') into args
      from generate_series(1, f.pronargs) as s(i);
    signature := format('%I(%s)', f.proname, f.identity_args);
    execute format('alter function public.%s set schema pasau_private', signature);
    execute format('create function public.%I(%s) returns %s language sql %s
      security invoker set search_path = ''''
      begin atomic
        %s
        select %spasau_private.%I(%s);
      end', f.proname, f.declaration, f.result_type,
      case when f.provolatile = 's' then 'stable' else 'volatile' end,
      guard, case when f.proretset then '* from ' else '' end, f.proname, args);

    -- Explicit grants also override the project's default function privileges.
    execute format('revoke execute on function public.%1$s, pasau_private.%1$s
      from public, anon, authenticated', signature);
    execute format('grant execute on function public.%1$s, pasau_private.%1$s
      to authenticated%s', signature, case when guest then ', anon' else '' end);
    moved := moved + 1;
  end loop;
  if moved <> 26 then
    raise exception 'Expected 26 Phase 8 RPCs, found %. Check the installed schema.', moved;
  end if;
end $rpc$;

-- Block relationships are not a general-purpose lookup API. Policies retain
-- their bindings to the original function. The two invoker queries that use
-- it by name must call the private version before we close the public endpoint.
create or replace function public.wanted_matches(p_wanted bigint)
returns setof public.listings language sql stable security invoker set search_path = '' as $$
  select l.* from public.wanted_posts w join public.listings l on public.listing_fits(l,w)
  where w.id = p_wanted and not pasau_private.is_blocked(w.user_id,l.seller_id)
  order by public.same_course(w.course_code,l.course_code) desc,
    ts_rank(public.listing_doc(l),public.wanted_query(w.title)) desc nulls last,
    l.bumped_at desc limit 12
$$;
create or replace function public.semester_matches()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_object_agg(s.id,coalesce((select jsonb_agg(m) from (
    select l.id,l.title,l.price_php,l.school,l.course_code,l.kind from public.listings l
    where l.status = 'active' and l.kind <> 'swap' and l.price_php <= s.budget
      and l.seller_id <> s.user_id and not pasau_private.is_blocked(s.user_id,l.seller_id)
      and (public.same_course(s.course_code,l.course_code)
        or public.listing_doc(l) @@ public.wanted_query(s.title))
    order by public.same_course(s.course_code,l.course_code) desc,(l.school=p.school) desc,
      ts_rank(public.listing_doc(l),public.wanted_query(s.title)) desc nulls last,l.price_php limit 4
  ) m),'[]'::jsonb)),'{}') from public.semester_items s join public.profiles p on p.id=s.user_id
  where s.user_id=auth.uid() and s.state='needed'
$$;
revoke execute on function public.is_blocked(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.wanted_matches(bigint) from public, anon;
grant execute on function public.wanted_matches(bigint) to authenticated;

-- The guest listing endpoints are limited to the public catalog. They never
-- expose identities or increment the seller's own counter.
create or replace function pasau_private.bump_view(p_listing bigint) returns void
language sql volatile security definer set search_path = '' as $$
  update public.listings set views = views + 1
  where id = p_listing and status <> 'removed' and seller_id is distinct from auth.uid()
$$;
create or replace function pasau_private.queue_count(p_listing bigint) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.queue_entries q
  join public.listings l on l.id = q.listing_id
  where q.listing_id = p_listing and l.status <> 'removed'
$$;

-- Small pilot tables. Each index starts with a previously unindexed foreign key.
-- Keep existing indexes, since the paused pilot is not a representative workload.
create index pickup_locations_checked_by_idx on pasau_private.pickup_locations (checked_by);
create index blocks_blocked_id_idx on public.blocks (blocked_id);
create index conversation_reads_conversation_id_idx on public.conversation_reads (conversation_id);
create index conversations_buyer_id_idx on public.conversations (buyer_id);
create index guardian_alerts_student_id_idx on public.guardian_alerts (student_id);
create index guardian_invites_student_id_idx on public.guardian_invites (student_id);
create index guardian_invites_used_by_idx on public.guardian_invites (used_by);
create index listing_photos_listing_id_idx on public.listing_photos (listing_id);
create index listings_reserved_by_idx on public.listings (reserved_by);
create index meetups_buyer_id_idx on public.meetups (buyer_id);
create index meetups_proposed_by_idx on public.meetups (proposed_by);
create index meetups_seller_id_idx on public.meetups (seller_id);
create index messages_meetup_id_idx on public.messages (meetup_id);
create index messages_sender_id_idx on public.messages (sender_id);
create index notifications_listing_id_idx on public.notifications (listing_id);
create index notifications_user_id_idx on public.notifications (user_id);
create index notifications_wanted_id_idx on public.notifications (wanted_id);
create index offers_buyer_id_idx on public.offers (buyer_id);
create index offers_offered_listing_id_idx on public.offers (offered_listing_id);
create index queue_entries_user_id_idx on public.queue_entries (user_id);
create index reports_listing_id_idx on public.reports (listing_id);
create index reports_reported_user_id_idx on public.reports (reported_user_id);
create index transactions_cancelled_by_idx on public.transactions (cancelled_by);
create index transactions_swap_listing_id_idx on public.transactions (swap_listing_id);
create index verification_requests_user_id_idx on public.verification_requests (user_id);
create index vouches_vouchee_id_idx on public.vouches (vouchee_id);
create index wanted_posts_user_id_idx on public.wanted_posts (user_id);
create index wanted_replies_listing_id_idx on public.wanted_replies (listing_id);
create index wanted_replies_user_id_idx on public.wanted_replies (user_id);

notify pgrst, 'reload schema';
