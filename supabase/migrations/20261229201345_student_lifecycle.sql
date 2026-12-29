-- Keep reservations linked to a single checklist entry. Only the transaction trigger
-- writes the link. A manual progress edit releases the automatic link.
alter table public.semester_items add column deal_id bigint references public.transactions on delete set null;
create unique index checklist_deal on public.semester_items(deal_id) where deal_id is not null;
create index open_semester_needs on public.semester_items(user_id) where state='needed';
create index campus_living_listings on public.listings(school,bumped_at desc,id) where status in ('active','reserved');
create index confirmed_sales on public.transactions(listing_id,handed_over_at desc) where status='completed' and handed_over_at is not null;
create index seller_items on public.listings(seller_id,bumped_at desc);
create function pasau_private.checklist_manual() returns trigger language plpgsql set search_path='' as $$
begin
 if old.deal_id is not null and new.deal_id=old.deal_id and new.state<>old.state then new.deal_id:=null; end if;
 return new;
end $$;
create trigger manual_progress before update of state on public.semester_items
 for each row execute function pasau_private.checklist_manual();

create function pasau_private.checklist_sync() returns trigger language plpgsql security definer set search_path='' as $$
declare item public.listings; matched bigint;
begin
 if tg_op='DELETE' then
   update public.semester_items set state='needed',deal_id=null where deal_id=old.id and state='reserved';
   return old;
 end if;
 if new.status='reserved' and tg_op='INSERT' and new.kind<>'swap' then
   select * into item from public.listings where id=new.listing_id;
   -- No guessing from the course alone. Ambiguous matches stay manual.
   select min(s.id) into matched from public.semester_items s
    where s.user_id=new.buyer_id and s.state='needed'
    and (nullif(trim(s.course_code),'') is null or public.same_course(s.course_code,item.course_code))
    and (lower(trim(s.title))=lower(trim(item.title)) or
       (public.listing_doc(item) @@ public.wanted_query(s.title) and
        (public.same_course(s.course_code,item.course_code) or
          to_tsvector('english',item.title) @@ plainto_tsquery('english',s.title))))
    having count(*)=1;
   update public.semester_items set state='reserved',deal_id=new.id where id=matched and state='needed';
 elsif new.status in ('cancelled','completed') then
   if new.status='completed' and new.handed_over_at is not null then
     update public.semester_items set state='acquired',spent=coalesce(new.price_php,0),deal_id=null
      where deal_id=new.id and state='reserved';
   else
     update public.semester_items set state='needed',deal_id=null where deal_id=new.id and state='reserved';
   end if;
 end if;
 return new;
end $$;
create trigger checklist_progress after insert or update of status on public.transactions
 for each row execute function pasau_private.checklist_sync();
create trigger release_checklist before delete on public.transactions for each row execute function pasau_private.checklist_sync();
revoke execute on function pasau_private.checklist_sync,pasau_private.checklist_manual from public,anon,authenticated;

-- Option sets belong to the existing participant-only meetup. An accepted
-- appointment remains valid while a proposed change awaits the other person.
alter table public.meetups add column choices timestamptz[], add column choice_spot text,
 add column suggested_by uuid references public.profiles on delete set null, add column choice_key uuid;
create index meetup_suggested_by on public.meetups(suggested_by) where suggested_by is not null;
create function pasau_private.meetup_options(p_action text,p_listing bigint,p_expected bigint,p_key uuid,p_spot text,p_times timestamptz[],p_time timestamptz)
returns bigint language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.student(); l public.listings; m public.meetups; mid bigint;
begin
 select * into l from public.listings where id=p_listing for update;
 if not found or l.status<>'reserved' or l.reserved_by is null or me not in (l.seller_id,l.reserved_by)
    or public.is_blocked(l.seller_id,l.reserved_by) then raise exception 'Reservation unavailable.'; end if;
 select * into m from public.meetups where listing_id=l.id and buyer_id=l.reserved_by and status in ('proposed','accepted')
 order by id desc limit 1 for update;
 if m.id is distinct from p_expected or m.choice_key is distinct from p_key then raise exception 'The schedule changed. Refresh and try again.'; end if;
 mid:=m.id;
 if p_action='suggest' then
   if coalesce(cardinality(p_times),0) not between 1 and 3 or array_ndims(p_times)<>1
     or (select count(distinct v) from unnest(p_times) v where v>now() and v<=now()+interval '365 days')<>cardinality(p_times)
     or coalesce(length(trim(p_spot)),0) not between 2 and 80 then raise exception 'Choose distinct future times and a pickup spot.'; end if;
   if m.status is distinct from 'accepted' then
     mid:=public.propose_meetup(l.id,p_spot,p_times[1]);
   end if;
   update public.meetups set choices=p_times,choice_spot=p_spot,suggested_by=me,choice_key=gen_random_uuid() where id=mid;
   if m.status='accepted' or cardinality(p_times)>1 then
     perform public.post_meetup_message(l.id,l.reserved_by,me,mid,'Pickup options available. Open the listing to review the times.');
   end if;
 elsif p_action='choose' and m.choice_key is not null then
   if me=m.suggested_by or p_time is null or p_time<=now() or not (p_time=any(m.choices)) then raise exception 'Choose an available time from the other student.'; end if;
   update public.meetups set meet_at=p_time,spot=m.choice_spot,reminded_at=null,
      choices=null,choice_key=null,choice_spot=null,suggested_by=null where id=mid;
   if m.status='proposed' then perform public.accept_meetup(mid);
   else perform public.post_meetup_message(l.id,l.reserved_by,me,mid,'Meetup rescheduled: '||m.choice_spot||', '||to_char(p_time at time zone 'Asia/Manila','Mon DD, HH12:MI AM')); end if;
 elsif p_action='dismiss' and m.choice_key is not null then
   update public.meetups set choices=null,choice_key=null,choice_spot=null,suggested_by=null where id=mid;
   if m.status='proposed' then perform public.cancel_meetup(mid);
   else perform public.post_meetup_message(l.id,l.reserved_by,me,mid,'Reschedule closed. Original meetup unchanged.'); end if;
 else raise exception 'Options unavailable.'; end if;
 return mid;
end $$;
create function public.meetup_options(p_action text,p_listing bigint,p_expected bigint default null,p_key uuid default null,
 p_spot text default null,p_times timestamptz[] default null,p_time timestamptz default null)
returns bigint language sql security invoker set search_path='' as $$
 select pasau_private.meetup_options(p_action,p_listing,p_expected,p_key,p_spot,p_times,p_time)
$$;
-- Accepting the primary time from an older chat client clears pending options.
create function pasau_private.close_schedule() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status is distinct from new.status then
  new.choices:=null; new.choice_key:=null; new.choice_spot:=null; new.suggested_by:=null;
 end if;
 return new;
end $$;
create trigger close_choices before update of status on public.meetups for each row execute function pasau_private.close_schedule();
revoke execute on function pasau_private.close_schedule from public,anon,authenticated;
revoke execute on function public.meetup_options,pasau_private.meetup_options from public,anon;
grant execute on function public.meetup_options,pasau_private.meetup_options to authenticated;
-- Only aggregated campus demand and historical price ranges reach students.
create function pasau_private.market_pulse(p_school text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=pasau_private.student(); result jsonb;
begin
 with visible as (
  select school,lower(trim(title)) as label,category from public.wanted_posts w where not fulfilled
   and not public.is_blocked(w.user_id,me)
 ), demand as (
  select label,count(*) as n from visible where school=p_school or school is null
  group by label order by n desc,label limit 6
 ), prices as (
  select l.category,min(t.price_php) as low,max(t.price_php) as high,count(*) as n
  from public.transactions t join public.listings l on l.id=t.listing_id
  where l.school=p_school and t.kind='sell' and t.price_php>0 and t.status='completed'
   and t.handed_over_at>=now()-interval '90 days' and coalesce(t.units,1)=1
  group by l.category having count(distinct t.listing_id)>=5 and count(distinct t.seller_id)>=3
 )
 select jsonb_build_object('demand',coalesce((select jsonb_agg(d order by n desc,label) from demand d),'[]'),
  'prices',coalesce((select jsonb_agg(p order by n desc,category) from prices p),'[]'),
  'campuses',coalesce((select jsonb_agg(c order by n desc,school) from
    (select school,count(*) as n from visible where school is not null group by school) c),'[]'))
 into result;
 return result;
end $$;
create function public.market_pulse(p_school text) returns jsonb language sql security invoker set search_path=''
 as $$select pasau_private.market_pulse(p_school)$$;
revoke execute on function public.market_pulse,pasau_private.market_pulse from public,anon;
grant execute on function public.market_pulse,pasau_private.market_pulse to authenticated;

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
    and (coalesce(s.filters->>'spec','')='' or lower(trim(new.size))=lower(trim(s.filters->>'spec')))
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
-- Keep the public view in invoker mode. Only the explicitly masked columns
-- can be read beyond the viewer's own RLS-protected profile.
create function pasau_private.storefront_profiles()
returns table(id uuid,display_name text,avatar_url text,school text,course text,year_level text,
 verified boolean,created_at timestamptz,vouch_count int,completed_deals int)
language sql stable security definer set search_path='' as $$
  select p.id,
    case when p.show_full_name or position(' ' in trim(p.full_name))=0 then trim(p.full_name)
      else split_part(trim(p.full_name),' ',1)||' '||left(reverse(split_part(reverse(trim(p.full_name)),' ',1)),1)||'.' end,
    p.avatar_url,p.school,case when p.show_course_year then p.course end,case when p.show_course_year then p.year_level end,
    p.verified,p.created_at,(select count(*)::int from public.vouches v where v.vouchee_id=p.id),
    (select count(*)::int from public.transactions t where t.seller_id=p.id and t.status='completed')
  from public.profiles p where not p.suspended and p.role='student'
    and (select auth.uid()) is not null and (select public.mfa_ok())
$$;
revoke execute on function pasau_private.storefront_profiles from public,anon;
grant execute on function pasau_private.storefront_profiles to authenticated;
create or replace view public.public_profiles with (security_invoker=true) as
 select * from pasau_private.storefront_profiles();
revoke all on public.public_profiles from public,anon;
grant select on public.public_profiles to authenticated;
