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
dashboard and the navigation bar. Messages are text only, up to 2,000
characters, and are readable and sendable only by the current members of that
space:

- `couple_messages`, `couple_message_reactions`, and `couple_message_reads`
  have Row Level Security enabled; the only policies allow `SELECT` for
  authenticated members of the row's `couple_id`.
- There are no direct `INSERT`, `UPDATE`, or `DELETE` grants on any messaging
  table. All writes go through `SECURITY DEFINER` RPCs that re-check
  membership, derive ownership from `auth.uid()`, and validate input:
  `send_couple_message()`, `edit_couple_message()`, `delete_couple_message()`,
  `toggle_couple_reaction()`, `clear_couple_messages()`,
  `mark_couple_messages_delivered()`, and `mark_couple_messages_read()`.
- `get_couple_messages()` returns newest-first pages with reply quotes,
  aggregated reactions, edit/delivery timestamps, and the partner's read
  cursor for members only.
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

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Make sure `.env` contains your Supabase project URL and publishable key:

   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

3. In the Supabase Dashboard, open **SQL Editor** and run, in order:
   - `supabase/schema.sql` (if it has not already been run)
   - `supabase/onboarding.sql`
   - `supabase/messaging.sql`

   The onboarding SQL creates the couple and invitation tables, RPCs,
   Row Level Security policies, the two-member maximum trigger, and the private
   `avatars` storage bucket. The messaging SQL creates `couple_messages`,
   `couple_message_reactions`, and `couple_message_reads`, their policies and
   RPCs, and adds all three tables to the `supabase_realtime` publication.
   All three files are idempotent; if you already ran an earlier version, run
   `supabase/messaging.sql` again before using reply, edit, delete, reactions,
   clear chat, or delivery/read receipts.

   To confirm everything applied, open `supabase/verify.sql`, paste it into a
   new SQL Editor query, and run it. Every table and function should show
   `present = true`, and the sign-up trigger should be listed. The file is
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

5. In **Authentication → URL Configuration**, set the Site URL to your app URL
   and add your local and production origins to the redirect allow list, for
   example:

   ```text
   http://localhost:5173/**
   https://your-production-domain.com/**
   ```

6. Start the app:

   ```bash
   npm run dev
   ```

   To scan the QR code with a phone on your local network, start Vite with
   `npm run dev -- --host` and open the app using your computer's LAN address
   (for example `http://192.168.1.20:5173`) so the generated QR points somewhere
   the phone can reach.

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
| “Private messaging isn't set up yet…” | `couple_messages`, its RPCs, or Realtime publication | Run `supabase/messaging.sql` |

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
