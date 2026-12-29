-- Apply after marketplace_discovery, with the legacy deals, chat, guardians and MFA scripts installed.
-- Internal writers take the listing lock first. The browser only sees RPCs for its own activity.
create schema if not exists pasau_private;
revoke all on schema pasau_private from public, anon;
grant usage on schema pasau_private to authenticated;

create table pasau_private.deal_rules (
  singleton boolean primary key default true check (singleton),
  hold_time interval not null default interval '24 hours',
  warn_before interval not null default interval '1 hour',
  check_after interval not null default interval '14 days',
  check (hold_time > warn_before and warn_before >= interval '5 minutes' and check_after > interval '0')
);
insert into pasau_private.deal_rules default values;
revoke all on pasau_private.deal_rules from public, anon, authenticated;
alter table pasau_private.deal_rules enable row level security;

alter table public.listings add column availability_checked_at timestamptz, add column availability_asked_at timestamptz;
alter table public.transactions add column hold_until timestamptz, add column warned_at timestamptz,
  add column handed_over_at timestamptz, add column item_title text;
alter table public.offers add column counter_php int check (counter_php > 0);
create index tx_due on public.transactions(hold_until) where status = 'reserved';
create index tx_seller on public.transactions(seller_id, status);
create index tx_buyer on public.transactions(buyer_id, status);
create index saves_per_listing on public.saves(listing_id);
create index pending_deal_offers on public.offers(listing_id, buyer_id) where status = 'pending';
create index accepted_meetups on public.meetups(listing_id, buyer_id) where status = 'accepted';
create index availability_due on public.listings((coalesce(availability_checked_at, bumped_at, created_at))) where status = 'active';

-- Existing holds never acquire a timer merely because the site was upgraded.
update public.transactions t set item_title=l.title
from public.listings l where l.id=t.listing_id;
update public.transactions t set handed_over_at=t.updated_at where status='completed'
  and exists(select from public.meetups m where m.listing_id=t.listing_id and m.buyer_id=t.buyer_id
    and m.status='done' and m.created_at between t.created_at and t.updated_at);

create function pasau_private.tx_clock() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    select title into new.item_title from public.listings where id=new.listing_id;
  end if;
  if new.status<>'reserved' or public.pasau_locked() then new.hold_until:=null;
  elsif tg_op='INSERT' or old.status<>'reserved' then
    new.hold_until:=now()+(select hold_time from pasau_private.deal_rules);
    new.warned_at:=null;
  end if;
  return new;
end $$;
create trigger deal_clock before insert or update of status on public.transactions
  for each row execute function pasau_private.tx_clock();

-- Record a receipt only on code confirmation. Changing a listing to sold manually is not a handover.
create function pasau_private.meetup_change() returns trigger language plpgsql security definer set search_path='' as $$
declare l public.listings;
begin
  if new.status in ('accepted','done','proposed') then
    select * into l from public.listings where id=new.listing_id for update;
    if l.status<>'reserved' or l.reserved_by is distinct from new.buyer_id
       or l.seller_id<>new.seller_id or (tg_op='UPDATE' and old.status<>case when new.status='done' then 'accepted' else 'proposed' end)
       or exists(select from public.transactions where listing_id=l.id and status='reserved' and hold_until<=now())
       then raise exception 'This reservation is no longer active.'; end if;
  end if;
  if new.status='done' then
    update public.transactions set handed_over_at=now(), item_title=l.title
      where listing_id=l.id and buyer_id=new.buyer_id and status='meetup';
  elsif new.status='cancelled' and old.status='accepted' then
    update public.transactions set status='reserved',updated_at=now()
      where listing_id=new.listing_id and buyer_id=new.buyer_id and status='meetup';
  end if;
  return new;
end $$;
create trigger adjust_deal before insert or update of status on public.meetups for each row execute function pasau_private.meetup_change();

-- Restrict offer writes to the validated path. One active negotiation per buyer per listing.
revoke insert, update, delete on public.offers from public, anon, authenticated;
create function pasau_private.student() returns uuid language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
  if me is null or not public.mfa_ok() or not exists(
    select from public.profiles where id=me and role='student' and not suspended
  ) then raise exception 'Sign in with an active student account.'; end if;
  return me;
end $$;

create function pasau_private.negotiate(p_action text,p_listing bigint,p_offer bigint,p_amount int,p_swap bigint)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.student(); l public.listings; o public.offers; other uuid; msg text; amount int;
begin
  select * into l from public.listings where id=p_listing for update;
  if not found or l.status<>'active' then raise exception 'This listing is no longer available.'; end if;
  if p_action='send' then
    if me=l.seller_id or l.kind='free' or (p_swap is null and (l.kind<>'sell' or p_amount is null
      or p_amount<1 or p_amount>=l.price_php)) or (p_swap is not null and p_amount is not null)
      then raise exception 'Choose a valid item or offer below the asking price.'; end if;
    if p_swap is not null and not exists(select from public.listings where id=p_swap and seller_id=me and status='active')
      then raise exception 'Choose one of your available listings.'; end if;
    if exists(select from public.offers where listing_id=l.id and buyer_id=me and status='pending')
      then raise exception 'You already have an open offer.'; end if;
    other:=l.seller_id;
    insert into public.offers(listing_id,buyer_id,amount_php,offered_listing_id) values(l.id,me,p_amount,p_swap);
    msg:=case when p_swap is null then 'New offer of ₱'||p_amount else 'New swap offer' end;
  else
    select * into o from public.offers where id=p_offer and listing_id=l.id and status='pending' for update;
    if not found or me not in (l.seller_id,o.buyer_id) then raise exception 'This offer is no longer open.'; end if;
    other:=case when me=l.seller_id then o.buyer_id else l.seller_id end;
    if p_action='withdraw' and me=o.buyer_id then
      update public.offers set status='withdrawn' where id=o.id;
      msg:='Offer withdrawn';
    elsif (o.counter_php is null and me<>l.seller_id) or (o.counter_php is not null and me<>o.buyer_id) then
      raise exception 'Waiting for the other student to respond.';
    elsif p_action='counter' and me=l.seller_id and o.amount_php is not null and p_amount>o.amount_php and p_amount<=l.price_php then
      update public.offers set counter_php=p_amount where id=o.id;
      msg:='New counteroffer of ₱'||p_amount;
    elsif p_action='decline' then
      update public.offers set status='declined' where id=o.id;
      msg:='Offer declined';
    elsif p_action='accept' then
      amount:=coalesce(o.counter_php,o.amount_php);
      if o.offered_listing_id is not null then
        if not exists(select from public.listings where id=o.offered_listing_id and seller_id=o.buyer_id and status='active' for update)
          then raise exception 'That swap item is no longer available.'; end if;
      elsif amount is null or l.kind<>'sell' or amount>l.price_php then raise exception 'Check the current asking price.'; end if;
      update public.offers set status='accepted' where id=o.id;
      update public.listings set status='reserved',reserved_by=o.buyer_id where id=l.id;
      perform public.open_tx(l.id,o.buyer_id,o.offered_listing_id);
      update public.transactions set price_php=amount,kind=case when o.offered_listing_id is null then l.kind else 'swap' end
        where listing_id=l.id and buyer_id=o.buyer_id and status='reserved';
      msg:='Offer accepted';
    else raise exception 'Check the offer and amount.'; end if;
  end if;
  if public.is_blocked(me,other) or not exists(select from public.profiles where id=other and role='student' and not suspended)
    then raise exception 'This student is unavailable.'; end if;
  insert into public.notifications(user_id,listing_id,body) values(other,l.id,msg||' for “'||l.title||'”');
end $$;
create function public.negotiate(p_action text,p_listing bigint,p_offer bigint default null,p_amount int default null,p_swap bigint default null)
returns void language sql security invoker set search_path='' as $$
  select pasau_private.negotiate(p_action,p_listing,p_offer,p_amount,p_swap);
$$;
-- Keep the old accept endpoint subject to the same checks on the seller's turn.
create or replace function public.accept_offer(p_offer bigint) returns void language sql security invoker set search_path='' as $$
  select public.negotiate('accept',(select listing_id from public.offers where id=p_offer),p_offer);
$$;
create function pasau_private.close_offers() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.offers set status='declined' where listing_id=new.id and status='pending';
  return new;
end $$;
create trigger close_offers after update of status on public.listings for each row
  when (old.status='active' and new.status<>'active') execute function pasau_private.close_offers();

create function pasau_private.seller_stats() returns jsonb language sql stable security definer set search_path='' as $$
  with mine as (select pasau_private.student() as id)
  select jsonb_build_object(
    'completed', (select count(*) from public.transactions where seller_id=(select id from mine) and status='completed'),
    'sales', (select coalesce(sum(price_php),0) from public.transactions where seller_id=(select id from mine)
      and status='completed' and kind='sell' and swap_listing_id is null),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id',l.id,'saves',(select count(*) from public.saves where listing_id=l.id and user_id<>l.seller_id),
      'offers',(select count(*) from public.offers where listing_id=l.id and status='pending'),
      'due',not public.pasau_locked() and l.status='active' and coalesce(l.availability_checked_at,l.bumped_at,l.created_at)<=now()-r.check_after
    )) from public.listings l cross join pasau_private.deal_rules r where l.seller_id=(select id from mine)), '[]'::jsonb)
  );
$$;
create function public.seller_stats() returns jsonb language sql security invoker set search_path='' as $$
  select pasau_private.seller_stats();
$$;

create function pasau_private.check_listing(p_listing bigint) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.student();
begin
  update public.listings set availability_checked_at=now(),availability_asked_at=null
  where id=p_listing and seller_id=me and status='active';
  if not found then raise exception 'Only the seller can confirm an available listing.'; end if;
end $$;
create function public.check_listing(p_listing bigint) returns void language sql security invoker set search_path='' as $$
  select pasau_private.check_listing(p_listing);
$$;

create function pasau_private.arrival(p_meetup bigint,p_update text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.student(); m public.meetups;
begin
  select * into m from public.meetups where id=p_meetup and status='accepted' and me in (buyer_id,seller_id) for update;
  if not found or public.is_blocked(m.buyer_id,m.seller_id) then raise exception 'This meetup is no longer available.'; end if;
  if p_update is null or p_update not in ('On my way','I’m here','Running late') then raise exception 'Invalid update.'; end if;
  perform public.post_meetup_message(m.listing_id,m.buyer_id,me,m.id,p_update);
end $$;
create function public.arrival(p_meetup bigint,p_update text) returns void language sql security invoker set search_path='' as $$
  select pasau_private.arrival(p_meetup,p_update);
$$;

-- Automatic release never depends on a phone staying connected. Skip locked rows and recheck after locking.
create function pasau_private.deal_maintenance() returns void language plpgsql security definer set search_path='' as $$
declare r pasau_private.deal_rules; t public.transactions; l public.listings; nxt uuid;
begin
  if public.pasau_locked() then return; end if;
  select * into strict r from pasau_private.deal_rules;
  for l in select a.* from public.listings a join public.transactions b on b.listing_id=a.id
    where a.status='reserved' and b.status='reserved' and a.reserved_by=b.buyer_id and b.hold_until<=now()+r.warn_before
    and (b.warned_at is null or b.hold_until<=now()) order by b.hold_until limit 500 for update of a skip locked
  loop
    select * into t from public.transactions where listing_id=l.id and buyer_id=l.reserved_by and status='reserved' for update;
    if not found or t.hold_until is null or exists(select from public.meetups where listing_id=l.id and status='accepted') then continue; end if;
    if t.hold_until<=now() then
      update public.meetups set status='cancelled' where listing_id=l.id and status='proposed';
      update public.transactions set status='cancelled',updated_at=now() where id=t.id;
      select q.user_id into nxt from public.queue_entries q join public.profiles p on p.id=q.user_id
        where q.listing_id=l.id and not p.suspended and p.role='student' and not public.is_blocked(q.user_id,l.seller_id)
        and q.user_id not in (l.seller_id,l.reserved_by) order by q.created_at,q.user_id limit 1 for update of q;
      if nxt is not null then
        delete from public.queue_entries where listing_id=l.id and user_id=nxt;
        update public.listings set reserved_by=nxt where id=l.id;
        perform public.open_tx(l.id,nxt);
        insert into public.notifications(user_id,body,listing_id) values(nxt,'Your turn to reserve “'||l.title||'”. Arrange a meetup.',l.id);
      else
        update public.listings set status='active',reserved_by=null where id=l.id;
      end if;
      insert into public.notifications(user_id,listing_id,body)
        select u,l.id,'Reservation expired for “'||l.title||'”' from unnest(array[t.buyer_id,t.seller_id]) as u;
    elsif t.warned_at is null and t.hold_until<=now()+r.warn_before then
      update public.transactions set warned_at=now() where id=t.id;
      insert into public.notifications(user_id,listing_id,body)
        select u,l.id,'Reserve ends at '||to_char(t.hold_until at time zone 'Asia/Manila','Mon DD, HH12:MI AM')||
          ' for “'||l.title||'”. Confirm a meetup to keep it.' from unnest(array[t.buyer_id,t.seller_id]) as u;
    end if;
  end loop;
  for l in select * from public.listings where status='active'
    and coalesce(availability_checked_at,bumped_at,created_at)<=now()-r.check_after
    and (availability_asked_at is null or availability_asked_at<=now()-r.check_after)
    order by coalesce(availability_checked_at,bumped_at,created_at) limit 500 for update skip locked
  loop
    update public.listings set availability_asked_at=now() where id=l.id;
    insert into public.notifications(user_id,listing_id,body) values(l.seller_id,l.id,'Is “'||l.title||'” still available? Check your listing.');
  end loop;
end $$;
revoke execute on all functions in schema pasau_private from public,anon,authenticated;
grant execute on function pasau_private.negotiate, pasau_private.seller_stats, pasau_private.arrival, pasau_private.check_listing to authenticated;
revoke execute on function public.negotiate, public.accept_offer, public.seller_stats, public.arrival, public.check_listing from public,anon;
grant execute on function public.negotiate, public.accept_offer, public.seller_stats, public.arrival, public.check_listing to authenticated;

-- pg_cron runs as the installing role. Non-Supabase test databases can invoke this routine explicitly.
do $$
begin
  if exists(select from pg_extension where extname='pg_cron') then
    perform cron.schedule('pasau-deal-maintenance','* * * * *','select pasau_private.deal_maintenance()');
  else
    raise warning 'Enable pg_cron and schedule pasau_private.deal_maintenance() before rollout.';
  end if;
end $$;
