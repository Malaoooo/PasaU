-- Phase 5. Requires the Phase 4 schema, school-email, guardians and auto-verify.
-- All new write paths validate the caller before touching other students' data.
create function pasau_private.member(p_admin boolean default false) returns uuid
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
  if me is null or not public.mfa_ok() or not exists (
    select from public.profiles where id=me and not suspended and (not p_admin or is_admin)
  ) then raise exception 'Sign in with an authorized account.'; end if;
  return me;
end $$;

-- Legacy moderation actions (including direct manual verification and suspension)
-- also use this predicate, so they require the same active, MFA-authorized admin.
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select public.mfa_ok() and exists(select from public.profiles where id=auth.uid() and is_admin and not suspended);
$$;

-- An email badge belongs to one school. Changes revoke it until another successful check.
alter table public.profiles add column badge_method text check(badge_method in ('school_email','team','legacy'));
-- Older automatic badges could survive a campus change. Only backfill documented checks.
update public.profiles p set badge_method='school_email' from auth.users u
  where u.id=p.id and p.verified and u.email_confirmed_at is not null and public.school_of_email(u.email)=p.school;
update public.profiles p set badge_method='team'
  where p.verified and p.badge_method is null and exists(select from public.verification_requests r
    where r.user_id=p.id and r.status='approved' and public.school_of_email(r.school_email)=p.school);
-- Preserve previously verified administrators without claiming a new school or team check.
update public.profiles set badge_method='legacy' where verified and is_admin and badge_method is null;
update public.profiles set verified=false where verified and badge_method is null;
create function pasau_private.badge_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.school is distinct from old.school then
    new.verified:=false;
    update public.verification_requests set status='rejected' where user_id=new.id and status='pending';
  end if;
  if not new.verified then new.badge_method:=null;
  elsif not old.verified and new.badge_method is null then new.badge_method:='team';
  end if;
  return new;
end $$;
create trigger badge_change before update of school,verified on public.profiles
  for each row execute function pasau_private.badge_change();
create or replace function public.verify_school_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare school_name text:=public.school_of_email(new.email);
begin
  if tg_op='UPDATE' and new.email is not distinct from old.email and
    new.email_confirmed_at is not distinct from old.email_confirmed_at then return new; end if;
  if tg_op='UPDATE' and (new.email is distinct from old.email or new.email_confirmed_at is null) then
    update public.profiles set verified=false where id=new.id and badge_method='school_email';
  end if;
  if new.email_confirmed_at is null or school_name is null then return new; end if;
  update public.profiles set verified=true,badge_method='school_email'
    where id=new.id and role='student' and not suspended and school=school_name and not verified;
  if found then
    update public.verification_requests set status='approved' where user_id=new.id and status='pending';
    insert into public.notifications(user_id,body) values(new.id,'Your school email matches your campus. Your student badge is active.');
  end if;
  return new;
end $$;
create or replace trigger pasau_verify_school_email after insert or update of email,email_confirmed_at on auth.users
  for each row execute function public.verify_school_email();
revoke execute on function public.verify_school_email() from public,anon,authenticated;
-- Manual requests provide context for review, never proof of mailbox ownership.
revoke insert on public.verification_requests from public,anon,authenticated;
create function pasau_private.request_review(p_email text,p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.student(); p public.profiles;
begin
  select * into p from public.profiles where id=me for update;
  if p.verified or exists(select from public.verification_requests where user_id=me and status='pending')
    then raise exception 'Your account is verified or already in review.'; end if;
  if p_email is null or length(trim(p_email))>254 or trim(p_email) !~ '^[^@[:space:]]+@[^@[:space:]]+$'
    or public.school_of_email(trim(p_email)) is null or public.school_of_email(trim(p_email))<>p.school
    then raise exception 'Use a school email that matches your profile campus.'; end if;
  insert into public.verification_requests(user_id,school_email,note)
    values(me,lower(trim(p_email)),nullif(trim(p_note),''));
end $$;
create function public.request_review(p_email text,p_note text) returns void language sql security invoker set search_path=''
  as $$select pasau_private.request_review(p_email,p_note)$$;

-- Check the actual application while holding the profile lock. An old browser tab
-- cannot approve a request invalidated by a campus edit.
create function pasau_private.review_badge(p_request bigint,p_approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.member(true); student public.profiles; application public.verification_requests;
begin
  select p.* into student from public.profiles p join public.verification_requests r on r.user_id=p.id
    where r.id=p_request for update of p;
  select * into application from public.verification_requests where id=p_request and status='pending' for update;
  if not found or p_approve is null then raise exception 'This request is no longer pending.'; end if;
  if p_approve then
    if student.suspended or student.role<>'student' or public.school_of_email(application.school_email) is distinct from student.school
      then raise exception 'The request no longer matches this campus. Ask for a new one.'; end if;
    update public.profiles set verified=true,badge_method='team' where id=student.id;
  end if;
  update public.verification_requests set status=case when p_approve then 'approved' else 'rejected' end where id=p_request;
  insert into public.notifications(user_id,body) values(student.id,case when p_approve then 'Your PasaU student badge is active.'
    else 'Your verification request was declined. Check your campus in Settings.' end);
end $$;
create function public.review_badge(p_request bigint,p_approve boolean) returns void language sql security invoker set search_path=''
  as $$select pasau_private.review_badge(p_request,p_approve)$$;
revoke execute on function public.review_badge,pasau_private.review_badge from public,anon;
grant execute on function public.review_badge,pasau_private.review_badge to authenticated;

-- Suppress public performance figures until there are five independent samples.
create index if not exists reply_messages on public.messages(conversation_id, sender_id, created_at);
create index if not exists seller_conversations on public.conversations(seller_id,buyer_id);
create function pasau_private.seller_record(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=pasau_private.student(); badge text; replies int; minutes int; closed int; rate int;
begin
  select case when verified then badge_method end into badge from public.profiles
    where id=p_user and role='student' and not suspended;
  if not found or public.is_blocked(me,p_user) then return null; end if;
  with pairs as (
    select c.buyer_id,first_msg.at_time,
      (select min(m.created_at) from public.messages m where m.conversation_id=c.id and m.sender_id=p_user
        and m.meetup_id is null and m.created_at>=first_msg.at_time) as reply_at
    from public.conversations c cross join lateral (
      select min(m.created_at) as at_time from public.messages m where m.conversation_id=c.id
      and m.sender_id=c.buyer_id and m.meetup_id is null
    ) first_msg where c.seller_id=p_user and c.buyer_id<>p_user
  )
  select count(distinct buyer_id),round(percentile_cont(0.5) within group(order by extract(epoch from (reply_at-at_time))/60))::int
    into replies, minutes from pairs where reply_at is not null;
  select count(*),round(100.0*count(*) filter(where status='completed' and handed_over_at is not null)/nullif(count(*),0))::int
    into closed,rate from public.transactions where seller_id=p_user and status in ('completed','cancelled');
  return jsonb_build_object('badge',badge,'minutes',case when replies>=5 then minutes end,
    'completion',case when closed>=5 then rate end);
end $$;
create function public.seller_record(p_user uuid) returns jsonb language sql security invoker set search_path=''
  as $$select pasau_private.seller_record(p_user)$$;

-- Abuse reports are visible to the reporter and moderators. Attachments stay outside the exposed schema.
alter table public.reports drop constraint reports_reason_check,
  drop constraint reports_check,
  add constraint reports_reason_check check (reason in ('Prohibited or unsafe item','Scam or misleading','Spam or wrong category',
    'Offensive content','Harassment','No-show at meetup','Item not as described','Deal dispute','Other')),
  add column meetup_id bigint references public.meetups on delete set null,
  add column transaction_id bigint references public.transactions on delete set null,
  add column meetup_time timestamptz,
  add column meetup_spot text,
  add column has_evidence boolean not null default false,
  add column reviewed_at timestamptz;
-- Before deletion the target is checked by file_report. A closed account can leave an anonymized target.
revoke insert,update,delete on public.reports from public,anon,authenticated;
create index reports_by_reporter on public.reports(reporter_id,created_at desc);
create index reports_meetup on public.reports(meetup_id);
create index reports_transaction on public.reports(transaction_id);
create unique index one_no_show on public.reports(meetup_id,reporter_id) where reason='No-show at meetup';
create table pasau_private.report_files (
  report_id bigint primary key references public.reports on delete cascade,
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  attachment bytea not null check (octet_length(attachment) between 12 and 1572864)
);
alter table pasau_private.report_files enable row level security;
revoke all on pasau_private.report_files from public,anon,authenticated;
create function pasau_private.file_report(p_reason text,p_details text,p_listing bigint,p_user uuid,p_meetup bigint,p_tx bigint,p_mime text,p_image text)
returns bigint language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.student(); m public.meetups; t public.transactions; rid bigint; photo bytea; target uuid;
begin
  if p_meetup is not null then
    select * into m from public.meetups where id=p_meetup and me in (buyer_id,seller_id);
    if not found then raise exception 'Select one of your meetups.'; end if;
    p_listing:=m.listing_id; p_user:=case when me=m.buyer_id then m.seller_id else m.buyer_id end;
  end if;
  if p_tx is not null then
    select * into t from public.transactions where id=p_tx and me in (buyer_id,seller_id);
    if not found or (p_meetup is not null and (m.listing_id<>t.listing_id or m.buyer_id<>t.buyer_id
      or m.seller_id<>t.seller_id or m.created_at<t.created_at)) then raise exception 'Choose your own deal.'; end if;
    p_listing:=t.listing_id; p_user:=case when me=t.buyer_id then t.seller_id else t.buyer_id end;
  end if;
  if p_reason='No-show at meetup' then
    if p_meetup is null or m.status<>'accepted' or m.meet_at>now() then
      raise exception 'Report a missed meetup after its confirmed time.'; end if;
    if exists(select from public.reports where reporter_id=me and meetup_id=m.id and reason=p_reason)
      then raise exception 'You already reported this missed meetup.'; end if;
  end if;
  if p_reason in ('Deal dispute','Item not as described') and p_tx is null
    then raise exception 'Open the deal to report this problem.'; end if;
  if p_listing is not null and p_tx is null and p_meetup is null then
    select seller_id into target from public.listings where id=p_listing;
    if not found then raise exception 'Listing unavailable.'; end if;
    p_user:=target;
  end if;
  if p_user is null or p_user=me or not exists(select from public.profiles where id=p_user)
    then raise exception 'Choose another student.'; end if;
  if length(p_details)>1000 then raise exception 'Use up to 1,000 characters.'; end if;
  if p_image is not null then
    if length(p_image)>2097152 then raise exception 'Use an image up to 1.5 MB.'; end if;
    photo:=decode(p_image,'base64');
    if not coalesce((p_mime='image/png' and substring(photo from 1 for 8)=decode('89504e470d0a1a0a','hex'))
      or (p_mime='image/jpeg' and substring(photo from 1 for 3)=decode('ffd8ff','hex'))
      or (p_mime='image/webp' and substring(photo from 1 for 4)=decode('52494646','hex') and substring(photo from 9 for 4)=decode('57454250','hex')),false)
      then raise exception 'Choose a PNG, JPEG or WebP image.'; end if;
  end if;
  insert into public.reports(reporter_id,listing_id,reported_user_id,reason,details,meetup_id,transaction_id,meetup_time,meetup_spot,has_evidence)
    values(me,p_listing,p_user,p_reason,nullif(trim(p_details),''),p_meetup,p_tx,m.meet_at,m.spot,photo is not null) returning id into rid;
  if photo is not null then insert into pasau_private.report_files values(rid,p_mime,photo); end if;
  return rid;
end $$;
create function public.file_report(p_reason text,p_details text default null,p_listing bigint default null,p_user uuid default null,
  p_meetup bigint default null,p_tx bigint default null,p_mime text default null,p_image text default null)
returns bigint language sql security invoker set search_path=''
  as $$select pasau_private.file_report(p_reason,p_details,p_listing,p_user,p_meetup,p_tx,p_mime,p_image)$$;

create function pasau_private.report_image(p_report bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=pasau_private.member();
begin
  return (select jsonb_build_object('mime',f.mime,'image',replace(encode(f.attachment,'base64'),chr(10),''))
    from pasau_private.report_files f join public.reports r on r.id=f.report_id
    where r.id=p_report and (me=r.reporter_id or public.is_admin()));
end $$;
create function public.report_image(p_report bigint) returns jsonb language sql security invoker set search_path=''
  as $$select pasau_private.report_image(p_report)$$;
create or replace function public.admin_set_report(p_report bigint,p_status text) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.member(true); r public.reports;
begin
  if p_status not in ('reviewing','resolved','dismissed') then raise exception 'Choose a review status.'; end if;
  update public.reports set status=p_status,reviewed_at=now() where id=p_report and status in ('open','reviewing') and status<>p_status
    returning * into r;
  if not found then raise exception 'That report has already been updated.'; end if;
  insert into public.notifications(user_id,body) values(r.reporter_id,'Report #'||r.id||' is now '||p_status||'.');
end $$;

-- Admin records the campus and validation source. The public selector never exposes reviewer details.
create table pasau_private.pickup_locations(
  id bigint generated always as identity primary key,
  school text not null, spot text not null check(length(spot) between 2 and 80),
  review_note text not null check(length(review_note) between 5 and 300),
  checked_by uuid references public.profiles on delete set null, checked_at timestamptz not null default now(),
  unique(school,spot)
);
alter table pasau_private.pickup_locations enable row level security;
revoke all on pasau_private.pickup_locations from public,anon,authenticated;
create function pasau_private.campus_pickups() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform pasau_private.member();
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'school',school,'spot',spot,'checked_at',checked_at)
    order by school,spot) from pasau_private.pickup_locations),'[]');
end $$;
create function public.campus_pickups() returns jsonb language sql security invoker set search_path=''
  as $$select pasau_private.campus_pickups()$$;
create function pasau_private.manage_pickup(p_school text,p_spot text,p_note text,p_remove bigint)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=pasau_private.member(true);
begin
  if p_remove is not null then
    delete from pasau_private.pickup_locations where id=p_remove;
    if not found then raise exception 'This spot has already been removed.'; end if;
    return;
  end if;
  if not exists(select from public.school_email_domains where school=p_school)
    or coalesce(length(trim(p_spot)),0) not between 2 and 80 or coalesce(length(trim(p_note)),0) not between 5 and 300
    then raise exception 'Provide a campus, a public spot and a validation note.'; end if;
  insert into pasau_private.pickup_locations(school,spot,review_note,checked_by)
    values(p_school,trim(p_spot),trim(p_note),me)
    on conflict(school,spot) do update set review_note=excluded.review_note,checked_at=now(),checked_by=me;
end $$;
create function public.manage_pickup(p_school text default null,p_spot text default null,p_note text default null,p_remove bigint default null)
returns void language sql security invoker set search_path='' as $$select pasau_private.manage_pickup(p_school,p_spot,p_note,p_remove)$$;
create function pasau_private.pickup_check() returns trigger language plpgsql security definer set search_path='' as $$
declare campus text; place text;
begin
  if tg_table_name='listings' then
    campus:=new.school; place:=new.pickup_spot;
    if tg_op='UPDATE' and old.pickup_spot=new.pickup_spot and old.school is not distinct from new.school then return new; end if;
  else
    select school into campus from public.listings where id=new.listing_id;
    place:=new.spot;
  end if;
  if exists(select from pasau_private.pickup_locations where school=campus) and
     not exists(select from pasau_private.pickup_locations where school=campus and spot=place)
    then raise exception 'Select a current pickup spot for this campus.'; end if;
  return new;
end $$;
create trigger validate_listing_spot before insert or update of pickup_spot,school on public.listings
  for each row execute function pasau_private.pickup_check();
create trigger validate_meetup_spot before insert on public.meetups for each row execute function pasau_private.pickup_check();

-- A personal export only includes records belonging to the current account. Never return codes, raw auth rows or tokens.
create function pasau_private.my_export() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=pasau_private.member(); result jsonb; data jsonb; src record;
begin
  result:=jsonb_build_object('exported_at',now(),'email',(select email from auth.users where id=me),
    'profile',(select to_jsonb(p)-'is_admin' from public.profiles p where p.id=me),
    'transactions',coalesce((select jsonb_agg(to_jsonb(t)) from public.transactions t where me in (buyer_id,seller_id)),'[]'),
    'meetups',coalesce((select jsonb_agg(to_jsonb(m)) from public.meetups m where me in (buyer_id,seller_id)),'[]'),
    'family_links',coalesce((select jsonb_agg(to_jsonb(g)) from public.guardian_links g where me in (student_id,guardian_id)),'[]'),
    'listing_photos',coalesce((select jsonb_agg(to_jsonb(f)) from public.listing_photos f join public.listings l on l.id=f.listing_id where l.seller_id=me),'[]'));
  -- Hard-coded identifiers only. Some legacy add-ons are optional.
  for src in select * from (values
    ('listings','seller_id'), ('offers','buyer_id'), ('saves','user_id'), ('saved_searches','user_id'),
    ('messages','sender_id'), ('conversation_reads','user_id'), ('reports','reporter_id'), ('vouches','voucher_id'),
    ('verification_requests','user_id'), ('blocks','blocker_id'), ('queue_entries','user_id'),
    ('wanted_posts','user_id'), ('wanted_replies','user_id'), ('wanted_pings','user_id'),
    ('guardian_alerts','guardian_id'), ('notifications','user_id')
  ) as items(tbl,col) loop
    if to_regclass('public.'||src.tbl) is not null then
      execute format('select coalesce(jsonb_agg(to_jsonb(r)),''[]'') from public.%I r where %I=$1',src.tbl,src.col)
        into data using me;
      result:=result||jsonb_build_object(src.tbl,data);
    end if;
  end loop;
  return result;
end $$;
create function public.my_export() returns jsonb language sql security invoker set search_path='' as $$select pasau_private.my_export()$$;

-- The deletion function rechecks identity and recent authentication before using the server-side Auth API.
create function pasau_private.deletion_manifest() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=pasau_private.member(); files jsonb;
begin
  if not exists(select from jsonb_array_elements(auth.jwt()->'amr') a
    where a->>'method' in ('password','otp','oauth','totp','mfa/totp','webauthn')
      and (a->>'timestamp')::bigint between extract(epoch from now())-600 and extract(epoch from now())+30)
    then raise exception 'Sign in again before deleting your account.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'name',name)),'[]') into files
    from storage.objects where owner_id=me::text and bucket_id in ('avatars','listing-photos','chat-photos');
  return jsonb_build_object('uid',me,'files',files);
end $$;
create function public.deletion_manifest() returns jsonb language sql security invoker set search_path=''
  as $$select pasau_private.deletion_manifest()$$;

-- A departing buyer must not leave an unreachable reservation behind.
create function pasau_private.leave_market() returns trigger language plpgsql security definer set search_path='' as $$
declare l public.listings; nxt uuid;
begin
  for l in select * from public.listings where reserved_by=old.id and seller_id<>old.id and status='reserved' for update loop
    perform public.set_tx(l.id,'cancelled',old.id);
    select q.user_id into nxt from public.queue_entries q join public.profiles p on p.id=q.user_id
      where q.listing_id=l.id and not p.suspended and p.role='student' and not public.is_blocked(q.user_id,l.seller_id)
      and q.user_id not in (old.id,l.seller_id) order by q.created_at,q.user_id limit 1 for update of q;
    if nxt is null then
      update public.listings set reserved_by=null,status='active' where id=l.id;
    else
      delete from public.queue_entries where listing_id=l.id and user_id=nxt;
      update public.listings set reserved_by=nxt where id=l.id;
      perform public.open_tx(l.id,nxt);
      insert into public.notifications(user_id,listing_id,body) values(nxt,l.id,'Your turn to reserve “'||l.title||'”. Arrange a meetup.');
    end if;
  end loop;
  return old;
end $$;
create trigger leave_market before delete on public.profiles for each row execute function pasau_private.leave_market();

revoke execute on function pasau_private.member, pasau_private.badge_change, pasau_private.pickup_check, pasau_private.leave_market from public,anon,authenticated;
revoke execute on function pasau_private.file_report,pasau_private.request_review,pasau_private.report_image,pasau_private.seller_record,
  pasau_private.campus_pickups,pasau_private.manage_pickup,pasau_private.my_export,pasau_private.deletion_manifest from public,anon;
grant execute on function pasau_private.file_report,pasau_private.request_review,pasau_private.report_image,pasau_private.seller_record,
  pasau_private.campus_pickups,pasau_private.manage_pickup,pasau_private.my_export,pasau_private.deletion_manifest to authenticated;
revoke execute on function public.file_report,public.request_review,public.report_image,public.seller_record,
  public.campus_pickups,public.manage_pickup,public.my_export,public.deletion_manifest,public.admin_set_report from public,anon;
grant execute on function public.file_report,public.request_review,public.report_image,public.seller_record,
  public.campus_pickups,public.manage_pickup,public.my_export,public.deletion_manifest,public.admin_set_report to authenticated;
