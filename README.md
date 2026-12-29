# PasaU

Pass it on to the next batch. A student-to-student marketplace for eight Baguio schools: sell, swap or give away textbooks, uniforms and school supplies, then meet on campus and confirm the handover with a 6-digit code.

Live: https://pasau.vercel.app

## Stack

- Static HTML, CSS and vanilla JavaScript, no build step, hosted on Vercel.
- Supabase: Postgres with row-level security, email accounts, Realtime chat, Storage and pg_cron.
- `config.js` holds the Supabase **publishable** key, which is public by design. Never commit the secret / service_role key.

## Files

- `index.html`, `unimatch.html`, `profile.html`, `messages.html`, `family.html`, `admin.html`: the pages. `family.html` is for parents and guardians (sign-up with a student's invite, then their dashboard; `family.js`).
- `site.css` (tokens and layout), `app.css` (features), `app.js` (shop, listings, deals), `messenger.js` (chat pop-up), `nav.js` (inner-page menu).
- `db/*.sql`: database setup, run in order in the Supabase SQL editor. `db/demo-cleanup.sql` hides test data.
- `logos/`: PasaU and PasaMatch marks.
- `PRODUCT.md`: product context, users and brand rules.

## Run locally

```bash
python -m http.server 8780
```

Then open http://localhost:8780.

## Phase 3 marketplace features

- Open the campus picker or Filters to show only the selected campus. In a search, choose **Save search** to review the filters and opt into in-app alerts. Manage subscriptions from the menu, Filters, or the Saved tab in your profile.
- Empty results can open PasaMatch with the search words, category, school and price cap filled in. The student still reviews and submits the request. When the pilot is paused, the link opens the existing requests for browsing.
- The heart saves an item. The notification bell shows new search matches and price drops. Profile settings control these separately. These notices appear in the app. Phase 6 adds optional browser push.
- Open a listing to see the seller’s verification, completed deals as seller (including swaps and giveaways), vouches, related items and Share. Sharing uses the browser share sheet or a copyable link. Demo links open the sample catalog. Items created in a demo tab exist only in that tab.
- **Recently viewed** keeps up to 12 listing IDs per account on the device. Clear them from the history section. **Sell** resumes an unfinished new listing with its photos from IndexedDB. PasaMatch suggestions use separate drafts by title. Posting or discarding clears the draft. Browser storage can be cleared or unavailable, and drafts do not sync between devices.

### Database rollout

Apply [the marketplace migration](supabase/migrations/20261229113452_marketplace_discovery.sql) once on a staging copy of the existing database after the legacy scripts, including `guardians.sql` and `two-step.sql`. It adds the saved searches table, a completed-deal count to the current public profile view, search-match notifications and independent price-drop preferences. The existing pause stays in effect. Deploy the updated front end with that schema. The local demo under `judges.html?explore` simulates the new features without a migration.

On staging, use two students to check that only the search owner can view their searches, an eligible new listing sends a single notification, and lowering a saved item's price opens the updated listing from the bell. Verify live delivery and uploads with separate browser sessions before production.

## Phase 4 deals and selling

- Choose **Compare** on two or three catalog cards. The comparison includes the price, condition, pickup location, availability and seller record. Selections last for this page. Signing out or reloading clears them.
- Go to **Profile → My deals** for reservations, upcoming meetups, queue entries, purchase offers and swaps. Students can offer a whole peso amount below the asking price. Sellers can accept, decline or counter. Buyers can accept or decline a counter or withdraw their pending offer. The accepted price stays with the transaction.
- While the pilot is paused, reservations have no timer. The server skips scheduled expiry, listing availability reminders and meetup reminders. After reopening, new reservations hold items for 24 hours by default. Both participants get an in-app warning an hour before expiry, subject to their notification preferences. An accepted meetup stops the timer. Cancelling or replacing an accepted appointment starts a fresh hold. A proposed meetup alone does not stop expiry. When a hold expires, a buyer backs out or deletes their account, or the seller releases a reservation, the first eligible student in line gets a fresh hold. The server skips suspended accounts, non-students, the seller, the departing buyer and anyone blocked in either direction with the seller. Skipped entries keep their place. If nobody qualifies, the listing reopens.
- Confirmed meetups offer a 30-minute calendar event (.ics) and quick updates sent in chat. The exported calendar event is a snapshot. Update it manually after rescheduling. The calendar file and receipt omit the handover code.
- **Profile → History** offers a plain-text receipt for code-confirmed handovers. Manually marking an item sold does not issue a receipt. Payments are handled in person.
- **Profile → Listings** shows views, saves, pending offers, completed deals and the sum of recorded completed sale prices. Swaps and giveaways do not add to sales value. Older active listings prompt the seller to confirm availability or change the listing status. The prompt does not remove listings.

### Phase 4 staging checks

1. Start with the legacy schema, including chat meetups, transactions, guardians, MFA and the pilot switch in `db/lockdown.sql`, and the Phase 3 migration. Enable pg_cron before applying [the deals migration](supabase/migrations/20261229121327_deals_and_selling.sql). Deploy the new client with the schema change because swap offers also use the new negotiation RPC. Leave the pilot pause unchanged.
2. Check that the job named `pasau-deal-maintenance` runs every minute. If pg_cron was missing during migration, enable it and run `select cron.schedule('pasau-deal-maintenance','* * * * *','select pasau_private.deal_maintenance()');` as the installing role. An administrator can adjust `hold_time`, `warn_before` and `check_after` on the single row in `pasau_private.deal_rules`. Defaults are 24 hours, one hour and 14 days. Upgrading never starts a timer on an existing reservation. Leave those holds untouched when reopening.
3. Use two student sessions and a third queued student to test notifications, counteroffers, cancellations, expired holds, queue promotion, arrival messages and a code-confirmed handover. Verify the receipt and seller totals. Check that a different account cannot see another student's deals or offers. Run database advisors on staging.
4. The student demo simulates these actions only in its own tab. The automated database suite invokes maintenance directly in PGlite. It does not exercise the cron service or a hosted Supabase instance.

## Phase 5 trust, safety and account controls

- **My deals** offers no-show reporting to either participant once an accepted meetup time has passed. Each can report that meetup once. Open a deal dispute from My deals or History. A report alone leaves the reservation and the other student's standing unchanged.
- **Safety** shows your reports and status changes. You can include one PNG, JPEG or WebP image of up to 1.5 MB. Remove personal details and handover codes from evidence. The private file is available to the reporter and authorized reviewers. **Admin → Reports** filters active and closed cases, supports explicit review, resolution or dismissal, and keeps suspension and listing removal separate.
- Select **Verified** to see how PasaU checked the school affiliation. Confirmed school email must match the current campus. A previously verified administrator without a matching school or approval record retains a badge labeled as verified before the current checks. Changing schools clears verification and invalidates any pending request. Manual requests need an address on the school's domain and independent confirmation by a moderator.
- Public seller profiles show median first reply time after replies to at least five distinct buyers. Automated meetup messages are excluded. Completion is the proportion of closed transactions with code-confirmed handovers, displayed after five completed or cancelled transactions. Manually marking an item sold does not count as a confirmed handover.
- **Admin → Pickup spots** requires a campus, a public location and a private validation note. No campus locations are pre-approved. The directory supplies checked choices for new listings and meetup proposals. Campuses without entries show suggestions. Existing meetup agreements stay unchanged.
- **Safety → Your data** and the guardian dashboard provide a JSON export and permanent account deletion. The export includes personal records and file references, excluding media, device drafts, auth secrets and handover codes. Deletion asks for a recent sign-in (within ten minutes), any configured second factor and a typed DELETE. It removes the account's stored files before deleting its Auth identity. A storage failure can leave a partial cleanup. A departed buyer's reservation passes to the next eligible student or reopens. Reports filed by others can retain text, meeting details and evidence after the account reference is cleared.

### Phase 5 staging checks

1. Start with the Phase 4 schema and legacy scripts including `db/campus-spots.sql`, `db/school-email.sql`, `db/guardians.sql`, `db/auto-verify.sql` and `db/two-step.sql`. Review the badge backfill on a staging copy. The [trust and accounts migration](supabase/migrations/20261229124442_trust_and_accounts.sql) clears existing badges without a matching confirmed email or a documented matching approved request. Review those records with the moderation team before rollout.
2. Apply the migration and deploy the [delete-account Edge Function](supabase/functions/delete-account/index.ts) with JWT verification enabled. Keep service credentials exclusively in the function environment. Keep `pasau_private` outside the exposed schemas. Release the client with the new functions because direct report and verification inserts are revoked. Keep the pilot pause in place.
3. Use disposable staging identities to verify Auth, MFA, storage ownership and cascaded deletion, including a buyer with a queued reservation. Confirm a third student cannot read another student's reports or images. Test duplicate and premature no-shows, status notifications and the school's pickup choices in both chat views. Run the database advisors on staging.
4. The local demo runs in an isolated tab with sample data. Its deletion action clears demo state only. The automated tests use fake clients for hosted Auth and Storage operations.

## Phase 6 student dashboard and campus activity

- **Profile → Dashboard** opens with pending offers, the upcoming meetup, progress, personalized picks, campus trends and requests. The seller tools remain under **Listings**. Trends use campus saves from the last seven days, with popular listings as a fallback.
- **Checklist** tracks needed, reserved and acquired items. Enter a budget for each and record actual spending when acquired. Checklist status is manual. Matches respect the budget and prioritize the course and campus. Entries are private and included in the account export.
- **PasaMatch** accepts course codes, ranks matching courses first, explains suggestions and lets students close fulfilled requests. Sellers can filter open requests. In **Sell**, a bundle contains 2–12 named items with individual comparison prices and one price for the set. One reservation covers the whole set.
- **Settings** includes English and Filipino, installation, offline history, low-data mode and optional push. The language switch covers primary screens and controls. Some legacy help, server messages and errors are still in English. Low-data mode skips marketplace photo downloads and compresses large uploads more aggressively.
- On HTTPS or localhost, the service worker provides a read-only offline page. This device retains summaries of up to 12 recently viewed public listings, including campus and pickup spot. Clear them in Settings, especially on a shared device. The offline cache excludes chat, reports, codes, photos and API responses. The demo uses tab storage for its summaries.
- **Admin → Overview** counts students active in the last 30 days, current listings by category, open requests and code-confirmed handovers. Reuse counts bundle components. Savings are estimates from recorded retail prices and exclude swaps and missing retail prices.

### Phase 6 staging checks

1. Apply [the semester migration](supabase/migrations/20261229193250_campus_semester.sql) on the Phase 5 staging schema with `db/matching.sql` in place. Enable pg_cron first. Confirm the `unicycle-meetup-reminders` job runs every five minutes. The migration replaces the old reminder schedule under the same name. Keep `pasau_private` outside the exposed schemas. Deploy the client after the schema update and leave the pilot pause unchanged.
2. For optional browser push, set the public VAPID key in `window.PASAU_PUSH_KEY` in `config.js`. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a contact mailto URL) and an independent `PUSH_DISPATCH_SECRET` in the function environment. Deploy [push-alerts](supabase/functions/push-alerts/index.ts) with JWT verification enabled. Keep private keys, service credentials and the dispatch secret out of the client.
3. Enable pg_net and Vault. Set Vault secrets `project_url`, `anon_jwt` (the legacy anon JWT) and `push_dispatch_secret` (matching the function secret). Run [schedule.sql](supabase/functions/push-alerts/schedule.sql) and check the one-minute `pasau-push` job. Delivery supports the Google, Mozilla, Apple and Windows endpoints listed in [delivery.mjs](supabase/functions/push-alerts/delivery.mjs).
4. Use a staging account to check installation, push opt-in, open-on-click and unsubscribe on real devices. Quiet hours use Manila time and suppress push during that period. In-app notices remain available. Push carries only the category and language. Demo alerts never contact a provider.

## Phase 7 from starter kit to handover

- **Profile → Checklist** has three editable examples and a blank starter kit. Add up to 12 items, or copy the first 12 from your checklist. The share link carries the visible program, year, titles, budgets and course codes. Anyone with the link can read that snapshot. It contains no private progress or account IDs. Importing requires a student account and confirmation. Existing titles are kept. Use **Ask PasaMatch** to review requests for missing items.
- **Reservations** can link automatically to one matching needed item. A course code alone never triggers the link. Ambiguous entries and swaps stay manual. Releasing an active reservation restores the entry. A code-confirmed handover records the agreed price, including zero for free items. Changing progress manually detaches the link.
- **Filters** now includes the exact edition, size or model from listings. This works with saved-search alerts, condition and course filters. The marketplace fetches ordered batches of 250 and skips rendering work for off-screen cards.
- **Listings** lets you preview and share a storefront with other signed-in students. It shows active items and bundles, the existing school verification and public seller record. Private controls stay on the owner's page. **Marketplace insights** shows campus demand, including requests open to any campus. Ranges use the last 90 days and require five distinct code-confirmed individual sales from three sellers in that campus category. Bundles, swaps, giveaways and pending deals are excluded.
- **My deals** opens up to three pickup choices in the listing. The other participant can confirm one time, decline or counter. A pending change leaves the original confirmed time in place. The earlier one-time proposal still works. Rescheduling requires a fresh calendar download.
- **History** includes the personal impact summary. Savings are estimates for received items with original prices, excluding swaps. Earnings sum confirmed sale prices. Given away is a subset of items passed on. A confirmed recipient can use **Pass it on again** to start an independent listing, check the details, choose a condition and add fresh photos. An earlier seller's photos and description are not copied.
- **Profile** keeps four common destinations in view and groups other tools under the three-dot button. Choose Filipino from Settings. Browser permission prompts and some backend messages may use a different language.

### Phase 7 staging and release

1. Use a staging copy with the legacy scripts and Phase 3 through Phase 6 applied. Run [the student lifecycle migration](supabase/migrations/20261229201345_student_lifecycle.sql) before releasing the matching pages. It updates the masked storefront view and adds transaction, scheduling and demand logic. Then apply [the queue promotion migration](supabase/migrations/20261229205742_consistent_queue_promotion.sql) before deploying the updated client. The new release request includes the buyer shown on screen. Verify public profile fields, hidden school details, suspended accounts, MFA and roles before rollout. Keep the pilot paused during validation.
2. Run database advisors against that staging project. Repeat two-student reservation races and competing offer decisions from separate connections. Confirm one reservation, one queue entry for a second claimant and one accepted offer per item. Try releasing an expiring reservation from a stale seller tab. Confirm the next eligible student gets one fresh hold and one turn notification. Test cancellation, alternatives, stale links, actual handover price, and the 90-day pricing threshold.
3. Complete the Phase 6 push setup on staging. Check install, reconnect, opt-in, quiet hours, open-on-click and unsubscribe with disposable student accounts on Android and iOS. The local demo has simulated delivery only. Do not send test notifications to actual students.

## Phase 8 database rollout

The paused pre-pilot installation is upgraded in one transaction named `phase_8_marketplace_rollout`. It includes the six SQL files through `consistent_queue_promotion` in timestamp order. Do not reapply them to an installation with that recorded rollout. For future migrations, check hosted migration history before syncing the local and remote versions.

The pre-pilot database was missing `messages.meetup_id` and `post_meetup_message`. The rollout restores the column, internal helper and proposal function from [chat-meetups.sql](db/chat-meetups.sql), stopping before `accept_meetup` to retain the newer acceptance and handover functions. It checks the pause, existing holds, badges, queues, notification counts and access grants before commit. The regular marketplace has no paid placement or payment API.

## Phase 8 listing boost demo

Open [the UC shirt in the judges’ demo](judges.html?explore&open=102) or go to **Profile → Listings** in that demo. Choose **Boost listing**, select **₱20 for 24 hours** or **₱49 for 3 days**, review the total, then confirm the simulated payment. The receipt shows the end time in the Philippines. **Boost history** is under the seller’s listings.

- One **Sponsored** spot appears above the matching newest listings. Matching boosts take turns when the results are refreshed in a different minute. The item occupies a single card. Campus and search filters, Saved, price sorting and blocks still apply.
- Only an available item for sale can be boosted. A reservation or sale hides it from the sponsored spot. The clock continues while unavailable. Each listing can have one current boost. A boost never changes who gets an item or the order of the queue.
- This demo uses sample listings and tab storage. It collects no payment details, sends no payment requests and has no effect on the live marketplace. Restarting the demo resets the sample data.

## Regression tests

Use Node.js 20 or later and Google Chrome. From the project root run

```bash
npm --prefix tests ci
npm --prefix tests test
```

The tests run the local pages in headless Chrome with demo records and simulated guest responses. The database tests use PGlite with the relevant legacy schema, local auth fixtures, and the Phase 3 through Phase 7 migrations. The PWA tests start their own loopback server, exercise offline browsing and simulate push delivery. No live account is required. The test dependencies stay inside `tests/` and are excluded from deployment.

## Deploy

```bash
npx vercel --prod
```
