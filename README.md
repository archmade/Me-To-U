# Me To U

A private romantic website made for two people.

## About

**Me To U** is a small, personal corner of the internet — a space shared by just two people. It isn't a public page or a social platform. It's a quiet place where one person can send something meaningful to the other, and where the two of them can keep the little things that matter: words, memories, and moments meant only for each other.

Everything here exists for a single audience of two.

## What it's for

- Saying the things that are easier to write than to speak
- Keeping small notes, thoughts, and reminders of affection in one place
- Celebrating shared memories and the ordinary days in between
- Giving two people a private home on the web that belongs to them alone

## Principles

- **Private by nature.** This is not meant to be discovered or indexed. It's for two people, not an audience.
- **Personal over polished.** The value is in the meaning, not the features.
- **Simple and quiet.** No noise, no feeds, no notifications demanding attention — just what was left here on purpose.

## Who it's for

Just us.

---

## Onboarding and private spaces

After sign-up, both people move through a resumable onboarding flow:

1. A welcome screen.
2. Profile setup — display name, username, and an optional avatar.
3. Creating one private couple space.
4. A single-use invitation link with a real, scannable QR code.
5. The invited partner signs in or creates an account, then joins that same space.
6. A connection screen that takes both people to the private dashboard.

Invitations are generated from 256 bits of cryptographic randomness. Only a
SHA-256 hash is stored in the database; the raw token is shown once to the
inviter. Tokens expire after 24 hours, are single-use, and are retired when a
new link is created. The database also enforces one space per person and a
maximum of two members per space.

## Private messages

Each couple space has a private thread at `/messages`, linked from the
dashboard and the navigation bar. Messages are text or a single shared photo
with an optional caption (up to 2,000 characters), and are readable and
sendable only by the current members of that space:

- **Private photo sharing:** attach one JPG, PNG, WebP, or GIF up to 8 MB,
  preview it before sending, watch upload progress, view it in a fullscreen
  lightbox, reply to it, react to it, or delete it. Photo messages live at
  `<couple_id>/<client_id>.<ext>` in the private `message-photos` Storage
  bucket. The bucket has a 8 MB object limit and an image MIME allow-list, and
  its Storage RLS policies only allow members of that couple folder to read,
  upload, replace, or delete objects. Photo message metadata is stored on
  `couple_messages` and validated again in SQL; a photo message may have an
  empty caption, while a text-only message still needs words.
- `couple_messages`, `couple_message_reactions`, and `couple_message_reads`
  have Row Level Security enabled; the only policies allow `SELECT` for
  authenticated members of the row's `couple_id`.
- There are no direct `INSERT`, `UPDATE`, or `DELETE` grants on any messaging
  table. All writes go through `SECURITY DEFINER` RPCs that re-check
  membership, derive ownership from `auth.uid()`, and validate input:
  `send_couple_message()` (extended with optional photo path, MIME type, and
  size; existing four-argument text sends still work),
  `edit_couple_message()`, `delete_couple_message()`,
  `toggle_couple_reaction()`, `clear_couple_messages()`,
  `mark_couple_messages_delivered()`, and `mark_couple_messages_read()`.
- `get_couple_messages()` returns newest-first pages with reply quotes,
  photo indicators, aggregated reactions, edit/delivery timestamps, and the
  partner's read cursor for members only.
- Members can delete their own messages (for both people), edit their own
  messages anytime, reply to messages, react with a small curated set of
  emojis, and clear the whole history for both people.
- Delivery (`Sent` / `Delivered` / `Read`) is tracked by the partner's
  acknowledgement and a monotonic read cursor per member, so receipts update
  live without writing a status to every row.
- Changes are delivered live over Supabase Realtime (Postgres Changes on all
  three tables). `REPLICA IDENTITY FULL` ensures UPDATE and DELETE events
  carry `couple_id` so Realtime can apply the same RLS policy per subscriber.
- A solo owner can open `/messages`, but the composer stays locked until their
  partner joins the space.
- Deleting or clearing a photo message removes its database row first, then
  the client asks Storage to remove the matching object using the member
  delete policy. If Storage cleanup fails (for example, while offline), the
  row is still gone; an unreferenced object can remain in the private bucket
  until it is cleaned up manually in **Storage**. Uploads are owner-scoped and
  idempotent for retries, so a failed send can be retried safely.

## Gifts and love letters

Each couple space has a private page at `/gifts`, linked from the dashboard and
the navigation bar:

- **Virtual gift shop:** nine curated gifts (roses, bouquet, teddy, chocolates,
  heart, love note, surprise box, starlight, toast), each with an optional
  personal note of up to 500 characters. Gift keys are validated in SQL as well
  as the UI.
- **Delivery and collection:** sending a gift shows an animated delivery
  notification. Received gifts appear in the collection with an unopened
  state and an opening animation; both sent and received history is kept
  permanently.
- **Favourites:** star any gift or sent letter to keep it in your own
  Favourites view, and tap the star again to remove it. Each partner keeps a
  separate favourites list; favourites survive reloads and sync live across
  that member's open tabs and devices.
- **Love letters:** write poems, notes, or long-form letters (up to 12,000
  characters) with preserved line breaks and spacing. Save and edit your own
  unsent drafts, send letters (which become immutable), and keep sent letters
  as personal favourites. Received, sent, drafts, and favourites have separate
  folders, and opening a letter plays a sealed-envelope animation.
- **Security:** `couple_gifts`, `couple_letters`, `couple_letter_favorites`,
  and `couple_gift_favorites` have Row Level Security enabled with `SELECT`
  policies restricted to `public.is_couple_member(couple_id)` for authenticated
  users. There are no direct `INSERT`, `UPDATE`, or `DELETE` grants; all writes
  go through `SECURITY DEFINER` RPCs that derive the sender and recipient from
  `auth.uid()` and the couple's members:
  `send_couple_gift()`, `mark_couple_gift_seen()`,
  `create_couple_letter_draft()`, `update_couple_letter_draft()`,
  `delete_couple_letter_draft()`, `send_couple_letter()`,
  `toggle_couple_letter_favorite()`, and `toggle_couple_gift_favorite()`. The
  internal `m2u_other_member()` helper is not callable by clients.
- **Realtime:** all four tables use `REPLICA IDENTITY FULL` and are added to
  the `supabase_realtime` publication so new gifts, letters, and each member's
  own favourites appear live.

## Installable app (PWA)

Me To U can be installed as a standalone, full-screen app without any extra
build dependency:

- `public/manifest.webmanifest` defines the name, short name, standalone
  display, `#fff8fb` theme/background colors, 192 px and 512 px icons, a
  maskable 512 px icon, and shortcuts to Messages and Gifts.
- `public/sw.js` is a small privacy-first service worker. It caches only the
  public manifest, public icons, and Vite's hashed `/assets/` build files, and
  serves a generic offline page if a navigation fails. It never caches
  navigations/HTML, `/rest/`, `/auth/`, `/storage/`, `/functions/`,
  `/realtime/`, API responses, auth data, messages, photos, gifts, letters,
  or push subscription data.
- `src/lib/pwa.js` captures `beforeinstallprompt`, registers `/sw.js`, detects
  standalone display and platform, and exposes `usePwaInstall()`.
- The **Install Me To U** card appears on the landing page and private
  dashboard. Where the browser supports its native install prompt, the button
  opens it; otherwise it shows platform-specific instructions for iOS Safari
  (Share → Add to Home Screen), Android browsers, and desktop browsers.
  Installed sessions show an “Installed” state instead of the install button.
- Installation requires HTTPS in production (or `localhost` during local
  development). `vercel.json` serves `/sw.js` and the manifest with
  revalidation so updates are picked up.

## Private Web Push notifications

Real Web Push notifications are sent through the browser's push service, not
in-app alerts or browser `alert()` popups.

- **Explicit permission:** the signed-in user must press **Enable
  notifications** on the dashboard. Only that click calls
  `Notification.requestPermission()` and creates a push subscription. An
  existing already-granted subscription is re-attached silently on app load;
  the app never prompts automatically.
- **Database and RLS:** `couple_push_subscriptions` stores one row per browser
  endpoint (globally unique endpoint, owner/couple, failure counters, and
  `disabled_at`), `couple_push_preferences` stores each user's master switch
  and category switches (`messages`, `photos`, `gifts`, `letters`), and
  `couple_push_notifications` is a server-only delivery queue. Clients may
  only `SELECT` their own subscriptions/preferences; writes go through the
  `SECURITY DEFINER` RPCs `save_couple_push_subscription()`,
  `remove_couple_push_subscription()`, `set_couple_push_preferences()`, and
  `m2u_claim_push_notifications()` (the claim RPC is executable only by
  `service_role`).
- **Queueing:** triggers on photo/text messages, gifts, and letters queue one
  notification for the recipient, skip the actor's own actions, deduplicate
  by kind/target/recipient, and respect membership. Queueing errors are
  warnings and never block sending the underlying message, gift, or letter.
- **Delivery:** the `push-dispatch` Edge Function claims pending rows, checks
  the recipient's current membership and preferences, loads active
  subscriptions for that couple, encrypts an `aes128gcm` payload, and signs
  requests with VAPID ES256 using Web Crypto. It disables endpoints that
  return `404`/`410`, retries transient failures up to the attempt limit
  defined in SQL/dispatcher, and never exposes VAPID private keys or the
  service-role key to the frontend.
- **Privacy-conscious payloads:** every notification carries only a generic
  title (`Me To U`), a generic body such as “You have a new private message.”,
  the in-app route (`/messages` or `/gifts`), kind, and a dedupe tag. Message
  text, captions, photo content, gift notes, letter text, and email addresses
  never travel in a push payload.
- **Clicking a notification:** the service worker focuses an existing Me To U
  window and asks it to route in place (or opens `/messages` or `/gifts`),
  after validating that the target is a same-origin in-app path.
- **Dashboard controls:** enable notifications on the current device, turn
  this device off, pause all notifications without removing the device, or
  toggle message/photo/gift/letter categories. Blocked, unsupported,
  not-configured, expired-endpoint, and not-yet-migrated states each show a
  clear message.

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in your Supabase project URL,
   browser-safe publishable key, and public Web Push key:

   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   VITE_VAPID_PUBLIC_KEY=your-public-vapid-key
   ```

   `VITE_VAPID_PUBLIC_KEY` is the base64url uncompressed P-256 public key
   from your VAPID key pair. It is safe to ship to browsers. Never put the
   VAPID private key, Supabase service-role key, or `PUSH_DISPATCH_SECRET` in
   a `VITE_*` variable or any file committed to the repo.

3. In the Supabase Dashboard, open **SQL Editor** and run, in order:
   - `supabase/schema.sql` (if it has not already been run)
   - `supabase/onboarding.sql`
   - `supabase/messaging.sql`
   - `supabase/gifts_letters.sql`
   - `supabase/photos_pwa_push.sql`

   The onboarding SQL creates the couple and invitation tables, RPCs,
   Row Level Security policies, the two-member maximum trigger, and the private
   `avatars` storage bucket. The messaging SQL creates `couple_messages`,
   `couple_message_reactions`, and `couple_message_reads`, their policies and
   RPCs, and adds all three tables to the `supabase_realtime` publication.
   The gifts and letters SQL creates `couple_gifts`, `couple_letters`,
   `couple_letter_favorites`, and `couple_gift_favorites`, their policies,
   RPCs, and Realtime publication entries. The photos/PWA/push SQL adds the
   photo metadata columns and updated message RPCs, the private
   `message-photos` Storage bucket and its member-scoped Storage policies, the
   push subscription/preferences/queue tables and RLS, notification queue
   triggers, and the service-role-only dispatch claim RPC. All five files are
   idempotent.

   If you already ran an earlier version of `supabase/messaging.sql`, run it
   again before using reply, edit, delete, reactions, clear chat, delivery/read
   receipts, or photos — and then run `supabase/photos_pwa_push.sql` again
   afterwards so the photo columns and updated message RPCs are restored. If
   you re-apply `supabase/messaging.sql` in the future, always follow it with
   `supabase/photos_pwa_push.sql`. Run `supabase/gifts_letters.sql` again
   before using the gift shop, love letters, or favourites if your project
   predates that file.

   To confirm everything applied, open `supabase/verify.sql`, paste it into a
   new SQL Editor query, and run it. Every table, function, bucket, policy,
   publication entry, and trigger should show `present = true`. The file is
   read-only.

4. Deploy the username sign-in Edge Function. Email sign-in works without it,
   but signing in with a username does not.

   With the Supabase CLI:

   ```bash
   npx supabase login
   npx supabase functions deploy sign-in-with-username \
     --no-verify-jwt --project-ref terzbhyairdvvrejoiry
   ```

   `--no-verify-jwt` is required because a signed-out person has no JWT yet.
   The function itself checks the username and password and returns only the
   session tokens.

   Dashboard alternative: **Edge Functions → Deploy a new function**, name it
   `sign-in-with-username`, paste the contents of
   `supabase/functions/sign-in-with-username/index.ts`, turn **Verify JWT** off,
   and deploy.

   Optionally set an `APP_ORIGINS` secret to a comma-separated list of allowed
   origins (for example `http://localhost:5173,https://your-domain.com`). If it
   is unset, any origin may call the function. No other secrets are needed:
   Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge
   Functions automatically.

5. Generate a VAPID key pair once for Web Push, then deploy the
   `push-dispatch` Edge Function. You can use any standard Web Push tool to
   generate the P-256 pair, for example:

   ```bash
   npx web-push generate-vapid-keys
   ```

   Put the **public** key in `VITE_VAPID_PUBLIC_KEY` in your local `.env` (and
   in your hosting provider's build environment), then rebuild/redeploy the
   frontend. Store both VAPID keys and a subject as Supabase Edge Function
   secrets, plus a long random `PUSH_DISPATCH_SECRET`:

   ```bash
   npx supabase secrets set --project-ref terzbhyairdvvrejoiry \
     VAPID_SUBJECT="mailto:you@example.com" \
     VAPID_PUBLIC_KEY="<public-key-from-pair>" \
     VAPID_PRIVATE_KEY="<private-key-from-pair>" \
     PUSH_DISPATCH_SECRET="<random-long-secret>"

   npx supabase functions deploy push-dispatch \
     --no-verify-jwt --project-ref terzbhyairdvvrejoiry
   ```

   `--no-verify-jwt` is required because scheduled calls use the dedicated
   `PUSH_DISPATCH_SECRET` rather than a signed-in user's JWT; the function
   itself rejects unauthorized calls and also accepts the service-role key.
   Keep `VAPID_PRIVATE_KEY`, the service-role key, and
   `PUSH_DISPATCH_SECRET` server-side only. The public key must match the
   deployed secret or browsers will reject subscriptions.

   Dashboard alternative: create the function named `push-dispatch`, copy
   `supabase/functions/push-dispatch/index.ts` and
   `supabase/functions/push-dispatch/webpush.ts`, turn **Verify JWT** off,
   add the secrets above in **Edge Functions → Secrets**, and deploy.

   The dispatcher does not poll by itself. Trigger it on a schedule (for
   example every minute) using Supabase Cron / a scheduled Edge Function
   invocation or an external scheduler, calling:

   ```bash
   curl -X POST \
     "https://terzbhyairdvvrejoiry.supabase.co/functions/v1/push-dispatch" \
     -H "Authorization: Bearer <PUSH_DISPATCH_SECRET>" \
     -H "Content-Type: application/json" \
     -d '{}'
   ```

   If you schedule it from inside Postgres with `pg_cron`/`pg_net`, keep the
   secret in Supabase Vault or another server-side secret store — never in a
   browser variable or committed SQL. Without a scheduled trigger, queued
   notifications remain pending and no push is delivered.

6. In **Authentication → URL Configuration**, set the Site URL to your app URL
   and add your local and production origins to the redirect allow list, for
   example:

   ```text
   http://localhost:5173/**
   https://your-production-domain.com/**
   ```

7. Start the app:

   ```bash
   npm run dev
   ```

   Service workers and Web Push require a secure context: `localhost` works
   for local development, while phones and production deployments need HTTPS.
   To test installation and notifications on a phone, deploy to an HTTPS
   preview/production URL rather than a plain-HTTP LAN address. For phone
   onboarding QR-code checks on your local network only, you can still run
   `npm run dev -- --host` and open the Vite LAN URL (for example
   `http://192.168.1.20:5173`); installation and push will stay unavailable on
   that non-secure origin.

## Troubleshooting the reported errors

These messages all point at the same root cause: the Supabase project is live,
but the app's database objects have not been created in it.

| Message | Missing object | Fix |
| --- | --- | --- |
| “We couldn't load your profile…” | `public.profiles` or its policies | Run `supabase/schema.sql`, then `supabase/onboarding.sql` |
| “We couldn't load your couple space…” | `get_my_couple()` / couple tables | Run `supabase/onboarding.sql` |
| “We couldn't check that username right now…” | `is_username_available()` | Run `supabase/schema.sql` |
| Username sign-in says it is unavailable | `sign-in-with-username` Edge Function | Deploy it using step 4 above |
| Avatar upload fails | private `avatars` storage bucket | Run `supabase/onboarding.sql` |
| “Private messaging isn't set up yet…” | `couple_messages`, its RPCs, or Realtime publication | Run `supabase/messaging.sql`, then `supabase/photos_pwa_push.sql` |
| “Gifts and love letters aren't set up yet…” | `couple_gifts` / `couple_letters`, their RPCs, or Realtime publication | Run `supabase/gifts_letters.sql` |
| Photo upload or photo message fails | private `message-photos` bucket, Storage policies, or photo metadata columns/RPCs | Run `supabase/photos_pwa_push.sql` (after `messaging.sql` and `gifts_letters.sql`) |
| “Notifications aren't set up yet…” | push tables, triggers, or RPCs | Run `supabase/photos_pwa_push.sql` |
| Notifications show “Not configured” | missing `VITE_VAPID_PUBLIC_KEY` in the frontend build | Add the public VAPID key to `.env` and rebuild/redeploy |
| Push enabled but nothing arrives | dispatcher not deployed, not scheduled, missing secrets, or mismatched VAPID keys | Deploy `push-dispatch` with its secrets and schedule; verify `VITE_VAPID_PUBLIC_KEY` matches `VAPID_PUBLIC_KEY` |
| Install button not shown / only instructions | browser does not offer a native prompt (common on iOS Safari and some desktop browsers) | Follow the modal instructions (Share → Add to Home Screen / Add to Dock); use HTTPS or `localhost` |

The app now logs the real Supabase error code, message, details, and hint to the
browser console in development. It never logs passwords, tokens, or emails.

Run `supabase/verify.sql` after the migrations to confirm every table, function,
trigger, policy, and the storage bucket exists. If you still see an error, check
the browser console for the `[MeToU]` entry; the `code` and `message` fields
identify the exact missing object.

## Testing the two-person flow locally

Use two different browser profiles — for example a normal window and an
incognito window — because Supabase keeps one session per browser profile.

1. **Owner:** register, then complete the welcome screen, profile, and space.
2. Copy the invitation link or scan the QR code with a phone. Verify that the
   link opens `/join?token=…` and shows the inviter and space name.
3. **Partner:** open the invitation in the second browser. Register or sign in,
   then press **Join**.
4. Complete the partner profile if prompted. Both windows should show the
   connection screen and then the private dashboard.
5. On the owner's screen, the invitation step polls every few seconds and
   should move to the connection screen automatically.
6. Re-open the same invitation link after joining — it must show a “used” state.
7. Close the browser during onboarding and sign in again. The app should resume
   at the correct database-backed step, with the same invitation link when it is
   still valid.
8. Open **Messages** from the dashboard or navbar in both windows. Send a
   message from one window; it should appear instantly in the other with the
   correct sender bubble. Reload to confirm the history persists.
9. Sign in with a third account that belongs to a different space (or is still
   in onboarding) and confirm it cannot read the first space's messages. A solo
   owner should see the locked composer until their partner joins.
10. Open **Gifts & letters** from the dashboard or navbar in both windows. Send
    a gift with a note from one window; it should appear instantly in the other
    with an animated delivery notification and an unopened card. Open the gift
    and reload both windows to confirm the history and opened state persist.
    Star the gift as a favourite, confirm it appears under **Gift collection →
    Favourites** in that window only, then reload to confirm the favourite
    survives. Tap the star again to remove it.
11. Write a love letter, save it as a draft, edit the draft, then send it.
    Confirm the letter appears in the partner's Received folder with line
    breaks intact, can be opened with the envelope animation, and can be saved
    as a favourite independently by each partner. Confirm sent letters cannot
    be edited.
12. Sign in with a third account from a different space and confirm it sees
    none of these gifts, letters, gift favourites, or letter favourites.
13. **Photo messages:** in both windows open **Messages**. Attach a JPG, PNG,
    WebP, or GIF under 8 MB — once with a caption and once on its own. Confirm
    the preview, upload progress, optimistic bubble, and the partner window
    updating live. Click the photo to open the fullscreen viewer and close it
    with Escape, the backdrop, or the close button. Reply to a photo, react to
    it, edit its caption (including clearing the caption), delete it, and
    reload both windows. Confirm a third account from another space cannot see
    messages or photos, and that an unsigned direct Storage URL for
    `message-photos` is denied. Test an unsupported file type and an oversized
    file to confirm validation. With DevTools offline (or by blocking the
    upload request), confirm the failed bubble offers **Retry** and succeeds
    once back online. Clear the chat and confirm history and (where cleanup
    succeeded) Storage objects are removed.
14. **PWA installation:** build and preview (`npm run build`, then
    `npm run preview`) on `localhost` or deploy to HTTPS. In desktop
    Chrome/Edge, press **Install Me To U** and accept the native prompt;
    confirm the installed state appears, the app opens in its own window, and
    the manifest/icons load in DevTools → Application. Repeat on Android
    Chrome. On iOS Safari, confirm the install instructions modal appears and
    that Share → Add to Home Screen opens the standalone app with the proper
    icon. In DevTools → Application → Service Workers/Cache Storage, verify
    only public icons, manifest, and hashed `/assets/` files are cached — never
    HTML navigations, `/rest/`, `/auth/`, `/storage/`, `/functions/`, or
    private content. With the network offline, a navigation should show only
    the generic offline page.
15. **Web Push notifications:** after applying the migration, adding
    `VITE_VAPID_PUBLIC_KEY`, deploying `push-dispatch`, and scheduling it, sign
    in on the dashboard and click **Enable notifications** (one browser
    profile per device). Accept the browser prompt. Send a message, a photo, a
    gift, and a love letter from the other window. The recipient should get one
    generic notification per action (no message text, caption, photo, gift
    note, or letter text) and the sender should not be notified for their own
    actions. Click a notification and confirm an existing Me To U window
    focuses and routes to `/messages` or `/gifts`; with no window open, a new
    one opens at the right route. Toggle a category off, then have the partner
    perform that action and confirm no notification arrives for it. Pause
    **All notifications**, then turn the device off and confirm the
    subscription row is removed. Reloading with an already-granted
    subscription should re-attach silently without prompting; a browser denied
    permission should show the blocked state and instructions, not a repeated
    prompt.
16. **Security checks:** in SQL, confirm a third account cannot select another
    user's `couple_push_subscriptions` or `couple_push_preferences` and cannot
    execute `m2u_claim_push_notifications()`. Confirm a member can only manage
    their own push endpoints and that photo Storage objects are scoped to their
    couple folder. Re-run `supabase/verify.sql` and confirm every row is
    present.

To test an expired invitation, create one and then mark it expired in the SQL
editor:

```sql
update public.couple_invitations
set expires_at = now()
where used_at is null and revoked_at is null;
```

Reload the invitation link and confirm the expired state.

If email confirmation is enabled, new sign-ups must confirm their email before
signing in. For a quicker local test you can temporarily disable email
confirmations in **Authentication → Providers → Email**, or use two real
mailboxes.

---

*Me to you.*
