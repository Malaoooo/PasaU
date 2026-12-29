-- All callers lock the listing and close the old deal first. Only the selected
-- student leaves the queue. Recheck eligibility each time a hold is released.
create function pasau_private.advance_queue(l public.listings)
returns void language plpgsql security invoker set search_path = '' as $$
declare nxt uuid;
begin
  select q.user_id into nxt
  from public.queue_entries q
  join public.profiles p on p.id = q.user_id
  where q.listing_id = l.id
    and p.role = 'student' and not p.suspended
    and q.user_id <> l.seller_id and q.user_id is distinct from l.reserved_by
    and not public.is_blocked(q.user_id, l.seller_id)
  order by q.created_at, q.user_id
  limit 1 for update of q;

  if nxt is null then
    update public.listings set status = 'active', reserved_by = null where id = l.id;
    return;
  end if;
  delete from public.queue_entries where listing_id = l.id and user_id = nxt;
  update public.listings set reserved_by = nxt where id = l.id;
  perform public.open_tx(l.id, nxt);
  insert into public.notifications(user_id, body, listing_id)
  values (nxt, 'Your turn to reserve “' || l.title || '”. Arrange a meetup.', l.id);
end $$;
revoke execute on function pasau_private.advance_queue(public.listings) from public, anon, authenticated;

create function pasau_private.release_reservation(p_listing bigint, p_expected_buyer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.listings; me uuid := pasau_private.student();
begin
  select * into l from public.listings where id = p_listing for update;
  if not found then raise exception 'Listing not found'; end if;
  if me is distinct from l.reserved_by and me is distinct from l.seller_id then raise exception 'Not allowed'; end if;
  if l.status <> 'reserved' then raise exception 'This reservation is no longer active.'; end if;
  if l.reserved_by is distinct from p_expected_buyer then
    raise exception 'The reservation changed. Refresh and try again.';
  end if;
  update public.meetups set status = 'cancelled' where listing_id = p_listing and status in ('proposed', 'accepted');
  perform public.set_tx(p_listing, 'cancelled', me);
  perform pasau_private.advance_queue(l);
  if me = l.reserved_by then
    insert into public.notifications (user_id, body, listing_id)
    values (l.seller_id, 'The buyer backed out of "' || l.title || '"', p_listing);
  elsif l.reserved_by is not null then
    insert into public.notifications (user_id, body, listing_id)
    values (l.reserved_by, 'The seller released your reservation for "' || l.title || '"', p_listing);
  end if;
end $$;

-- A seller can mark an item reserved without picking a buyer. That hold can
-- still have a queue, so check the listing status even when reserved_by is null.
create function pasau_private.set_listing_status(p_listing bigint, p_status text, p_expected_buyer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.listings; me uuid := pasau_private.student();
begin
  select * into l from public.listings where id = p_listing for update;
  if l.seller_id is distinct from me then raise exception 'Only the seller can change this listing'; end if;
  if l.status = 'removed' then raise exception 'This listing was removed by the Unicycle team'; end if;
  if p_status = 'sold' then
    perform set_config('unicycle.bulk', 'on', true);
    update public.meetups set status = 'cancelled' where listing_id = p_listing and status in ('proposed', 'accepted');
    perform public.set_tx(p_listing, 'completed');
    insert into public.notifications (user_id, body, listing_id)
    select user_id, 'Sold: "' || l.title || '" is no longer available', p_listing from public.queue_entries where listing_id = p_listing;
    delete from public.queue_entries where listing_id = p_listing;
    update public.listings set status = 'sold' where id = p_listing;
  elsif p_status = 'active' then
    if l.status = 'reserved' then
      perform pasau_private.release_reservation(p_listing, p_expected_buyer);
    else
      update public.listings set status = 'active', reserved_by = null where id = p_listing;
    end if;
  elsif p_status = 'reserved' then
    update public.listings set status = 'reserved' where id = p_listing;
  else
    raise exception 'Unknown status';
  end if;
end $$;

-- New clients send the buyer they saw on screen. A concurrent expiry or a
-- stale seller tab must never release the next student's fresh reservation.
create function public.release_reservation(p_listing bigint, p_expected_buyer uuid)
returns void language sql security invoker set search_path = '' as $$
  select pasau_private.release_reservation(p_listing, p_expected_buyer);
$$;

-- Legacy callers can still use the original signatures. Capture the buyer
-- before waiting for the listing lock so an overlapping release is detected.
create or replace function public.release_reservation(p_listing bigint)
returns void language sql security invoker set search_path = '' as $$
  select pasau_private.release_reservation(p_listing,
    (select reserved_by from public.listings where id = p_listing));
$$;
create or replace function public.set_listing_status(p_listing bigint, p_status text)
returns void language sql security invoker set search_path = '' as $$
  select pasau_private.set_listing_status(p_listing, p_status,
    (select reserved_by from public.listings where id = p_listing));
$$;
revoke execute on function pasau_private.release_reservation(bigint,uuid),
  public.release_reservation(bigint), public.release_reservation(bigint,uuid),
  pasau_private.set_listing_status(bigint,text,uuid), public.set_listing_status(bigint,text) from public, anon;
grant execute on function pasau_private.release_reservation(bigint,uuid),
  public.release_reservation(bigint), public.release_reservation(bigint,uuid),
  pasau_private.set_listing_status(bigint,text,uuid), public.set_listing_status(bigint,text) to authenticated;

create or replace function pasau_private.deal_maintenance() returns void language plpgsql security definer set search_path='' as $$
declare r pasau_private.deal_rules; t public.transactions; l public.listings;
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
      perform pasau_private.advance_queue(l);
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

create or replace function pasau_private.leave_market() returns trigger language plpgsql security definer set search_path='' as $$
declare l public.listings;
begin
  for l in select * from public.listings where reserved_by=old.id and seller_id<>old.id and status='reserved' for update loop
    perform public.set_tx(l.id,'cancelled',old.id);
    perform pasau_private.advance_queue(l);
  end loop;
  return old;
end $$;
