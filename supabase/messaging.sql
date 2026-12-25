-- ============================================================
-- Me To U — private messages between the two members of a space
-- Run this AFTER supabase/schema.sql and supabase/onboarding.sql.
-- Safe to run again; it only creates or replaces objects below.
--
-- Access rules:
--   * Only signed-in members of a couple space can read its messages,
--     reactions, and read receipts.
--   * Members can only send, edit, or delete as themselves.
--   * Anonymous visitors and non-members can never read or write.
--   * All writes go through security definer RPCs; there are no direct
--     INSERT/UPDATE/DELETE grants on any messaging table.
-- ============================================================

-- 1. Tables ----------------------------------------------------

create table if not exists public.couple_messages (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  client_id uuid,
  created_at timestamptz not null default now(),
  constraint couple_messages_client_unique
    unique (couple_id, client_id)
);

-- Metadata for replies, edits, delivery receipts, and deleted parents.
-- reply_to_id becomes null when the original message is deleted; the child
-- carries reply_to_deleted so the UI can show "Original message deleted"
-- without retaining the deleted message's text.
alter table public.couple_messages
  add column if not exists reply_to_id uuid
    references public.couple_messages (id) on delete set null,
  add column if not exists reply_to_deleted boolean not null default false,
  add column if not exists edited_at timestamptz,
  add column if not exists delivered_at timestamptz;

-- A message must contain at least one non-whitespace character (spaces, tabs,
-- newlines, carriage returns, etc. alone are rejected) and stay within 2,000
-- characters after trimming surrounding spaces. Drop and re-add on every run
-- so reruns of this file also refresh the constraint on an existing table.
alter table public.couple_messages
  drop constraint if exists couple_messages_body_format;
alter table public.couple_messages
  add constraint couple_messages_body_format
  check (
    body ~ '[^[:space:]]'
    and char_length(btrim(body)) between 1 and 2000
  );

create index if not exists couple_messages_couple_created_idx
  on public.couple_messages (couple_id, created_at desc, id desc);

create index if not exists couple_messages_reply_to_idx
  on public.couple_messages (reply_to_id);

-- One reaction per (message, member, emoji). Deleting a message cascades
-- its reactions; deleting or clearing history never leaves orphan rows.
create table if not exists public.couple_message_reactions (
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  message_id uuid not null references public.couple_messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  constraint couple_message_reactions_pkey
    primary key (message_id, user_id, emoji),
  constraint couple_message_reactions_emoji_format
    check (
      emoji in ('❤️', '😍', '😂', '🥹', '✨', '💕', '👍', '😘')
    )
);

create index if not exists couple_message_reactions_couple_idx
  on public.couple_message_reactions (couple_id, message_id);

-- One monotonic read cursor per member per couple. Stored as a cursor rather
-- than a flag on every message so reading a long thread is a single upsert.
create table if not exists public.couple_message_reads (
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  last_read_message_id uuid,
  primary key (couple_id, user_id)
);

-- 2. Row Level Security ----------------------------------------

alter table public.couple_messages enable row level security;
alter table public.couple_message_reactions enable row level security;
alter table public.couple_message_reads enable row level security;

-- Supabase grants privileges on public tables to anon/authenticated by
-- default. Lock the tables down and expose reads only; remember Realtime
-- evaluates the SELECT policy below for each subscriber.
revoke all on table public.couple_messages from public, anon, authenticated;
grant select on table public.couple_messages to authenticated;

revoke all on table public.couple_message_reactions from public, anon, authenticated;
grant select on table public.couple_message_reactions to authenticated;

revoke all on table public.couple_message_reads from public, anon, authenticated;
grant select on table public.couple_message_reads to authenticated;

drop policy if exists "Messages are readable by the space members" on public.couple_messages;
create policy "Messages are readable by the space members"
  on public.couple_messages
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

drop policy if exists "Message reactions are readable by the space members" on public.couple_message_reactions;
create policy "Message reactions are readable by the space members"
  on public.couple_message_reactions
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

drop policy if exists "Message read cursors are readable by the space members" on public.couple_message_reads;
create policy "Message read cursors are readable by the space members"
  on public.couple_message_reads
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

-- 3. Internal enricher -----------------------------------------
-- Builds the complete message shape (reply preview, reactions, partner's
-- read cursor) for the RPCs that return a single row. Not executable by the
-- client; only callable from other security definer functions owned by the
-- migration role.

-- Drop first so re-applying this file also works after
-- supabase/photos_pwa_push.sql has extended the returned row with photo fields.
drop function if exists public.m2u_message_enriched(uuid, uuid);

create function public.m2u_message_enriched(
  p_message_id uuid,
  p_viewer_id uuid
)
returns table (
  id uuid,
  couple_id uuid,
  sender_id uuid,
  body text,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reactions jsonb,
  partner_read_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.id,
    m.couple_id,
    m.sender_id,
    m.body,
    m.client_id,
    m.created_at,
    m.edited_at,
    m.delivered_at,
    m.reply_to_id,
    p.sender_id,
    p.body,
    (m.reply_to_deleted or (m.reply_to_id is not null and p.id is null)),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'emoji', r.emoji,
          'count', r.reaction_count,
          'mine', r.mine
        ) order by r.emoji
      )
      from (
        select rr.emoji,
               count(*)::integer as reaction_count,
               bool_or(rr.user_id = p_viewer_id) as mine
        from public.couple_message_reactions rr
        where rr.message_id = m.id
          and rr.couple_id = m.couple_id
        group by rr.emoji
      ) r
    ), '[]'::jsonb),
    (
      select cr.last_read_at
      from public.couple_message_reads cr
      where cr.couple_id = m.couple_id
        and cr.user_id <> p_viewer_id
      limit 1
    )
  from public.couple_messages m
  left join public.couple_messages p
    on p.id = m.reply_to_id
   and p.couple_id = m.couple_id
  where m.id = p_message_id
    and exists (
      select 1
      from public.couple_members cm
      where cm.couple_id = m.couple_id
        and cm.user_id = p_viewer_id
    );
$$;

revoke all on function public.m2u_message_enriched(uuid, uuid)
  from public, anon, authenticated;

-- 4. RPC: read messages (newest first, keyset paginated) --------

drop function if exists public.get_couple_messages(uuid, timestamptz, uuid, integer);

create function public.get_couple_messages(
  p_couple_id uuid,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 30
)
returns table (
  id uuid,
  couple_id uuid,
  sender_id uuid,
  body text,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reactions jsonb,
  partner_read_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
  v_partner_read_at timestamptz;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  if not exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = p_couple_id
      and cm.user_id = v_user
  ) then
    raise exception 'M2U_NOT_A_MEMBER';
  end if;

  select cr.last_read_at
    into v_partner_read_at
    from public.couple_message_reads cr
   where cr.couple_id = p_couple_id
     and cr.user_id <> v_user
   limit 1;

  return query
    select
      m.id,
      m.couple_id,
      m.sender_id,
      m.body,
      m.client_id,
      m.created_at,
      m.edited_at,
      m.delivered_at,
      m.reply_to_id,
      p.sender_id,
      p.body,
      (m.reply_to_deleted or (m.reply_to_id is not null and p.id is null)),
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'emoji', r.emoji,
            'count', r.reaction_count,
            'mine', r.mine
          ) order by r.emoji
        )
        from (
          select rr.emoji,
                 count(*)::integer as reaction_count,
                 bool_or(rr.user_id = v_user) as mine
          from public.couple_message_reactions rr
          where rr.message_id = m.id
            and rr.couple_id = m.couple_id
          group by rr.emoji
        ) r
      ), '[]'::jsonb),
      v_partner_read_at
    from public.couple_messages m
    left join public.couple_messages p
      on p.id = m.reply_to_id
     and p.couple_id = m.couple_id
    where m.couple_id = p_couple_id
      and (
        p_before_created_at is null
        or m.created_at < p_before_created_at
        or (
          m.created_at = p_before_created_at
          and (p_before_id is null or m.id < p_before_id)
        )
      )
    order by m.created_at desc, m.id desc
    limit v_limit;
end;
$$;

revoke all on function public.get_couple_messages(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.get_couple_messages(uuid, timestamptz, uuid, integer)
  to authenticated;

-- 5. RPC: send a message ----------------------------------------
-- The sender is always auth.uid(); membership is re-checked here as well
-- as in RLS. client_id makes retries idempotent. Replies must point at a
-- message inside the same couple.

-- Drop both the legacy 3-arg version and the current 4-arg version so reruns
-- of this file recreate the function cleanly (Postgres cannot change a
-- function's argument list with CREATE OR REPLACE).
drop function if exists public.send_couple_message(uuid, text, uuid);
drop function if exists public.send_couple_message(uuid, text, uuid, uuid);

create function public.send_couple_message(
  p_couple_id uuid,
  p_body text,
  p_client_id uuid default null,
  p_reply_to_id uuid default null
)
returns table (
  id uuid,
  couple_id uuid,
  sender_id uuid,
  body text,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reactions jsonb,
  partner_read_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_member_count integer;
  v_row public.couple_messages%rowtype;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  -- Same per-couple transaction advisory lock used by
  -- accept_couple_invitation() and the couple_members_limit trigger, so a
  -- simultaneous join/invitation cannot interleave with this send.
  perform pg_advisory_xact_lock(hashtextextended(p_couple_id::text, 0));

  -- Hold shared row locks on the current membership rows so a concurrent
  -- membership DELETE (cascade/admin) waits until this send finishes.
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

  -- Both members must already be in the space before anyone can send. The
  -- existing couple_members trigger caps spaces at two, so requiring two
  -- here also rejects any unexpected over-full space.
  select count(*)::integer
    into v_member_count
  from public.couple_members cm
  where cm.couple_id = p_couple_id;

  if v_member_count < 2 then
    raise exception 'M2U_PARTNER_NOT_JOINED';
  end if;

  if v_member_count > 2 then
    raise exception 'M2U_SPACE_MEMBERSHIP_INVALID';
  end if;

  if v_body !~ '[^[:space:]]' then
    raise exception 'M2U_MESSAGE_EMPTY';
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'M2U_MESSAGE_TOO_LONG';
  end if;

  if p_reply_to_id is not null then
    if not exists (
      select 1
      from public.couple_messages parent
      where parent.id = p_reply_to_id
        and parent.couple_id = p_couple_id
    ) then
      raise exception 'M2U_REPLY_INVALID';
    end if;
  end if;

  -- Name the unique constraint instead of listing its columns: unqualified
  -- "couple_id"/"client_id" in ON CONFLICT (...) collide with this function's
  -- OUT columns of the same names.
  insert into public.couple_messages (couple_id, sender_id, body, client_id, reply_to_id)
  values (p_couple_id, v_user, v_body, p_client_id, p_reply_to_id)
  on conflict on constraint couple_messages_client_unique do nothing
  returning * into v_row;

  if not found then
    -- Idempotent retry: return the row this sender already created.
    select *
      into v_row
    from public.couple_messages m
    where m.couple_id = p_couple_id
      and m.client_id = p_client_id
      and m.sender_id = v_user;

    if not found then
      raise exception 'M2U_MESSAGE_CONFLICT';
    end if;
  end if;

  return query
    select e.*
      from public.m2u_message_enriched(v_row.id, v_user) e;
end;
$$;

revoke all on function public.send_couple_message(uuid, text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.send_couple_message(uuid, text, uuid, uuid)
  to authenticated;

-- 6. RPC: edit a sent message ----------------------------------
-- Ownership is derived from the row and checked against auth.uid().
-- created_at is never changed, so ordering and pagination stay stable.

-- Drop first so re-applying this file also works after
-- supabase/photos_pwa_push.sql has extended the returned row with photo fields.
drop function if exists public.edit_couple_message(uuid, text);

create function public.edit_couple_message(
  p_message_id uuid,
  p_body text
)
returns table (
  id uuid,
  couple_id uuid,
  sender_id uuid,
  body text,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reactions jsonb,
  partner_read_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select m.couple_id
    into v_couple_id
    from public.couple_messages m
   where m.id = p_message_id;

  if v_couple_id is null then
    raise exception 'M2U_MESSAGE_NOT_FOUND';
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

  if v_body !~ '[^[:space:]]' then
    raise exception 'M2U_MESSAGE_EMPTY';
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'M2U_MESSAGE_TOO_LONG';
  end if;

  update public.couple_messages m
     set body = v_body,
         edited_at = now()
   where m.id = p_message_id
     and m.couple_id = v_couple_id
     and m.sender_id = v_user;

  if not found then
    raise exception 'M2U_MESSAGE_NOT_FOUND';
  end if;

  return query
    select e.*
      from public.m2u_message_enriched(p_message_id, v_user) e;
end;
$$;

revoke all on function public.edit_couple_message(uuid, text)
  from public, anon, authenticated;
grant execute on function public.edit_couple_message(uuid, text)
  to authenticated;

-- 7. RPC: delete a message for both members --------------------
-- Only the original sender can delete their own message. Replies to it are
-- marked as having a deleted parent before the row disappears.

create or replace function public.delete_couple_message(p_message_id uuid)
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

  select m.couple_id
    into v_couple_id
    from public.couple_messages m
   where m.id = p_message_id;

  if v_couple_id is null then
    raise exception 'M2U_MESSAGE_NOT_FOUND';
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

  update public.couple_messages m
     set reply_to_deleted = true,
         reply_to_id = null
   where m.reply_to_id = p_message_id
     and m.couple_id = v_couple_id;

  delete from public.couple_messages m
   where m.id = p_message_id
     and m.couple_id = v_couple_id
     and m.sender_id = v_user;

  if not found then
    raise exception 'M2U_MESSAGE_NOT_FOUND';
  end if;

  return p_message_id;
end;
$$;

revoke all on function public.delete_couple_message(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_couple_message(uuid)
  to authenticated;

-- 8. RPC: toggle an emoji reaction -----------------------------
-- Returns the full reaction summary for the message so the caller can
-- reconcile its state without a second round trip.

create or replace function public.toggle_couple_reaction(
  p_message_id uuid,
  p_emoji text
)
returns table (
  emoji text,
  reaction_count integer,
  mine boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
  v_emoji text := btrim(coalesce(p_emoji, ''));
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select m.couple_id
    into v_couple_id
    from public.couple_messages m
   where m.id = p_message_id;

  if v_couple_id is null then
    raise exception 'M2U_MESSAGE_NOT_FOUND';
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

  if v_emoji not in ('❤️', '😍', '😂', '🥹', '✨', '💕', '👍', '😘') then
    raise exception 'M2U_REACTION_INVALID';
  end if;

  delete from public.couple_message_reactions r
   where r.message_id = p_message_id
     and r.couple_id = v_couple_id
     and r.user_id = v_user
     and r.emoji = v_emoji;

  if not found then
    -- Target the primary key by constraint name rather than listing its
    -- columns: an unqualified "emoji" in ON CONFLICT (...) is ambiguous with
    -- this function's "emoji" OUT column in PL/pgSQL.
    insert into public.couple_message_reactions (couple_id, message_id, user_id, emoji)
    values (v_couple_id, p_message_id, v_user, v_emoji)
    on conflict on constraint couple_message_reactions_pkey do nothing;
  end if;

  return query
    select r.emoji,
           count(*)::integer as reaction_count,
           bool_or(r.user_id = v_user) as mine
      from public.couple_message_reactions r
     where r.message_id = p_message_id
       and r.couple_id = v_couple_id
     group by r.emoji
     order by r.emoji;
end;
$$;

revoke all on function public.toggle_couple_reaction(uuid, text)
  from public, anon, authenticated;
grant execute on function public.toggle_couple_reaction(uuid, text)
  to authenticated;

-- 9. RPC: clear the entire history for both members ------------

create or replace function public.clear_couple_messages(p_couple_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_deleted integer;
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

  -- Clear self-referencing reply links first so the bulk delete cannot race
  -- with its own ON DELETE SET NULL action; reactions cascade automatically.
  update public.couple_messages m
     set reply_to_id = null
   where m.couple_id = p_couple_id
     and m.reply_to_id is not null;

  delete from public.couple_messages m
   where m.couple_id = p_couple_id;
  get diagnostics v_deleted = row_count;

  return v_deleted;
end;
$$;

revoke all on function public.clear_couple_messages(uuid)
  from public, anon, authenticated;
grant execute on function public.clear_couple_messages(uuid)
  to authenticated;

-- 10. RPC: delivery and read receipts --------------------------
-- Only the partner may acknowledge delivery of a message; senders cannot
-- mark their own messages delivered. Read cursors advance monotonically.

create or replace function public.mark_couple_messages_delivered(
  p_couple_id uuid,
  p_message_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_ids uuid[] := coalesce(p_message_ids, '{}'::uuid[]);
  v_count integer;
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

  if cardinality(v_ids) = 0 then
    return 0;
  end if;

  if cardinality(v_ids) > 100 then
    v_ids := v_ids[1:100];
  end if;

  update public.couple_messages m
     set delivered_at = now()
   where m.couple_id = p_couple_id
     and m.sender_id <> v_user
     and m.delivered_at is null
     and m.id = any(v_ids);
  get diagnostics v_count = row_count;

  return v_count;
end;
$$;

revoke all on function public.mark_couple_messages_delivered(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.mark_couple_messages_delivered(uuid, uuid[])
  to authenticated;

create or replace function public.mark_couple_messages_read(
  p_couple_id uuid,
  p_up_to_message_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_read_at timestamptz;
  v_result timestamptz;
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

  select m.created_at
    into v_read_at
    from public.couple_messages m
   where m.id = p_up_to_message_id
     and m.couple_id = p_couple_id;

  if v_read_at is null then
    raise exception 'M2U_MESSAGE_NOT_FOUND';
  end if;

  insert into public.couple_message_reads (
    couple_id, user_id, last_read_at, last_read_message_id
  )
  values (p_couple_id, v_user, v_read_at, p_up_to_message_id)
  on conflict (couple_id, user_id) do update
    set last_read_at = greatest(
          couple_message_reads.last_read_at,
          excluded.last_read_at
        ),
        last_read_message_id = case
          when excluded.last_read_at > couple_message_reads.last_read_at
            then excluded.last_read_message_id
          else couple_message_reads.last_read_message_id
        end
  returning last_read_at into v_result;

  return v_result;
end;
$$;

revoke all on function public.mark_couple_messages_read(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.mark_couple_messages_read(uuid, uuid)
  to authenticated;

-- 11. Realtime -------------------------------------------------
-- Deliver INSERT/UPDATE/DELETE to subscribed members. REPLICA IDENTITY FULL
-- is required so UPDATE and DELETE events include the old row's couple_id,
-- which RLS needs to filter events per subscriber.

alter table public.couple_messages replica identity full;
alter table public.couple_message_reactions replica identity full;
alter table public.couple_message_reads replica identity full;

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'couple_messages',
      'couple_message_reactions',
      'couple_message_reads'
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
