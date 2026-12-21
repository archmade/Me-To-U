-- ============================================================
-- Me To U — private messages between the two members of a space
-- Run this AFTER supabase/schema.sql and supabase/onboarding.sql.
-- Safe to run again; it only creates or replaces objects below.
--
-- Access rules:
--   * Only signed-in members of a couple space can read its messages.
--   * Members can only send as themselves.
--   * Anonymous visitors and non-members can never read or write.
--   * Writes go through send_couple_message(); there are no direct
--     INSERT/UPDATE/DELETE grants on the table.
-- ============================================================

-- 1. Table ------------------------------------------------------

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

-- 2. Row Level Security -----------------------------------------

alter table public.couple_messages enable row level security;

-- Supabase grants privileges on public tables to anon/authenticated by
-- default. Lock the table down and expose reads only; remember Realtime
-- evaluates the SELECT policy below for each subscriber.
revoke all on table public.couple_messages from public, anon, authenticated;
grant select on table public.couple_messages to authenticated;

drop policy if exists "Messages are readable by the space members" on public.couple_messages;
create policy "Messages are readable by the space members"
  on public.couple_messages
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

-- 3. RPC: read messages (newest first, keyset paginated) --------

create or replace function public.get_couple_messages(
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
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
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

  return query
    select m.id, m.couple_id, m.sender_id, m.body, m.client_id, m.created_at
    from public.couple_messages m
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

revoke all on function public.get_couple_messages(uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function public.get_couple_messages(uuid, timestamptz, uuid, integer) to authenticated;

-- 4. RPC: send a message ----------------------------------------
-- The sender is always auth.uid(); membership is re-checked here as well
-- as in RLS. client_id makes retries idempotent.

create or replace function public.send_couple_message(
  p_couple_id uuid,
  p_body text,
  p_client_id uuid default null
)
returns table (
  id uuid,
  couple_id uuid,
  sender_id uuid,
  body text,
  client_id uuid,
  created_at timestamptz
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

  insert into public.couple_messages (couple_id, sender_id, body, client_id)
  values (p_couple_id, v_user, v_body, p_client_id)
  on conflict (couple_id, client_id) do nothing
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
    select v_row.id, v_row.couple_id, v_row.sender_id,
           v_row.body, v_row.client_id, v_row.created_at;
end;
$$;

revoke all on function public.send_couple_message(uuid, text, uuid) from public, anon;
grant execute on function public.send_couple_message(uuid, text, uuid) to authenticated;

-- 5. Realtime ---------------------------------------------------
-- Deliver new rows to subscribed members. Row Level Security still
-- filters every event per subscriber, so other spaces never receive them.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'couple_messages'
     )
  then
    alter publication supabase_realtime add table public.couple_messages;
  end if;
end;
$$;
