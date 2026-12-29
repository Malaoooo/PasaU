// Run the migration in an isolated Postgres engine. Reuse the relevant schema,
// policies and triggers from db/. Auth identities are local test fixtures.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs');
const path = require('node:path');
const db = new PGlite();
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
function subset(file, from, through) {
  const sql = read('db/' + file + '.sql');
  const start = sql.indexOf(from), end = sql.indexOf(through, start);
  assert.ok(start !== -1 && end !== -1, file + ': missing ' + from);
  return sql.slice(start, end + through.length);
}
const [buyer, seller, parent] = [1,2,3].map(i => '00000000-0000-0000-0000-00000000000' + i);
const as = id => db.exec("reset role; set role authenticated; set test.uid = '" + id + "';");
const query = async (sql, params) => (await db.query(sql, params)).rows;
const filters = { q: 'physics', category: 'books', campus: 'UC', only: true, sort: 'new',
  min: null, max: 500, course: '', year: '', kind: '', code: '', cond: '' };
const save = f => db.query('insert into saved_searches(filters) values ($1::jsonb)', [JSON.stringify(f)]);
before(async () => {
  await db.exec("create role anon; create role authenticated; create schema auth; grant usage on schema auth to authenticated;" +
    "create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz); create table auth.mfa_factors(user_id uuid,status text);" +
    "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;" +
    "create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb $$;");
  for (const sql of [
    subset('schema','create type category','primary key (user_id, listing_id)\n);'),
    subset('year-course','alter table public.profiles','add column course text;'),
    subset('features','alter type category','execute function public.listing_defaults();'),
    subset('features','create table notifications','update to authenticated using (auth.uid() = user_id);'),
    subset('phase1','create table blocks','grant execute on function public.is_blocked to authenticated;'),
    subset('phases2-4','alter table profiles','add column suspended boolean not null default false;'),
    subset('phases2-4','create table vouches','grant select on public.public_profiles to authenticated;'),
    subset('phases2-4','create table transactions','alter table transactions enable row level security;'),
    subset('phases2-4','alter table notifications add column kind','default \'listings\';'),
    subset('phases2-4','create or replace function public.notification_prefs()', 'execute function public.notification_prefs();'),
    subset('phases2-4','create or replace function public.notify_savers()', 'execute function public.notify_savers();'),
    subset('guardians','alter table public.profiles add column','not p.suspended and p.role = \'student\';'),
    subset('two-step','create or replace function public.mfa_ok()', 'grant execute on function public.mfa_ok() to authenticated;'),
    "alter type listing_status add value 'removed'; grant select, insert, update on listings to authenticated;",
    'alter table listings enable row level security;',
    subset('schema','create policy "anyone browses listings"', 'on listings for update to authenticated using (auth.uid() = seller_id);'),
    read('supabase/migrations/20261229113452_marketplace_discovery.sql'),
    subset('schema','create table offers','created_at timestamptz not null default now()\n);'),
    'alter table offers enable row level security; grant select,insert,update on offers to authenticated;',
    subset('schema','create policy "buyers make offers"', 'using (auth.uid() = (select seller_id from listings where id = listing_id));'),
    subset('features','alter table offers','where id = offered_listing_id and seller_id = auth.uid()))\n);'),
    subset('features','create table conversations','alter table messages enable row level security;'),
    subset('features','create table queue_entries','create policy "leave queue" on queue_entries for delete to authenticated using (auth.uid() = user_id);'),
    subset('features','create table meetups','where m.id = meetup_id and m.buyer_id = auth.uid())\n);'),
    read('db/chat-meetups.sql'), read('db/campus-spots.sql'),
    subset('phases2-4','create or replace function public.is_admin()', 'grant execute on function public.is_admin, public.is_suspended to authenticated;'),
    subset('phases2-4','alter table listings\n  add column views','create index on listings (bumped_at desc);'),
    subset('phases2-4','create policy "participants see transactions"','grant execute on function public.set_listing_status to authenticated;'),
    "create function public.pasau_locked() returns boolean language sql stable as $$ select coalesce(current_setting('test.paused',true),'false')='true' $$;",
    read('supabase/migrations/20261229121327_deals_and_selling.sql'),
    subset('phase1','create table reports','grant select, insert on reports to authenticated;'),
    'create policy "admins see reports" on reports for select to authenticated using (public.is_admin());',
    subset('phases2-4','create table verification_requests','grant select, insert on verification_requests to authenticated;'),
    subset('guardians','create table if not exists public.guardian_links','primary key (student_id, guardian_id),\n  check (student_id <> guardian_id)\n);'),
    subset('school-email','create table if not exists public.school_email_domains','revoke all on function public.school_of_email(text) from public, anon, authenticated;'),
    'create schema storage; create table storage.objects(owner_id text,bucket_id text,name text);',
    read('supabase/migrations/20261229124442_trust_and_accounts.sql'),
    'create role service_role; grant usage on schema auth to service_role;',
    'alter table profiles enable row level security; grant select on profiles to authenticated; create policy own on profiles for select to authenticated using (id=auth.uid());',
    subset('features','create table wanted_posts','execute function public.notify_wanted();'),
    'grant select,insert,delete on wanted_posts to authenticated;',
    read('db/matching.sql'),
    subset('phases2-4','create table wanted_replies','grant select, insert on wanted_replies to authenticated;'),
    read('supabase/migrations/20261229193250_campus_semester.sql'),
    read('supabase/migrations/20261229201345_student_lifecycle.sql'),
    read('supabase/migrations/20261229205742_consistent_queue_promotion.sql')
  ]) await db.exec(sql);
  for (const id of [buyer, seller, parent]) {
    await query('insert into auth.users values ($1)', [id]);
    await query("insert into profiles(id,full_name,school,role) values ($1,'Sample Student','University of the Cordilleras (UC)',$2)", [id, id === parent ? 'guardian' : 'student']);
  }
});
after(() => db.close());

test('Saved searches respect account ownership, guardian restrictions and two-step login', async () => {
  await as(buyer);
  await save(filters);
  await assert.rejects(save(filters), /unique/i);
  await assert.rejects(save({...filters,max:'invalid'}));
  await as(seller);
  assert.deepEqual(await query('select * from saved_searches'), []);
  assert.deepEqual(await query('delete from saved_searches returning id'), []);
  await assert.rejects(query('insert into saved_searches(user_id,filters) values ($1,$2)', [buyer,JSON.stringify(filters)]), /policy/i);
  await as(parent);
  await assert.rejects(save(filters), /policy/i);
  await db.exec("reset role; insert into auth.mfa_factors values ('" + buyer + "','verified');");
  await as(buyer);
  assert.deepEqual(await query('select * from saved_searches'), []);
  await db.exec('reset role; delete from auth.mfa_factors; delete from saved_searches;');
});

async function list(price = 400, campus = 'University of the Cordilleras (UC)', kind = 'sell') {
  const rows = await query("insert into listings(seller_id,title,category,price_php,condition,pickup_spot,school,kind) values (auth.uid(),'Physics workbook','books',$1,'Used','Library',$2,$3) returning id",
    [price, campus, kind]);
  return rows[0].id;
}
test('New matches honor campus, budget, pause, block, notification settings and overlapping searches', async () => {
  await as(buyer);
  await save(filters);
  await save({...filters,q:'physics book'});
  await list();
  await as(seller);
  await list(501); await list(400,'UB'); await list(0,'UC','swap');
  const id = await list();
  await as(buyer);
  await db.exec('update saved_searches set alerts = false;');
  await as(seller); await list();
  await as(buyer);
  await db.exec('update saved_searches set alerts = true;');
  await query('insert into blocks(blocked_id) values ($1)',[seller]);
  await as(seller); await list();
  await db.exec('reset role; delete from blocks;');
  await query('update profiles set notify_prefs = $1 where id=$2',[JSON.stringify({searches:false}),buyer]);
  await as(seller); await list();
  await db.exec('reset role');
  assert.deepEqual(await query("select user_id,listing_id from notifications where kind='searches'"), [{user_id:buyer, listing_id:id}]);
  await db.exec('delete from saved_searches;');
});

test('Price drops notify savers once, honor opt-out, and completed deals exclude pending deals', async () => {
  await as(seller);
  const id = await list();
  await db.exec('reset role');
  await query('insert into saves(user_id,listing_id) values($1,$2)',[buyer,id]);
  await as(seller);
  await query('update listings set price_php=350 where id=$1',[id]);
  await db.exec('reset role');
  await query('update profiles set notify_prefs=$1 where id=$2',[JSON.stringify({price_drops:false}),buyer]);
  await as(seller);
  await query('update listings set price_php=300 where id=$1',[id]);
  await db.exec('reset role');
  const notices = await query("select user_id,body from notifications where kind='price_drops'");
  assert.equal(notices.length,1);
  assert.equal(notices[0].user_id,buyer);
  assert.match(notices[0].body,/400.*350/);
  for (const status of ['completed','reserved','cancelled']) {
    await query("insert into transactions(listing_id,buyer_id,seller_id,kind,status) values($1,$2,$3,'sell',$4)",[id,buyer,seller,status]);
  }
  await as(buyer);
  assert.deepEqual(await query('select completed_deals from public_profiles where id=$1',[seller]), [{completed_deals:1}]);
  assert.deepEqual(await query('select * from public_profiles where id=$1',[parent]), []);
});

const one = async (sql, params) => (await query(sql,params))[0];
const runJobs = () => db.exec('reset role; select pasau_private.deal_maintenance();');
const tx = id => one('select * from transactions where listing_id=$1 order by id desc limit 1',[id]);
test('Offer authorization, counter acceptance, calendar meetup, arrival and confirmed receipt',async()=>{
  await as(seller);
  const id = await list();
  const offer = (action, ref=null, amount=null) => query('select negotiate($1,$2,$3,$4)',[action,id,ref,amount]);
  await assert.rejects(offer('send',null,300));
  await as(parent);
  await assert.rejects(offer('send',null,300),/student/);
  await as(buyer);
  await assert.rejects(query('insert into offers(listing_id,buyer_id,amount_php) values($1,auth.uid(),200)',[id]),/denied/);
  await assert.rejects(offer('send',null,450));
  await offer('send',null,300);
  await assert.rejects(offer('send',null,320));
  const oid=(await one('select id from offers where listing_id=$1',[id])).id;
  await assert.rejects(offer('accept',oid));
  await as(seller);
  await offer('counter',oid,345);
  await assert.rejects(query('select accept_offer($1)',[oid]));
  await as(buyer);
  await offer('accept',oid);
  await assert.rejects(offer('accept',oid));
  assert.equal((await tx(id)).price_php,345);
  assert.ok((await tx(id)).hold_until);
  const mid=(await one("select propose_meetup($1,'Library lobby',now()+interval '3 days') id",[id])).id;
  await as(seller);
  await query('select accept_meetup($1)',[mid]);
  assert.equal((await tx(id)).hold_until,null);
  await query("select arrival($1,'On my way')",[mid]);
  await assert.rejects(query("select arrival($1,'Other')",[mid]));
  await assert.rejects(query("select confirm_handover($1,'wrong')",[mid]));
  await runJobs();
  assert.equal((await one("select count(*) n from messages where body='On my way'")).n,1);
  const code=(await one('select code from meetup_codes where meetup_id=$1',[mid])).code;
  await as(seller);
  const stats = async()=> (await one('select seller_stats() s')).s;
  const before=await stats();
  await query('select confirm_handover($1,$2)',[mid,code]);
  assert.ok((await tx(id)).handed_over_at);
  assert.equal((await stats()).sales,before.sales+345);
  await assert.rejects(query("select arrival($1,'Running late')",[mid]));
});
test('Reservation warnings are sent once, timeout promotes queue then releases, stale listings prompt privately',async()=>{
  await as(seller);
  const id=await list();
  await as(buyer); await query('select claim_listing($1)',[id]);
  await assert.rejects(query('select pasau_private.deal_maintenance()'),/denied/);
  const third='00000000-0000-0000-0000-000000000004';
  await db.exec("reset role; insert into auth.users values ('"+third+"'); insert into profiles(id,full_name,school) values('"+third+"','Another student','UC');");
  await as(third);
  await query('select claim_listing($1)',[id]);
  assert.equal(await tx(id),undefined);
  await db.exec('reset role');
  const advance = minutes=>query("update transactions set hold_until=now()+$2*interval '1 minute' where listing_id=$1 and status='reserved'",[id,minutes]);
  await advance(20);
  await runJobs(); await runJobs();
  assert.equal((await one("select count(*) n from notifications where body like 'Reserve ends%' and listing_id=$1",[id])).n,2);
  await advance(-1); await runJobs();
  assert.equal((await tx(id)).buyer_id,third);
  assert.ok((await tx(id)).hold_until>new Date());
  await advance(-1); await runJobs();
  assert.equal((await one('select status from listings where id=$1',[id])).status,'active');
  await query("update listings set bumped_at=now()-interval '16 days' where id=$1",[id]);
  await runJobs(); await runJobs();
  assert.equal((await one("select count(*) n from notifications where body like 'Is %' and listing_id=$1",[id])).n,1);
  await as(buyer);
  await assert.rejects(query('select check_listing($1)',[id]));
  await as(seller);
  const due=async()=> (await one('select seller_stats() s')).s.items.find(x=>x.id===id).due;
  assert.equal(await due(),true);
  await query('select check_listing($1)',[id]);
  assert.equal(await due(),false);
});

test('Accepted swaps, changed plans, declined and withdrawn offers, expired proposals and MFA',async()=>{
  await as(seller);
  const bag=await list(0,'UC','swap');
  await as(buyer);
  const book=await list(500);
  await query("select negotiate('send',$1,null,null,$2)",[bag,book]);
  const offer = (await one('select id from offers where listing_id=$1',[bag])).id;
  await as(seller);
  await query("select negotiate('accept',$1,$2)",[bag,offer]);
  assert.equal((await tx(bag)).swap_listing_id,book);
  assert.equal((await tx(bag)).kind,'swap');
  const mid=(await one("select propose_meetup($1,'Library lobby',now()+interval '1 day') id",[bag])).id;
  await as(buyer);
  await query('select accept_meetup($1)',[mid]);
  await query('select cancel_meetup($1)',[mid]);
  assert.ok((await tx(bag)).hold_until);
  const next=(await one("select propose_meetup($1,'Guard house',now()+interval '1 day') id",[bag])).id;
  await db.exec('reset role');
  await query("update transactions set hold_until=now()-interval '1 minute' where listing_id=$1",[bag]);
  await as(seller);
  await assert.rejects(query('select accept_meetup($1)',[next]),/no longer active/);
  await runJobs();
  assert.equal((await tx(bag)).status,'cancelled');
  assert.equal((await one('select status from meetups where id=$1',[next])).status,'cancelled');
  for (const response of ['withdraw','decline']) {
    await as(seller);
    await query("select negotiate('send',$1,null,400)",[book]);
    const id=(await one("select id from offers where listing_id=$1 and status='pending'",[book])).id;
    if (response==='decline') await as(buyer);
    await query("select negotiate($1,$2,$3)",[response,book,id]);
    await as(buyer);
    await assert.rejects(query('select accept_offer($1)',[id]),/no longer open/);
  }
  await db.exec("reset role; insert into auth.mfa_factors values ('"+buyer+"','verified')");
  await as(buyer);
  await assert.rejects(query('select seller_stats()'),/student account/);
  await db.exec('reset role; delete from auth.mfa_factors;');
});
test('Changing status manually does not issue a handover receipt',async()=>{
  await as(seller); const id=await list();
  await as(buyer); await query('select claim_listing($1)',[id]);
  await as(seller); await query("select set_listing_status($1,'sold')",[id]);
  assert.equal((await tx(id)).handed_over_at,null);
});

const campus='University of the Cordilleras (UC)';
async function student(n,admin=false) {
  const id='00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  await db.exec('reset role');
  await query('insert into auth.users(id) values ($1)',[id]);
  await query("insert into profiles(id,full_name,school,is_admin) values($1,'Fixture',$2,$3)",[id,campus,admin]);
  return id;
}
test('Only participants can report elapsed accepted meetups, with private evidence and moderator review',async()=>{
  const reviewer=await student(100,true),other=await student(101);
  await as(seller);const id=await list();
  await as(buyer);await query('select claim_listing($1)',[id]);
  const tid=(await tx(id)).id;
  const mid=(await one("select propose_meetup($1,'Library lobby',now()+interval '1 day') id",[id])).id;
  const image=fs.readFileSync(path.resolve(__dirname,'../demo/sb/storage/v1/object/public/listing-photos/calc.png'),'base64');
  const send=(photo=image)=>one("select file_report('No-show at meetup','Waited',null,null,$1,$2,'image/png',$3) rid",[mid,tid,photo]);
  await assert.rejects(send(),/confirmed time/);
  await as(seller);await query('select accept_meetup($1)',[mid]);
  await as(buyer);await assert.rejects(send(),/confirmed time/);
  await db.exec('reset role');
  await query("update meetups set meet_at=now()-interval '1 hour' where id=$1",[mid]);
  await as(other);await assert.rejects(send(),/own|your meetups/);
  await as(buyer);
  await assert.rejects(send('SGVsbG8='),/PNG/);
  await assert.rejects(query("insert into reports(reported_user_id,reason) values($1,'Other')",[seller]),/denied/);
  const {rid}=await send();
  await assert.rejects(send(),/already reported/);
  await assert.rejects(query("select file_report('Deal dispute',p_user=>$1)",[seller]),/Open the deal/);
  await query("select file_report('Item not as described',p_tx=>$1)",[tid]);
  const attachment=async()=> (await one('select report_image($1) f',[rid])).f;
  assert.equal((await attachment()).image,image);
  await as(seller);
  assert.equal(await attachment(),null);
  assert.deepEqual(await query('select * from reports where id=$1',[rid]),[]);
  const change=status=>query('select admin_set_report($1,$2)',[rid,status]);
  await assert.rejects(change('resolved'),/authorized/);
  await as(reviewer);assert.equal((await attachment()).mime,'image/png');
  await change('reviewing');await change('resolved');
  await assert.rejects(change('dismissed'),/already/);
  await as(buyer);
  assert.equal((await one('select status from reports where id=$1',[rid])).status,'resolved');
  assert.equal((await tx(id)).status,'meetup');
  const data=(await one('select my_export() d')).d;
  assert.equal(data.profile.id,buyer);
  assert.ok(data.reports.some(r=>r.id===rid && r.reported_user_id===seller));
  assert.ok(data.messages.every(r=>r.sender_id===buyer));
  assert.ok(!data.meetup_codes && !data.profile.is_admin && !JSON.stringify(data).includes(image));
});
test('Validated pickup choices are admin-only, campus specific and checked for new meetups and listings',async()=>{
  const reviewer=await student(102,true);
  await as(seller);const id=await list();
  const add=()=>query("select manage_pickup($1,'North entrance','Checked in person')",[campus]);
  await assert.rejects(add(),/authorized/);
  await as(reviewer);await add();
  await as(seller);
  const [row]=(await one('select campus_pickups() spots')).spots;
  assert.equal(row.school,campus);assert.equal(row.review_note,undefined);
  await assert.rejects(list(),/current pickup/);
  await list(300,'Saint Louis University (SLU)');
  await query("update listings set title='Still available' where id=$1",[id]);
  await as(buyer);await query('select claim_listing($1)',[id]);
  const propose=spot=>query("select propose_meetup($1,$2,now()+interval '1 day')",[id,spot]);
  await assert.rejects(propose('Library lobby'),/current pickup/);
  await propose('North entrance');
  await as(reviewer);await query('select manage_pickup(p_remove=>$1)',[row.id]);
  await db.exec('reset role');
  assert.equal((await one('select spot from meetups where listing_id=$1',[id])).spot,'North entrance');
});
test('Campus email matching, manual review and badge revocation respect the current school',async()=>{
  const id=await student(103);
  await as(id);
  const request=email=>query("select request_review($1,'')",[email]);
  const record=async()=> (await one('select seller_record($1) r',[id])).r;
  await assert.rejects(request('other@slu.edu.ph'),/matches/);
  await request('student@uc-bcf.edu.ph');
  await assert.rejects(request('student@uc-bcf.edu.ph'),/already/);
  assert.equal((await record()).badge,null);
  await db.exec('reset role');
  await query("update auth.users set email='student@students.uc-bcf.edu.ph',email_confirmed_at=now() where id=$1",[id]);
  assert.equal((await record()).badge,'school_email');
  await query("update auth.users set email='student@example.org' where id=$1",[id]);
  assert.equal((await record()).badge,null);
  await query("update profiles set verified=true where id=$1",[id]);
  assert.equal((await record()).badge,'team');
  await query("update profiles set school='University of Baguio (UB)' where id=$1",[id]);
  assert.equal((await record()).badge,null);
});
test('Seller metrics appear at five samples and include only confirmed handovers in the numerator',async()=>{
  const owner=await student(104);
  await as(owner);const listing=await list();
  const record=async()=> (await one('select seller_record($1) r',[owner])).r;
  for (let i=1;i<=5;i++) {
    const shopper=await student(110+i);
    const {id}=await one('insert into conversations(listing_id,buyer_id,seller_id) values($1,$2,$3) returning id',[listing,shopper,owner]);
    await query("insert into messages(conversation_id,sender_id,body,created_at) values($1,$2,'Hi',now()),($1,$3,'Hello',now()+$4*interval '1 minute')",[id,shopper,owner,i*10]);
    await query("insert into transactions(listing_id,seller_id,buyer_id,kind,status,handed_over_at) values($1,$2,$3,'sell',$4,$5)",[listing,owner,shopper,i===5?'cancelled':'completed',i<=3?new Date():null]);
    await as(buyer);
    if (i<5) assert.deepEqual(await record(),{badge:null,minutes:null,completion:null});
  }
  assert.deepEqual(await record(),{badge:null,minutes:30,completion:60});
});
test('Deletion requires a recent login, scopes files to their owner and frees their reservation',async()=>{
  const id=await student(120),next=await student(121);
  await query("insert into storage.objects values($1,'avatars','avatar'),($2,'chat-photos','other')",[id,next]);
  await as(seller);const listing=await list();
  await as(id);await query('select claim_listing($1)',[listing]);
  await as(next);await query('select claim_listing($1)',[listing]);
  await as(id);
  await assert.rejects(query('select deletion_manifest()'),/again/);
  const login=age=>query("select set_config('test.jwt',$1,false)",[JSON.stringify({amr:[{method:'password',timestamp:Math.floor(Date.now()/1000)-age}]})]);
  await login(601);await assert.rejects(query('select deletion_manifest()'),/again/);
  await login(10);
  assert.deepEqual((await one('select deletion_manifest() d')).d,{uid:id,files:[{bucket:'avatars',name:'avatar'}]});
  await db.exec('reset role');
  await query('delete from auth.users where id=$1',[id]);
  assert.equal((await one('select reserved_by from listings where id=$1',[listing])).reserved_by,next);
  assert.equal((await tx(listing)).buyer_id,next);
});

test('Manual badge decisions require an admin, a pending request and the same campus',async()=>{
  const applicant=await student(131),moderator=await student(132,true);
  const request=async email=>{
    await as(applicant);await query("select request_review($1,'')",[email]);
    return (await one("select id from verification_requests where user_id=$1 and status='pending'",[applicant])).id;
  };
  const approve=rid=>query('select review_badge($1,true)',[rid]);
  const first=await request('student@uc-bcf.edu.ph');
  await assert.rejects(approve(first),/authorized/);
  await db.exec('reset role');
  await query("update profiles set school='University of Baguio (UB)' where id=$1",[applicant]);
  await as(moderator);await assert.rejects(approve(first),/pending/);
  const next=await request('student@ubaguio.edu');
  await as(moderator);await approve(next);
  await assert.rejects(approve(next),/pending/);
  assert.equal((await one("select seller_record($1)->>'badge' b",[applicant])).b,'team');
});
test('Deletion of a reported student leaves no accessible profile or dangling records',async()=>{
  const owner=await student(133),reporter=await student(134);
  await as(owner);const listing=await list();
  await as(reporter);
  const report=(await one("select file_report('Other',p_listing=>$1) rid",[listing])).rid;
  await db.exec('reset role');
  await query('delete from auth.users where id=$1',[owner]);
  await as(reporter);
  assert.deepEqual(await one('select reported_user_id,listing_id from reports where id=$1',[report]),{reported_user_id:null,listing_id:null});
  assert.equal((await one('select seller_record($1) s',[owner])).s,null);
});

test('A moderator with two-step login needs the second factor to review reports or publish locations',async()=>{
  const mod=await student(135,true);
  await query("insert into auth.mfa_factors values ($1,'verified')",[mod]);
  await as(mod);
  await db.exec("set test.jwt='{}'");
  assert.equal((await one('select is_admin() ok')).ok,false);
  await assert.rejects(query("select manage_pickup($1,'Gate','Checked')",[campus]),/authorized/);
  await assert.rejects(query("select admin_set_report(1,'resolved')"),/authorized/);
  await db.exec("set test.jwt='{\u0022aal\u0022:\u0022aal2\u0022}'");
  assert.equal((await one('select is_admin() ok')).ok,true);
});

test('Checklist ownership, course normalization, live matches, export and fulfillment',async()=>{
  const owner=await student(200),other=await student(201);
  await as(other);const id=await list(320);
  await query("update listings set course_code='NCM 101' where id=$1",[id]);
  await as(owner);
  const {id:item}=await one("insert into semester_items(title,budget,course_code) values('Text reference',350,'ncm-101') returning id");
  const matches=async()=> (await one('select semester_matches() m')).m;
  assert.equal((await matches())[item][0].id,id);
  assert.equal((await one('select my_export() e')).e.semester_items.length,1);
  await query('update semester_items set budget=299 where id=$1',[item]);
  assert.deepEqual((await matches())[item],[]);
  await assert.rejects(query("update semester_items set state='acquired' where id=$1",[item]),/check constraint/);
  const {id:post}=await one("insert into wanted_posts(title,category,course_code,max_price_php) values('Reference guide','books','ncm101',350) returning id");
  const live=()=>query('select id from wanted_matches($1)',[post]);
  assert.ok((await live()).some(x=>x.id===id));
  await as(other);assert.deepEqual(await query('select * from semester_items where id=$1',[item]),[]);
  assert.deepEqual(await query('update wanted_posts set fulfilled=true where id=$1 returning id',[post]),[]);
  await as(other);
  await query("update listings set price_php=400 where id=$1",[id]);
  await query("update listings set price_php=340 where id=$1",[id]);
  await db.exec('reset role');
  await query('insert into saves(user_id,listing_id) values($1,$2)',[owner,id]);
  assert.equal((await one('select count(*) n from notifications where user_id=$1 and wanted_id=$2',[owner,post])).n,1);
  await as(owner);assert.ok((await one('select campus_trends() t')).t.includes(id));
  await query('update wanted_posts set fulfilled=true where id=$1',[post]);
  assert.deepEqual(await live(),[]);
  await as(other);await assert.rejects(query('insert into wanted_replies(wanted_id,listing_id) values($1,$2)',[post,id]),/row-level/);
  await as(parent);await assert.rejects(query("insert into semester_items(title,budget) values('Book',1)"),/student/);
});
test('Bundles reserve as one unit, stay fixed on hold and count units on confirmed handover',async()=>{
  const reviewer=await student(202,true),owner=await student(203),first=await student(204),second=await student(205);
  const stats=async()=> (await one('select campus_stats() s')).s;
  await as(reviewer);const start=await stats();
  await as(owner);await assert.rejects(stats(),/authorized/);
  const id=await list(400);
  const set=parts=>query("update listings set bundle=$1,retail_php=1050 where id=$2",[JSON.stringify(parts),id]);
  const parts=[{title:'Textbook',price:300},{title:'Lab coat',price:250}];
  await assert.rejects(set(parts.slice(1)),/two/);
  await assert.rejects(set([...parts.slice(1),{title:'Other',price:50}]),/exceeds/);
  await set(parts);
  await as(first);await query('select claim_listing($1)',[id]);
  await as(second);await query('select claim_listing($1)',[id]);
  await as(owner);
  await assert.rejects(set([...parts,{title:'Extra',price:5}]),/reserved/);
  assert.equal((await tx(id)).buyer_id,first);
  const mid=(await one("select propose_meetup($1,'Canteen',now()+interval '1 day') id",[id])).id;
  await as(first);await query("select accept_meetup($1)",[mid]);
  await db.exec('reset role');
  const {code}=await one('select code from meetup_codes where meetup_id=$1',[mid]);
  await as(owner);await query('select confirm_handover($1,$2)',[mid,code]);
  await as(reviewer);const after=await stats();
  assert.equal(after.units-start.units,2);assert.equal(after.handovers-start.handovers,1);
  assert.equal(after.savings-start.savings,650);
});
test('Only the push worker can claim opted-in notices, with overnight quiet hours and bounded leases',async()=>{
  const id=await student(206);
  await as(id);
  const endpoint='https://fcm.googleapis.com/fcm/send/demo';
  const keys=JSON.stringify({p256dh:'a'.repeat(87),auth:'a'.repeat(22)});
  await assert.rejects(query("select device_settings('save','https://example.invalid/push',$1)",[keys]),/registration/);
  await query("select device_settings('save',$1,$2,'22:00','07:00')",[endpoint,keys]);
  await assert.rejects(query('select push_jobs()'),/denied/);
  await db.exec('reset role');
  const times=await one("select pasau_private.awake(d,'23:30') night,pasau_private.awake(d,'06:45') early,pasau_private.awake(d,'07:00') morning from pasau_private.devices d");
  assert.deepEqual(times,{night:false,early:false,morning:true});
  await as(id);await query("select device_settings('save',$1,$2)",[endpoint,keys]);
  await db.exec('reset role');
  await query("insert into notifications(user_id,body) values($1,'New message from private sender')",[id]);
  await db.exec("set test.uid='';set role service_role");
  const jobs=(await one('select push_jobs() j')).j;
  assert.equal(jobs.length,1);assert.equal(jobs[0].kind,'messages');
  assert.ok(!JSON.stringify(jobs).includes('sender'));
  assert.deepEqual((await one('select push_jobs() j')).j,[]);
  await query("select push_jobs('{}',$1)",[[jobs[0].id]]);
  await as(id);assert.equal((await one("select device_settings('read',$1) d",[endpoint])).d,null);
});

test('Meetup reminders fire once for each participant and respect notification preferences',async()=>{
  const owner=await student(210),buyer=await student(211);
  await as(owner);
  const id=await list();
  await as(buyer);await query('select claim_listing($1)',[id]);
  const mid=(await one("select propose_meetup($1,'Canteen',now()+interval '45 minutes') id",[id])).id;
  await as(owner);await query('select accept_meetup($1)',[mid]);
  await assert.rejects(query('select pasau_private.remind_due()'),/denied/);
  await db.exec('reset role');
  await query('update profiles set notify_prefs=$1 where id=$2',[JSON.stringify({meetups:false}),owner]);
  await db.exec('select pasau_private.remind_due();select pasau_private.remind_due();');
  assert.deepEqual(await query("select user_id from notifications where listing_id=$1 and body like 'Reminder:%'",[id]),[{user_id:buyer}]);
});
test('Reserving updates one checklist entry, cancellation resets it and ambiguous names stay manual',async()=>{
 const buyer=await student(241),seller=await student(242);
 await as(seller);const id=await list();
 await as(buyer);
 const add=()=>query("insert into semester_items(title,budget) values ('Physics workbook',450)");
 await add();await query('select claim_listing($1)',[id]);
 assert.equal((await one('select state from semester_items')).state,'reserved');
 await as(seller);await query('select release_reservation($1)',[id]);
 await as(buyer);assert.equal((await one('select state from semester_items')).state,'needed');
 await add();await query('select claim_listing($1)',[id]);
 assert.deepEqual(await query('select state from semester_items'),[{state:'needed'},{state:'needed'}]);
});
test('Only the other participant can pick an offered time. Rescheduling retains the original appointment and handover records negotiated spend',async()=>{
 const buyer=await student(243),seller=await student(244),third=await student(245);
 await as(seller);const id=await list();
 await as(buyer);await query("insert into semester_items(title,budget) values ('Physics workbook',450)");
 await query("select negotiate('send',$1,null,350)",[id]);
 await as(seller);
 const offer=await one('select id from offers where listing_id=$1',[id]);
 await query("select negotiate('accept',$1,$2)",[id,offer.id]);
 const dates=[1,2,3].map(i=>new Date(Date.now()+i*86400000).toISOString());
 const suggest=async(mid=null,key=null,times=dates)=>one("select meetup_options('suggest',$1,$2,$3,'Library',$4) id",[id,mid,key,times]);
 await assert.rejects(suggest(null,null,[dates[0],dates[0]]),/distinct/);
 const mid=(await suggest()).id;
 async function readM(){await db.exec('reset role');return one('select * from meetups where id=$1',[mid])}
 const original=await readM();
 const choose=(key,time)=>query("select meetup_options('choose',$1,$2,$3,null,null,$4)",[id,mid,key,time]);
 await as(seller);await assert.rejects(choose(original.choice_key,dates[1]),/other student/);
 await as(third);await assert.rejects(choose(original.choice_key,dates[1]),/unavailable/);
 await as(buyer);await assert.rejects(choose(original.choice_key,new Date(Date.now()+777777).toISOString()),/available time/);
 await choose(original.choice_key,dates[1]);
 assert.equal((await readM()).status,'accepted');
 await as(buyer);await suggest(mid,null,[dates[2]]);
 const pending=await readM();assert.equal(pending.meet_at.toISOString(),dates[1]);
 await as(seller);await assert.rejects(choose(original.choice_key,dates[1]),/schedule changed/);
 await choose(pending.choice_key,dates[2]);assert.equal((await readM()).meet_at.toISOString(),dates[2]);
 const {code}=await one('select code from meetup_codes where meetup_id=$1',[mid]);
 await as(seller);await query('select confirm_handover($1,$2)',[mid,code]);
 await as(buyer);assert.deepEqual(await query('select state,spent,deal_id from semester_items'),[{state:'acquired',spent:350,deal_id:null}]);
});
test('Price ranges require five confirmed single sales from three sellers. Buyers and sellers remain private',async()=>{
 const people=[],school='Fixture Campus';
 for(let n=251;n<255;n++)people.push(await student(n));
 const pulse=async()=>{await as(people[3]);return (await one("select market_pulse($1) s",[school])).s};
 for(let i=0;i<5;i++){
  await as(people[i%3]);const id=await list(300+i,school);
  await db.exec('reset role');
  await query("insert into transactions(listing_id,seller_id,buyer_id,kind,price_php,status,handed_over_at,units) values ($1,$2,$3,'sell',$4,'completed',now(),1)",[id,people[i%3],people[3],300+i]);
  if(i<4)assert.deepEqual((await pulse()).prices,[]);
 }
 const p=await pulse();assert.deepEqual(p.prices,[{n:5,category:'books',low:300,high:304}]);
 for(const u of people)assert.ok(!JSON.stringify(p).includes(u));
 await as(parent);await assert.rejects(query("select market_pulse($1)",[school]));
});
test('The storefront masks private fields, excludes suspended sellers and exposes no private account details',async()=>{
 const owner=await student(258),visitor=await student(259);
 await db.exec("reset role");
 await query("update profiles set full_name='First Last',course='Private program',show_full_name=false,show_course_year=false where id=$1",[owner]);
 await as(visitor);const row=await one("select * from public_profiles where id=$1",[owner]);
 assert.equal(row.display_name,'First L.');assert.equal(row.course,null);assert.ok(!('email' in row));
 assert.deepEqual(await query("select * from profiles where id=$1",[owner]),[]);
 await db.exec("reset role");await query("update profiles set suspended=true where id=$1",[owner]);
 await as(visitor);assert.deepEqual(await query("select * from public_profiles where id=$1",[owner]),[]);
});
test('Saved search alerts honor exact model, edition or size filters',async()=>{
 const buyer=await student(263),seller=await student(264);
 await as(buyer);await save({...filters,spec:'11th edition'});
 await as(seller);
 const book=spec=>one("insert into listings(seller_id,title,category,price_php,condition,pickup_spot,school,kind,size) values (auth.uid(),'Physics workbook','books',300,'Used','Library',$1,'sell',$2) returning id",[campus,spec]);
 await book('10th edition');const hit=await book('11th edition');
 await db.exec('reset role');
 assert.deepEqual(await query("select listing_id from notifications where user_id=$1 and kind='searches'",[buyer]),[{listing_id:hit.id}]);
});

for (const [i,reason] of ['buyer backs out','seller releases','seller sets available','hold expires','buyer account deleted'].entries()) {
  test('Eligible queue promotion when '+reason,async()=>{
    const base=300+i*10;
    const owner=await student(base),holder=await student(base+1);
    const suspended=await student(base+2),blocked=await student(base+3),blocker=await student(base+4);
    const first=await student(base+5),last=await student(base+6);
    await as(owner);const id=await list();
    for(const person of [holder,suspended,blocked,blocker,first,last]){
      await as(person);await query('select claim_listing($1)',[id]);
    }
    // Eligibility changes after joining. Give the first two eligible people
    // identical timestamps to exercise the deterministic tie-breaker.
    await as(owner);await query('insert into blocks(blocked_id) values ($1)',[blocked]);
    await as(blocker);await query('insert into blocks(blocked_id) values ($1)',[owner]);
    await db.exec('reset role');
    await query('update profiles set suspended=true where id=$1',[suspended]);
    await query("update queue_entries set created_at=now()+interval '1 minute' where listing_id=$1 and user_id in ($2,$3)",[id,first,last]);
    if(reason==='hold expires'){
      await query("update transactions set hold_until=now()-interval '1 minute' where listing_id=$1",[id]);
      await runJobs();
    }else if(reason==='buyer account deleted'){
      await query('delete from auth.users where id=$1',[holder]);
    }else{
      await as(reason==='buyer backs out'?holder:owner);
      if(reason==='seller sets available')await query("select set_listing_status($1,'active')",[id]);
      else await query("select release_reservation($1,$2)",[id,holder]);
    }
    await db.exec('reset role');
    const listing=await one('select status,reserved_by from listings where id=$1',[id]);
    assert.deepEqual(listing,{status:'reserved',reserved_by:first});
    // A click from a stale seller tab cannot cancel the newly promoted student's hold.
    await as(owner);await assert.rejects(query('select release_reservation($1,$2)',[id,holder]),/reservation changed/);
    await db.exec('reset role');
    assert.deepEqual(await query("select buyer_id from transactions where listing_id=$1 and status='reserved' and hold_until>now()",[id]),[{buyer_id:first}]);
    assert.deepEqual(await query("select user_id from notifications where listing_id=$1 and body like 'Your turn%'",[id]),[{user_id:first}]);
    assert.deepEqual(await query("select user_id from queue_entries where listing_id=$1 and user_id in ($2,$3)",[id,first,last]),[{user_id:last}]);
  });
}

test('Queue with no eligible student reopens the listing without a new hold or turn notification',async()=>{
  const owner=await student(350),holder=await student(351),waiting=await student(352);
  await as(owner);const id=await list();
  await as(holder);await query('select claim_listing($1)',[id]);
  await as(waiting);await query('select claim_listing($1)',[id]);
  await assert.rejects(query('select release_reservation($1)',[id]),/Not allowed/);
  await assert.rejects(query('select pasau_private.advance_queue(null::public.listings)'),/denied/);
  await db.exec('reset role');
  await query('update profiles set suspended=true where id=$1',[waiting]);
  // Simulate stale rows for a guardian, the current buyer and the seller.
  await query('insert into queue_entries(listing_id,user_id) values ($1,$2),($1,$3),($1,$4)',[id,parent,holder,owner]);
  await as(holder);await query('select release_reservation($1)',[id]);
  await as(owner);await assert.rejects(query('select release_reservation($1)',[id]),/no longer active/);
  await db.exec('reset role');
  assert.deepEqual(await one('select status,reserved_by from listings where id=$1',[id]),{status:'active',reserved_by:null});
  assert.deepEqual(await query('select status from transactions where listing_id=$1',[id]),[{status:'cancelled'}]);
  assert.deepEqual(await query("select user_id from notifications where listing_id=$1 and body like 'Your turn%'",[id]),[]);
});

test('Seller releases an unnamed hold and skipped students keep their place if eligibility returns',async()=>{
  const owner=await student(360),early=await student(361),next=await student(362);
  await as(owner);const id=await list();
  await query("select set_listing_status($1,'reserved')",[id]);
  await as(early);await query('select claim_listing($1)',[id]);
  await as(next);await query('select claim_listing($1)',[id]);
  await as(owner);await query('insert into blocks(blocked_id) values ($1)',[early]);
  await query("select set_listing_status($1,'active')",[id]);
  await db.exec('reset role');
  assert.deepEqual(await one('select status,reserved_by from listings where id=$1',[id]),{status:'reserved',reserved_by:next});
  assert.deepEqual(await query('select user_id from queue_entries where listing_id=$1',[id]),[{user_id:early}]);
  await query('delete from blocks where blocker_id=$1 and blocked_id=$2',[owner,early]);
  await as(next);await query('select release_reservation($1)',[id]);
  await db.exec('reset role');
  assert.deepEqual(await one('select status,reserved_by from listings where id=$1',[id]),{status:'reserved',reserved_by:early});
});

test('Pilot pause keeps holds untimed and suppresses scheduled reminders',async()=>{
  const owner=await student(380),holder=await student(381),next=await student(382);
  await db.exec("reset role; set test.paused='true'");
  try {
    await as(owner); const id=await list(), stale=await list();
    await as(holder);await query('select claim_listing($1)',[id]);
    await as(next);await query('select claim_listing($1)',[id]);
    await db.exec('reset role');
    await query("update listings set bumped_at=now()-interval '50 days' where id=$1",[stale]);
    const holds=()=>query("select buyer_id,hold_until from transactions where listing_id=$1 and status='reserved'",[id]);
    assert.deepEqual(await holds(),[{buyer_id:holder,hold_until:null}]);
    const notices=()=>query('select id from notifications where listing_id in ($1,$2) order by id',[id,stale]);
    const before=await notices();
    await runJobs();
    assert.deepEqual(await notices(),before);
    assert.deepEqual(await holds(),[{buyer_id:holder,hold_until:null}]);
    await as(owner);await query('select release_reservation($1,$2)',[id,holder]);
    await db.exec('reset role');
    assert.deepEqual(await holds(),[{buyer_id:next,hold_until:null}]);
  } finally { await db.exec("reset role; set test.paused='false'"); }
});
