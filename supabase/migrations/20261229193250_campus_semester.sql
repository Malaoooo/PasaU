-- Phase 6. Run after matching.sql and the Phase 5 migration. The pilot switch is untouched.
-- Components are only sold as a single listing. Its existing row lock and one-open-tx
-- index govern all components together. There is no independently reservable child.
alter table public.listings add column bundle jsonb;
grant insert(bundle),update(bundle) on public.listings to authenticated;
create function pasau_private.check_bundle() returns trigger language plpgsql set search_path='' as $$
declare part jsonb; total bigint:=0;
begin
  if tg_op='UPDATE' and old.status<>'active' and new.bundle is distinct from old.bundle then
    raise exception 'A reserved or closed set cannot be changed.'; end if;
  if new.bundle is null then return new; end if;
  if new.kind<>'sell' or jsonb_typeof(new.bundle)<>'array' or jsonb_array_length(new.bundle) not between 2 and 12
    then raise exception 'Bundle two to twelve items for sale.'; end if;
  for part in select value from jsonb_array_elements(new.bundle) loop
    if jsonb_typeof(part->'title') is distinct from 'string' or length(trim(part->>'title')) not between 1 and 80
      or jsonb_typeof(part->'price') is distinct from 'number' or (part->>'price') !~ '^[1-9][0-9]{0,6}$'
      or (part->>'price')::int>1000000 or part-'title'-'price'<>'{}'::jsonb
      then raise exception 'Each component needs a title and whole peso price.'; end if;
    total:=total+(part->>'price')::int;
  end loop;
  if new.price_php>total then raise exception 'Bundle price exceeds the individual prices.'; end if;
  return new;
end $$;
create trigger bundle_rules before insert or update of bundle,kind,price_php on public.listings
  for each row execute function pasau_private.check_bundle();
revoke execute on function pasau_private.check_bundle from public,anon,authenticated;

alter table public.wanted_posts add column course_code text check(length(course_code)<=20),
  add column fulfilled boolean not null default false;
grant insert(course_code),update(fulfilled) on public.wanted_posts to authenticated;
create policy finish_own_request on public.wanted_posts for update to authenticated
  using (user_id=(select auth.uid()) and (select public.mfa_ok()))
  with check (user_id=(select auth.uid()) and (select public.mfa_ok()));
create index open_requests on public.wanted_posts(created_at desc) where not fulfilled;
create or replace function public.listing_doc(l public.listings) returns tsvector language sql immutable set search_path='' as $$
  select setweight(to_tsvector('english',coalesce(l.title,'')),'A') ||
    setweight(to_tsvector('english',coalesce(l.course_code,'')),'B') ||
    setweight(to_tsvector('english',coalesce((select string_agg(e->>'title',' ') from jsonb_array_elements(l.bundle) e),'')),'C');
$$;
create function public.same_course(a text,b text) returns boolean language sql immutable set search_path='' as $$
  select coalesce(length(trim(a))>0 and regexp_replace(upper(a),'[^A-Z0-9]','','g')=regexp_replace(upper(b),'[^A-Z0-9]','','g'),false)
$$;
create or replace function public.listing_fits(l public.listings,w public.wanted_posts)
returns boolean language sql stable set search_path='' as $$
 select not w.fulfilled and l.status='active' and l.seller_id<>w.user_id
  and (w.category is null or l.category=w.category) and (w.school is null or l.school=w.school)
  and (w.max_price_php is null or (l.kind<>'swap' and l.price_php<=w.max_price_php))
  and (public.same_course(w.course_code,l.course_code) or coalesce(public.listing_doc(l) @@ public.wanted_query(w.title),false))
$$;
create or replace function public.wanted_matches(p_wanted bigint) returns setof public.listings
language sql stable set search_path='' as $$
 select l.* from public.wanted_posts w join public.listings l on public.listing_fits(l,w)
 where w.id=p_wanted and not public.is_blocked(w.user_id,l.seller_id)
 order by public.same_course(w.course_code,l.course_code) desc,
  ts_rank(public.listing_doc(l),public.wanted_query(w.title)) desc nulls last,l.bumped_at desc limit 12
$$;
revoke execute on function public.same_course from public,anon;
grant execute on function public.same_course to authenticated;

create table public.semester_items(
 id bigint generated always as identity primary key,
 user_id uuid not null default auth.uid() references public.profiles on delete cascade,
 title text not null check(length(trim(title)) between 2 and 60),
 budget int not null check(budget between 0 and 1000000),
 spent int check(spent between 0 and 1000000),
 state text not null default 'needed' check(state in ('needed','reserved','acquired')),
 course_code text check(length(course_code)<=20),created_at timestamptz not null default now(),
 check ((state='acquired')=(spent is not null))
);
create index semester_owner on public.semester_items(user_id,created_at desc);
alter table public.semester_items enable row level security;
revoke all on public.semester_items from public,anon,authenticated;
grant select,delete,insert(title,budget,course_code,state,spent),update(title,budget,course_code,state,spent)
 on public.semester_items to authenticated;
create policy own_checklist on public.semester_items for all to authenticated
 using(user_id=(select pasau_private.student())) with check(user_id=(select pasau_private.student()));
create function public.semester_matches() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_object_agg(s.id,coalesce((select jsonb_agg(m) from (
   select l.id,l.title,l.price_php,l.school,l.course_code,l.kind from public.listings l
   where l.status='active' and l.kind<>'swap' and l.price_php<=s.budget and l.seller_id<>s.user_id
    and not public.is_blocked(s.user_id,l.seller_id)
    and (public.same_course(s.course_code,l.course_code) or public.listing_doc(l) @@ public.wanted_query(s.title))
   order by public.same_course(s.course_code,l.course_code) desc,(l.school=p.school) desc,
     ts_rank(public.listing_doc(l),public.wanted_query(s.title)) desc nulls last,l.price_php limit 4
 ) m),'[]'::jsonb)),'{}') from public.semester_items s join public.profiles p on p.id=s.user_id
 where s.user_id=auth.uid() and s.state='needed'
$$;
revoke execute on function public.semester_matches from public,anon;
grant execute on function public.semester_matches to authenticated;
-- Include checklist entries in the private download without exporting device registration secrets.
alter function pasau_private.my_export() rename to export_before_semester;
revoke execute on function pasau_private.export_before_semester from public,anon,authenticated;
create function pasau_private.my_export() returns jsonb language sql stable security definer set search_path='' as $$
 select pasau_private.export_before_semester() || jsonb_build_object('semester_items',coalesce(
  (select jsonb_agg(s) from public.semester_items s where s.user_id=auth.uid()),'[]'))
$$;
revoke execute on function pasau_private.my_export from public,anon;
grant execute on function pasau_private.my_export to authenticated;
create or replace function public.my_export() returns jsonb language sql security invoker set search_path=''
 as $$select pasau_private.my_export()$$;

-- Capture original prices and quantities at handover, independent of future edits.
alter table public.transactions add column retail_snapshot int,add column units int;
update public.transactions t set units=1,retail_snapshot=l.retail_php from public.listings l
 where t.listing_id=l.id and t.handed_over_at is not null;
create function pasau_private.record_reuse() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.handed_over_at is not null and old.handed_over_at is null then
   select retail_php,coalesce(jsonb_array_length(bundle),1) into new.retail_snapshot,new.units from public.listings where id=new.listing_id;
 end if;
 return new;
end $$;
create trigger record_reuse before update of handed_over_at on public.transactions
 for each row execute function pasau_private.record_reuse();
revoke execute on function pasau_private.record_reuse from public,anon,authenticated;
create function pasau_private.campus_stats() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform pasau_private.member(true);
 with activity as (
  select seller_id as uid from public.listings where created_at>=now()-interval '30 days'
  union select user_id from public.wanted_posts where created_at>=now()-interval '30 days'
  union select sender_id from public.messages where created_at>=now()-interval '30 days'
  union select buyer_id from public.transactions where updated_at>=now()-interval '30 days'
  union select seller_id from public.transactions where updated_at>=now()-interval '30 days'
 ), closed as (
  select * from public.transactions where status='completed' and handed_over_at is not null
 )
 select jsonb_build_object(
  'campuses',(select jsonb_object_agg(school,n) from (select school,count(*) n from public.profiles join activity on id=uid
    where role='student' and not suspended group by school) a),
  'categories',(select jsonb_object_agg(category,n) from (select category,count(*) n from public.listings where status='active' group by category) a),
  'requests',(select jsonb_object_agg(title,n) from (select lower(trim(title)) title,count(*) n from public.wanted_posts
    where not fulfilled group by 1 order by 2 desc,1 limit 10) a),
  'unfilled',(select count(*) from public.wanted_posts where not fulfilled),
  'handovers',count(*),'units',coalesce(sum(coalesce(units,1)),0),
  'priced',count(*) filter(where retail_snapshot is not null and kind<>'swap'),
  'savings',coalesce(sum(greatest(0,retail_snapshot-coalesce(price_php,0))) filter(where retail_snapshot is not null and kind<>'swap'),0)
 ) into result from closed;
 return result;
end $$;
create function public.campus_stats() returns jsonb language sql stable security invoker set search_path=''
 as $$select pasau_private.campus_stats()$$;
revoke execute on function public.campus_stats,pasau_private.campus_stats from public,anon;
grant execute on function public.campus_stats,pasau_private.campus_stats to authenticated;

grant execute on function pasau_private.student() to authenticated;
-- Devices receive only the category. The private message is read after login.
create table pasau_private.devices(
 id bigint generated always as identity primary key, user_id uuid not null references public.profiles on delete cascade,
 endpoint text unique not null, keys jsonb not null, quiet_from time, quiet_to time, locale text not null default 'en'
);
create index device_owner on pasau_private.devices(user_id);
create table pasau_private.delivery(
 id bigint generated always as identity primary key, device bigint not null references pasau_private.devices on delete cascade,
 notification bigint not null references public.notifications on delete cascade,
 due timestamptz not null default now(), tries int not null default 0,
 unique(device,notification)
);
create index push_due on pasau_private.delivery(due);
create index push_notice on pasau_private.delivery(notification);
alter table pasau_private.devices enable row level security;
alter table pasau_private.delivery enable row level security;
revoke all on pasau_private.devices,pasau_private.delivery from public,anon,authenticated;
create function pasau_private.device_settings(p_action text,p_endpoint text,p_keys jsonb,p_from time,p_to time,p_lang text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.member(); d pasau_private.devices;
begin
 if p_action='remove' then
   delete from pasau_private.devices where user_id=me and endpoint=p_endpoint;
   return null;
 elsif p_action='save' then
   if p_endpoint is null or length(p_endpoint)>2048 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[a-zA-Z0-9%_:./?=&-]+$'
     or coalesce(p_keys->>'p256dh','') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_keys->>'auth','') !~ '^[A-Za-z0-9_-]{22}$'
     or (p_from is null)<>(p_to is null) or p_from=p_to or p_lang not in ('en','fil')
     then raise exception 'Check device registration and quiet hours.'; end if;
   insert into pasau_private.devices as old_device(user_id,endpoint,keys,quiet_from,quiet_to,locale)
    values(me,p_endpoint,jsonb_build_object('auth',p_keys->>'auth','p256dh',p_keys->>'p256dh'),p_from,p_to,p_lang)
    on conflict(endpoint) do update set keys=excluded.keys,quiet_from=p_from,quiet_to=p_to,locale=p_lang
    where old_device.user_id=me;
   if not found then raise exception 'Unsubscribe the previous account on this device first.'; end if;
 elsif p_action<>'read' then raise exception 'Unknown action.'; end if;
 select * into d from pasau_private.devices where user_id=me and endpoint=p_endpoint;
 if found then return jsonb_build_object('start',d.quiet_from,'end',d.quiet_to); end if;
 return null;
end $$;
create function public.device_settings(p_action text,p_endpoint text,p_keys jsonb default null,p_from time default null,p_to time default null,p_lang text default 'en')
returns jsonb language sql security invoker set search_path='' as $$select pasau_private.device_settings(p_action,p_endpoint,p_keys,p_from,p_to,p_lang)$$;
revoke execute on function public.device_settings,pasau_private.device_settings from public,anon;
grant execute on function public.device_settings,pasau_private.device_settings to authenticated;
create function pasau_private.awake(d pasau_private.devices,t time) returns boolean language sql immutable set search_path='' as $$
 select d.quiet_from is null or case when d.quiet_from<d.quiet_to then t<d.quiet_from or t>=d.quiet_to
 else t>=d.quiet_to and t<d.quiet_from end
$$;
create function pasau_private.enqueue_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into pasau_private.delivery(device,notification)
 select d.id,new.id from pasau_private.devices d where d.user_id=new.user_id
 and pasau_private.awake(d,(now() at time zone 'Asia/Manila')::time);
 return new;
end $$;
create trigger push_notice after insert on public.notifications for each row execute function pasau_private.enqueue_notice();
revoke execute on function pasau_private.awake,pasau_private.enqueue_notice from public,anon,authenticated;
-- Worker credentials can lease a small batch, acknowledge delivery and retire expired devices.
create function pasau_private.push_jobs(p_done bigint[],p_gone bigint[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is not null then raise exception 'Worker only'; end if;
 if p_done is not null then
  delete from pasau_private.devices where id in (select device from pasau_private.delivery where id=any(p_gone));
  delete from pasau_private.delivery where id=any(p_done);
  return '[]';
 end if;
 delete from pasau_private.delivery j using public.notifications n,pasau_private.devices d,public.profiles p
  where n.id=j.notification and d.id=j.device and p.id=d.user_id and (n.read or p.suspended or n.user_id<>d.user_id
   or n.created_at<now()-interval '2 hours' or j.tries>=4 or p.notify_prefs->>n.kind='false'
   or not pasau_private.awake(d,(now() at time zone 'Asia/Manila')::time));
 with batch as (select id from pasau_private.delivery where due<=now() order by due limit 40 for update skip locked),
 leased as (update pasau_private.delivery j set tries=tries+1,due=now()+interval '2 minutes' from batch where j.id=batch.id returning j.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',j.id,'endpoint',d.endpoint,'keys',d.keys,'kind',n.kind,'lang',d.locale)),'[]')
 into result from leased j join pasau_private.devices d on d.id=j.device join public.notifications n on n.id=j.notification;
 return result;
end $$;
create function public.push_jobs(p_done bigint[] default null,p_gone bigint[] default null) returns jsonb language sql security invoker set search_path=''
 as $$select pasau_private.push_jobs(p_done,p_gone)$$;
revoke execute on function pasau_private.push_jobs,public.push_jobs from public,anon,authenticated;
grant usage on schema pasau_private to service_role;
grant execute on function pasau_private.push_jobs,public.push_jobs to service_role;


-- A closed request must also reject replies from a stale tab.
create policy open_requests_only on public.wanted_replies as restrictive for insert to authenticated
 with check (exists(select from public.wanted_posts w where w.id=wanted_id and not w.fulfilled and w.user_id<>auth.uid()
   and not public.is_blocked(w.user_id,auth.uid())));
create function pasau_private.newly_matching() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='active' then
    insert into public.notifications(user_id,body,listing_id,wanted_id)
    select w.user_id,'New match for your Looking For post "'||w.title||'": '||new.title,new.id,w.id
    from public.wanted_posts w where not w.fulfilled and public.listing_fits(new,w) and not public.listing_fits(old,w)
    and not public.is_blocked(w.user_id,new.seller_id)
    and not exists(select from public.notifications n where n.user_id=w.user_id and n.wanted_id=w.id and n.listing_id=new.id
      and n.created_at>now()-interval '1 hour');
  end if;
  return new;
end $$;
revoke execute on function pasau_private.newly_matching from public,anon,authenticated;
create trigger newly_matching after update of status,category,price_php,school,title,course_code,bundle on public.listings
  for each row execute function pasau_private.newly_matching();

-- Count recent saves on campus without returning any student identifiers.
create index if not exists saves_on_item_by_date on public.saves(listing_id,created_at desc);
create function pasau_private.campus_trends() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=pasau_private.student();
begin
 return coalesce((select jsonb_agg(id order by n desc,id) from (
  select l.id,count(*) n from public.listings l join public.saves s on s.listing_id=l.id
   where l.school=(select school from public.profiles where id=me) and l.status='active' and l.seller_id<>me
   and not public.is_blocked(l.seller_id,me) and s.created_at>=now()-interval '7 days'
   and s.user_id<>l.seller_id group by l.id order by n desc,l.id limit 4
 ) recent),'[]');
end $$;
create function public.campus_trends() returns jsonb language sql stable security invoker set search_path=''
 as $$select pasau_private.campus_trends()$$;
revoke execute on function pasau_private.campus_trends,public.campus_trends from public,anon;
grant execute on function pasau_private.campus_trends,public.campus_trends to authenticated;

-- Supersede the optional legacy reminder job under the same cron name.
alter table public.meetups add column if not exists reminded_at timestamptz;
create index due_meetup_reminder on public.meetups(meet_at) where status='accepted' and reminded_at is null;
create function pasau_private.remind_due() returns void language sql security invoker set search_path='' as $$
 with due as (
   update public.meetups set reminded_at=now()
   where not public.pasau_locked() and status='accepted' and reminded_at is null and meet_at between now() and now()+interval '1 hour'
   returning *
 )
 insert into public.notifications(user_id,listing_id,body)
 select who.id,m.listing_id,'Reminder: meetup for "'||l.title||'" at '||m.spot||', '||
  to_char(m.meet_at at time zone 'Asia/Manila','HH12:MI AM')
 from due m join public.listings l on l.id=m.listing_id
 cross join lateral (values (m.buyer_id),(m.seller_id)) who(id)
$$;
revoke execute on function pasau_private.remind_due from public,anon,authenticated;
do $$
begin
 if exists(select from pg_extension where extname='pg_cron') then
  perform cron.schedule('unicycle-meetup-reminders','*/5 * * * *','select pasau_private.remind_due()');
 end if;
end $$;
