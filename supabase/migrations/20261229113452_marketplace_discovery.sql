-- Apply after the existing db scripts, including guardians.sql. Does not reopen the pilot.
begin;

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  filters jsonb not null,
  alerts boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, filters),
  check (jsonb_typeof(filters) = 'object' and octet_length(filters::text) <= 1800),
  check (filters ?& array['q','category','campus','only','course','code','year','kind','cond','min','max','sort']),
  check (jsonb_typeof(filters->'q') = 'string' and jsonb_typeof(filters->'only') = 'boolean'),
  check (filters->>'category' in ('all','books','uniforms','supplies','lab_art','electronics','dorm','others')),
  check (filters->>'campus' in ('','UC','UB','SLU','UPB','BSU','BCU','PCC','BCT')),
  check (filters->>'only' = 'false' or filters->>'campus' <> ''),
  check (filters->>'kind' in ('','free','sell','swap')),
  check (filters->>'sort' in ('new','price-asc','price-desc')),
  check ((filters->>'min') is null or filters->>'min' ~ '^[0-9]{1,10}$'),
  check ((filters->>'max') is null or filters->>'max' ~ '^[0-9]{1,10}$'),
  check ((filters->>'min')::bigint <= (filters->>'max')::bigint)
);
alter table public.saved_searches enable row level security;
revoke all on public.saved_searches from public, anon, authenticated;
grant select, delete, insert (user_id, filters, alerts), update (alerts) on public.saved_searches to authenticated;
create policy "Students manage their own searches" on public.saved_searches
  for all to authenticated
  using ((select auth.uid()) = user_id and not (select public.is_guardian()))
  with check ((select auth.uid()) = user_id and not (select public.is_guardian()));
create policy "two-step login" on public.saved_searches as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));
create index saved_searches_listening on public.saved_searches ((filters->>'category'), user_id) where alerts;

-- Expose only a count, leaving transaction records restricted to participants.
create index if not exists completed_by_seller on public.transactions (seller_id) where status = 'completed';
create or replace view public.public_profiles as
  select p.id,
    case when p.show_full_name or position(' ' in trim(p.full_name)) = 0 then trim(p.full_name)
         else split_part(trim(p.full_name), ' ', 1) || ' ' || left(reverse(split_part(reverse(trim(p.full_name)), ' ', 1)), 1) || '.'
    end as display_name,
    p.avatar_url, p.school,
    case when p.show_course_year then p.course end as course,
    case when p.show_course_year then p.year_level end as year_level,
    p.verified, p.created_at,
    (select count(*) from public.vouches v where v.vouchee_id = p.id)::int as vouch_count,
    (select count(*) from public.transactions t where t.seller_id = p.id and t.status = 'completed')::int as completed_deals
  from public.profiles p
  where not p.suspended and p.role = 'student' and (select public.mfa_ok());
revoke all on public.public_profiles from public, anon;
grant select on public.public_profiles to authenticated;

-- The existing notification trigger still classifies the other kinds. Respect the old
-- saved-item preference until a student explicitly changes the new price setting.
create or replace function public.notification_prefs()
returns trigger language plpgsql security definer set search_path = '' as $$
declare prefs jsonb;
begin
  new.kind := case
    when new.body like 'New search match:%' then 'searches'
    when new.body like 'Price drop:%' then 'price_drops'
    when new.body like 'New message%' then 'messages'
    when new.body like 'Meetup%' or new.body like 'Your meetup%' or new.body like 'Handover%' or new.body like 'Reminder:%' then 'meetups'
    when new.body like 'You moved up%' or new.body like 'Your turn%' then 'queue'
    when new.body like 'Back available%' or new.body like 'Price %' or new.body like 'Sold:%' then 'saved'
    when new.body like '%Looking For%' then 'wanted'
    else 'listings' end;
  select p.notify_prefs into prefs from public.profiles p where p.id = new.user_id;
  if coalesce(prefs ->> new.kind, case when new.kind = 'price_drops' then prefs ->> 'saved' end, 'true') = 'false' then
    return null;
  end if;
  return new;
end $$;
revoke execute on function public.notification_prefs() from public, anon, authenticated;

-- Reuse notify_savers rather than adding another price trigger.
create or replace function public.notify_savers()
returns trigger language plpgsql security definer set search_path = '' as $$
declare msg text;
begin
  if new.status = 'sold' and old.status <> 'sold' then msg := 'Sold: "' || new.title || '" is gone';
  elsif new.status = 'removed' then return new;
  elsif new.kind = 'sell' and new.price_php < old.price_php then
    msg := 'Price drop: "' || new.title || '" from ₱' || old.price_php || ' to ₱' || new.price_php;
  elsif new.status = 'active' and old.status = 'reserved' then msg := 'Back available: "' || new.title || '"';
  elsif new.kind = 'sell' and new.price_php <> old.price_php then msg := 'Price changed: "' || new.title || '" is now ₱' || new.price_php;
  end if;
  if msg is null then return new; end if;
  insert into public.notifications (user_id, body, listing_id)
  select s.user_id, msg, new.id from public.saves s
  where s.listing_id = new.id and s.user_id <> new.seller_id and s.user_id is distinct from new.reserved_by
    and not public.is_blocked(s.user_id, new.seller_id);
  return new;
end $$;
revoke execute on function public.notify_savers() from public, anon, authenticated;

-- A seller cannot read another student's private searches. Only the insert trigger
-- compares them and creates a single in-app notification per matching student.
create schema if not exists private;
create or replace function private.notify_search_matches()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  campus text;
  category_label text;
  haystack text;
begin
  if new.status <> 'active' or auth.uid() is distinct from new.seller_id then return new; end if;
  campus := upper(btrim(coalesce(substring(new.school from '\(([^()]*)\)$'), new.school, '')));
  if campus = 'UP BAGUIO' then campus := 'UPB'; end if;
  category_label := case new.category::text when 'supplies' then 'school supplies' when 'lab_art' then 'lab & art'
    when 'dorm' then 'dorm & living' else new.category::text end;
  haystack := lower(concat_ws(' ',new.title,category_label,nullif(new.size,''),nullif(new.course_code,''),
    nullif(new.kind::text,'sell'),campus,case when campus='UPB' then 'UP Baguio' end));

  insert into public.notifications (user_id, body, listing_id)
  select distinct s.user_id, 'New search match: ' || new.title, new.id
  from public.saved_searches s join public.profiles p on p.id = s.user_id
  where s.alerts and p.role = 'student' and not p.suspended
    and s.user_id <> new.seller_id and not public.is_blocked(s.user_id, new.seller_id)
    and (s.filters->>'category') in ('all',new.category::text)
    and (s.filters->>'only' = 'false' or s.filters->>'campus' = campus)
    and (s.filters->>'kind') in ('',new.kind::text)
    and (s.filters->>'cond') in ('',new.condition)
    and (s.filters->>'year') in ('',new.year_level)
    and (s.filters->>'course' = '' or lower(s.filters->>'course') = lower(regexp_replace(trim(new.program),'\s+',' ','g')))
    and strpos(regexp_replace(upper(coalesce(new.course_code,'')),'\s+','','g'), s.filters->>'code') > 0
    and ((s.filters->>'min') is null or (new.kind <> 'swap' and new.price_php >= (s.filters->>'min')::bigint))
    and ((s.filters->>'max') is null or (new.kind <> 'swap' and new.price_php <= (s.filters->>'max')::bigint))
    and not exists (
      select 1 from regexp_split_to_table(lower(s.filters->>'q'),'\s+') word
      where strpos(haystack,word) = 0
    );
  return new;
end $$;
revoke execute on function private.notify_search_matches() from public, anon, authenticated;
create trigger search_matches after insert on public.listings
  for each row execute function private.notify_search_matches();
commit;
