-- ============================================================
-- Me To U — virtual gifts and love letters
-- Run this AFTER supabase/schema.sql, supabase/onboarding.sql,
-- and supabase/messaging.sql in:
-- Supabase Dashboard → SQL Editor → New query
--
-- Safe to run again; it only creates or replaces the objects
-- below. No existing rows are removed or modified.
--
-- Access rules:
--   * Only signed-in members of a couple space can read its gifts,
--     letters, and favorites.
--   * Sender identity (and the recipient) is derived from auth.uid()
--     and couple_members inside security definer RPCs.
--   * There are no direct INSERT/UPDATE/DELETE grants on any of
--     these tables; all writes go through the RPCs below.
--   * Drafts can only be edited, deleted, or sent by their author.
-- ============================================================

do $$
begin
  if to_regclass('public.couple_members') is null then
    raise exception
      'Me To U setup: run supabase/onboarding.sql before supabase/gifts_letters.sql.';
  end if;
end
$$;

-- 1. Tables ----------------------------------------------------

-- Curated virtual gift catalog. Keeping the allowed keys in the database
-- prevents a client from inventing items or injecting arbitrary content.
create table if not exists public.couple_gifts (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  gift_key text not null,
  message text,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  constraint couple_gifts_gift_key_check
    check (
      gift_key in (
        'roses', 'bouquet', 'teddy', 'chocolates', 'heart',
        'love_note', 'surprise', 'starlight', 'toast'
      )
    ),
  constraint couple_gifts_message_format
    check (
      message is null
      or char_length(btrim(message)) between 1 and 500
    ),
  constraint couple_gifts_distinct_members
    check (sender_id <> recipient_id)
);

create index if not exists couple_gifts_couple_created_idx
  on public.couple_gifts (couple_id, created_at desc, id desc);

create index if not exists couple_gifts_recipient_idx
  on public.couple_gifts (recipient_id, created_at desc);

-- Letters keep their raw body so line breaks and spacing are preserved.
-- Drafts may be temporarily empty while being written; only sent letters
-- must have a title and non-blank body.
create table if not exists public.couple_letters (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '',
  body text not null default '',
  status text not null default 'draft',
  sent_at timestamptz,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint couple_letters_status_check
    check (status in ('draft', 'sent')),
  constraint couple_letters_sent_at_check
    check ((status = 'sent') = (sent_at is not null)),
  constraint couple_letters_title_format
    check (char_length(title) <= 120),
  constraint couple_letters_body_format
    check (char_length(body) <= 12000),
  constraint couple_letters_sent_content
    check (
      status = 'draft'
      or (
        char_length(btrim(title)) between 1 and 120
        and body ~ '[^[:space:]]'
        and char_length(body) between 1 and 12000
      )
    ),
  constraint couple_letters_distinct_members
    check (sender_id <> recipient_id)
);

create index if not exists couple_letters_couple_updated_idx
  on public.couple_letters (couple_id, updated_at desc, id desc);

create index if not exists couple_letters_sender_status_idx
  on public.couple_letters (sender_id, status, updated_at desc);

-- Favorites are personal to each member, so one partner can favorite a
-- letter without changing the other partner's view.
create table if not exists public.couple_letter_favorites (
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  letter_id uuid not null references public.couple_letters (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (letter_id, user_id)
);

create index if not exists couple_letter_favorites_couple_user_idx
  on public.couple_letter_favorites (couple_id, user_id);

-- Gift favorites are also personal to each member.
create table if not exists public.couple_gift_favorites (
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  gift_id uuid not null references public.couple_gifts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (gift_id, user_id)
);

create index if not exists couple_gift_favorites_couple_user_idx
  on public.couple_gift_favorites (couple_id, user_id);

-- 2. Row Level Security ----------------------------------------

alter table public.couple_gifts enable row level security;
alter table public.couple_letters enable row level security;
alter table public.couple_letter_favorites enable row level security;
alter table public.couple_gift_favorites enable row level security;

-- Supabase grants privileges on public tables to anon/authenticated by
-- default. Expose reads only; Realtime evaluates these SELECT policies
-- for each subscriber.
revoke all on table public.couple_gifts from public, anon, authenticated;
grant select on table public.couple_gifts to authenticated;

revoke all on table public.couple_letters from public, anon, authenticated;
grant select on table public.couple_letters to authenticated;

revoke all on table public.couple_letter_favorites from public, anon, authenticated;
grant select on table public.couple_letter_favorites to authenticated;

revoke all on table public.couple_gift_favorites from public, anon, authenticated;
grant select on table public.couple_gift_favorites to authenticated;

drop policy if exists "Gifts are readable by the space members" on public.couple_gifts;
create policy "Gifts are readable by the space members"
  on public.couple_gifts
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

drop policy if exists "Letters are readable by the space members" on public.couple_letters;
create policy "Letters are readable by the space members"
  on public.couple_letters
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

drop policy if exists "Letter favorites are readable by the space members" on public.couple_letter_favorites;
create policy "Letter favorites are readable by the space members"
  on public.couple_letter_favorites
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

drop policy if exists "Gift favorites are readable by the space members" on public.couple_gift_favorites;
create policy "Gift favorites are readable by the space members"
  on public.couple_gift_favorites
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

-- 3. Internal partner lookup -----------------------------------
-- Not callable by clients; RPCs below resolve the recipient server-side
-- so a caller can never target an arbitrary user or couple.

create or replace function public.m2u_other_member(
  p_couple_id uuid,
  p_user_id uuid
)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select cm.user_id
  from public.couple_members cm
  where cm.couple_id = p_couple_id
    and cm.user_id <> p_user_id
  limit 1;
$$;

revoke all on function public.m2u_other_member(uuid, uuid)
  from public, anon, authenticated;

-- 4. RPC: send a virtual gift ---------------------------------

create or replace function public.send_couple_gift(
  p_couple_id uuid,
  p_gift_key text,
  p_message text default null
)
returns public.couple_gifts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_partner uuid;
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_row public.couple_gifts%rowtype;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = p_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = p_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  v_partner := public.m2u_other_member(p_couple_id, v_user);
  if v_partner is null then
    raise exception 'M2U_PARTNER_NOT_JOINED';
  end if;

  if p_gift_key is null or p_gift_key not in (
    'roses', 'bouquet', 'teddy', 'chocolates', 'heart',
    'love_note', 'surprise', 'starlight', 'toast'
  ) then
    raise exception 'M2U_GIFT_INVALID';
  end if;

  if v_message is not null and char_length(v_message) > 500 then
    raise exception 'M2U_GIFT_MESSAGE_TOO_LONG';
  end if;

  insert into public.couple_gifts (
    couple_id, sender_id, recipient_id, gift_key, message
  )
  values (p_couple_id, v_user, v_partner, p_gift_key, v_message)
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.send_couple_gift(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.send_couple_gift(uuid, text, text)
  to authenticated;

-- 5. RPC: acknowledge a received gift -------------------------

create or replace function public.mark_couple_gift_seen(p_gift_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select g.couple_id
    into v_couple_id
    from public.couple_gifts g
   where g.id = p_gift_id;

  if v_couple_id is null then
    raise exception 'M2U_GIFT_NOT_FOUND';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = v_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = v_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  update public.couple_gifts g
     set seen_at = coalesce(g.seen_at, now())
   where g.id = p_gift_id
     and g.recipient_id = v_user;

  if not found then
    raise exception 'M2U_GIFT_NOT_FOUND';
  end if;

  return p_gift_id;
end;
$$;

revoke all on function public.mark_couple_gift_seen(uuid)
  from public, anon, authenticated;
grant execute on function public.mark_couple_gift_seen(uuid)
  to authenticated;

-- 6. RPC: create a love letter draft --------------------------

create or replace function public.create_couple_letter_draft(
  p_couple_id uuid,
  p_title text default null,
  p_body text default null
)
returns public.couple_letters
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_partner uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := coalesce(p_body, '');
  v_row public.couple_letters%rowtype;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = p_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = p_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  v_partner := public.m2u_other_member(p_couple_id, v_user);
  if v_partner is null then
    raise exception 'M2U_PARTNER_NOT_JOINED';
  end if;

  if char_length(v_title) > 120 then
    raise exception 'M2U_LETTER_TITLE_TOO_LONG';
  end if;

  if char_length(v_body) > 12000 then
    raise exception 'M2U_LETTER_TOO_LONG';
  end if;

  insert into public.couple_letters (
    couple_id, sender_id, recipient_id, title, body, status
  )
  values (p_couple_id, v_user, v_partner, v_title, v_body, 'draft')
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.create_couple_letter_draft(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.create_couple_letter_draft(uuid, text, text)
  to authenticated;

-- 7. RPC: edit your own unsent draft --------------------------

create or replace function public.update_couple_letter_draft(
  p_letter_id uuid,
  p_title text,
  p_body text
)
returns public.couple_letters
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
  v_sender_id uuid;
  v_status text;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := coalesce(p_body, '');
  v_row public.couple_letters%rowtype;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select l.couple_id, l.sender_id, l.status
    into v_couple_id, v_sender_id, v_status
    from public.couple_letters l
   where l.id = p_letter_id;

  if v_couple_id is null then
    raise exception 'M2U_LETTER_NOT_FOUND';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = v_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = v_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  if v_sender_id <> v_user then
    raise exception 'M2U_LETTER_NOT_YOURS';
  end if;

  if v_status <> 'draft' then
    raise exception 'M2U_LETTER_ALREADY_SENT';
  end if;

  if char_length(v_title) > 120 then
    raise exception 'M2U_LETTER_TITLE_TOO_LONG';
  end if;

  if char_length(v_body) > 12000 then
    raise exception 'M2U_LETTER_TOO_LONG';
  end if;

  update public.couple_letters l
     set title = v_title,
         body = v_body,
         edited_at = now(),
         updated_at = now()
   where l.id = p_letter_id
     and l.sender_id = v_user
     and l.status = 'draft'
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.update_couple_letter_draft(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.update_couple_letter_draft(uuid, text, text)
  to authenticated;

-- 8. RPC: delete your own unsent draft ------------------------

create or replace function public.delete_couple_letter_draft(p_letter_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
  v_sender_id uuid;
  v_status text;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select l.couple_id, l.sender_id, l.status
    into v_couple_id, v_sender_id, v_status
    from public.couple_letters l
   where l.id = p_letter_id;

  if v_couple_id is null then
    raise exception 'M2U_LETTER_NOT_FOUND';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = v_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = v_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  if v_sender_id <> v_user then
    raise exception 'M2U_LETTER_NOT_YOURS';
  end if;

  if v_status <> 'draft' then
    raise exception 'M2U_LETTER_ALREADY_SENT';
  end if;

  delete from public.couple_letters l
   where l.id = p_letter_id
     and l.sender_id = v_user
     and l.status = 'draft';

  if not found then
    raise exception 'M2U_LETTER_NOT_FOUND';
  end if;

  return p_letter_id;
end;
$$;

revoke all on function public.delete_couple_letter_draft(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_couple_letter_draft(uuid)
  to authenticated;

-- 9. RPC: send a finished letter ------------------------------
-- Once sent, a letter becomes immutable so the recipient can trust
-- what they read.

create or replace function public.send_couple_letter(p_letter_id uuid)
returns public.couple_letters
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
  v_sender_id uuid;
  v_status text;
  v_title text;
  v_body text;
  v_row public.couple_letters%rowtype;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select l.couple_id, l.sender_id, l.status, l.title, l.body
    into v_couple_id, v_sender_id, v_status, v_title, v_body
    from public.couple_letters l
   where l.id = p_letter_id;

  if v_couple_id is null then
    raise exception 'M2U_LETTER_NOT_FOUND';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = v_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = v_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  if v_sender_id <> v_user then
    raise exception 'M2U_LETTER_NOT_YOURS';
  end if;

  if v_status <> 'draft' then
    raise exception 'M2U_LETTER_ALREADY_SENT';
  end if;

  if char_length(btrim(v_title)) not between 1 and 120 then
    raise exception 'M2U_LETTER_TITLE_REQUIRED';
  end if;

  if v_body !~ '[^[:space:]]' or char_length(v_body) > 12000 then
    raise exception 'M2U_LETTER_EMPTY';
  end if;

  update public.couple_letters l
     set status = 'sent',
         sent_at = now(),
         updated_at = now()
   where l.id = p_letter_id
     and l.sender_id = v_user
     and l.status = 'draft'
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.send_couple_letter(uuid)
  from public, anon, authenticated;
grant execute on function public.send_couple_letter(uuid)
  to authenticated;

-- 10. RPC: favorite or unfavorite a sent letter ----------------

create or replace function public.toggle_couple_letter_favorite(p_letter_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
  v_status text;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select l.couple_id, l.status
    into v_couple_id, v_status
    from public.couple_letters l
   where l.id = p_letter_id;

  if v_couple_id is null then
    raise exception 'M2U_LETTER_NOT_FOUND';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = v_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = v_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  if v_status <> 'sent' then
    raise exception 'M2U_LETTER_NOT_SENT';
  end if;

  delete from public.couple_letter_favorites f
   where f.letter_id = p_letter_id
     and f.couple_id = v_couple_id
     and f.user_id = v_user;

  if found then
    return false;
  end if;

  insert into public.couple_letter_favorites (couple_id, letter_id, user_id)
  values (v_couple_id, p_letter_id, v_user)
  on conflict (letter_id, user_id) do nothing;

  return true;
end;
$$;

revoke all on function public.toggle_couple_letter_favorite(uuid)
  from public, anon, authenticated;
grant execute on function public.toggle_couple_letter_favorite(uuid)
  to authenticated;

-- 11. RPC: favorite or unfavorite a gift -----------------------

create or replace function public.toggle_couple_gift_favorite(p_gift_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select g.couple_id
    into v_couple_id
    from public.couple_gifts g
   where g.id = p_gift_id;

  if v_couple_id is null then
    raise exception 'M2U_GIFT_NOT_FOUND';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_couple_id::text, 0));
  perform cm.user_id
  from public.couple_members cm
  where cm.couple_id = v_couple_id
  for share;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = v_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  delete from public.couple_gift_favorites f
   where f.gift_id = p_gift_id
     and f.couple_id = v_couple_id
     and f.user_id = v_user;

  if found then
    return false;
  end if;

  insert into public.couple_gift_favorites (couple_id, gift_id, user_id)
  values (v_couple_id, p_gift_id, v_user)
  on conflict (gift_id, user_id) do nothing;

  return true;
end;
$$;

revoke all on function public.toggle_couple_gift_favorite(uuid)
  from public, anon, authenticated;
grant execute on function public.toggle_couple_gift_favorite(uuid)
  to authenticated;

-- 12. Realtime -------------------------------------------------
-- REPLICA IDENTITY FULL ensures UPDATE/DELETE events include couple_id
-- so the SELECT policies above filter events per subscriber.

alter table public.couple_gifts replica identity full;
alter table public.couple_letters replica identity full;
alter table public.couple_letter_favorites replica identity full;
alter table public.couple_gift_favorites replica identity full;

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'couple_gifts',
      'couple_letters',
      'couple_letter_favorites',
      'couple_gift_favorites'
    ]
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;
