-- ============================================================
-- Me To U — private photo messages, web push subscriptions, and
-- notification delivery queue.
--
-- Run this AFTER supabase/schema.sql, supabase/onboarding.sql,
-- supabase/messaging.sql, and supabase/gifts_letters.sql in:
-- Supabase Dashboard → SQL Editor → New query
--
-- Safe to run again; it only creates or replaces the objects below.
-- No existing messages, gifts, letters, favourites, or profiles are removed.
--
-- Notes:
--   * If supabase/messaging.sql is re-applied later, run this file again
--     afterwards so photo columns and the updated message RPCs are restored.
--   * The private "message-photos" bucket is created here with Storage RLS.
--   * Push subscriptions and preferences are readable only by their owner;
--     all writes go through security definer RPCs.
--   * Push notifications are queued per recipient and delivered by the
--     push-dispatch Edge Function. VAPID private keys and the service role
--     key never belong in this database or in the browser.
-- ============================================================

do $$
begin
  if to_regclass('public.couple_messages') is null
     or to_regclass('public.couple_message_reactions') is null
     or to_regclass('public.couple_message_reads') is null then
    raise exception
      'Me To U setup: run supabase/messaging.sql before supabase/photos_pwa_push.sql.';
  end if;

  if to_regclass('public.couple_gifts') is null
     or to_regclass('public.couple_letters') is null then
    raise exception
      'Me To U setup: run supabase/gifts_letters.sql before supabase/photos_pwa_push.sql.';
  end if;

  if to_regclass('storage.objects') is null
     or to_regclass('storage.buckets') is null then
    raise exception
      'Me To U setup: Supabase Storage schemas are required for photo sharing.';
  end if;
end
$$;

-- ============================================================
-- 1. Photo message metadata
-- ============================================================
-- Photo bytes live in the private "message-photos" Storage bucket; the
-- message row stores only the object path and validated metadata. A photo
-- message may have an empty caption; a text-only message still needs words.

alter table public.couple_messages
  add column if not exists photo_path text,
  add column if not exists photo_mime text,
  add column if not exists photo_size integer;

alter table public.couple_messages
  drop constraint if exists couple_messages_body_format;

alter table public.couple_messages
  add constraint couple_messages_body_format
  check (
    (
      photo_path is null
      and body ~ '[^[:space:]]'
      and char_length(btrim(body)) between 1 and 2000
    )
    or (
      photo_path is not null
      and char_length(btrim(body)) between 0 and 2000
    )
  );

alter table public.couple_messages
  drop constraint if exists couple_messages_photo_format;

alter table public.couple_messages
  add constraint couple_messages_photo_format
  check (
    (photo_path is null and photo_mime is null and photo_size is null)
    or (
      photo_path is not null
      and photo_mime is not null
      and photo_size is not null
      and photo_mime in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
      and photo_size between 1 and 8388608
      and photo_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$'
      and (
        (photo_mime = 'image/jpeg' and right(photo_path, 4) = '.jpg')
        or (photo_mime = 'image/png' and right(photo_path, 4) = '.png')
        or (photo_mime = 'image/webp' and right(photo_path, 5) = '.webp')
        or (photo_mime = 'image/gif' and right(photo_path, 4) = '.gif')
      )
    )
  );

-- ============================================================
-- 2. Private photo storage bucket and Storage RLS
-- ============================================================
-- Objects are stored as "<couple_id>/<client_id>.<extension>". Every policy
-- re-checks couple membership from the folder UUID, so a member of another
-- space can never read, upload, replace, or delete these photos.

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'message-photos',
  'message-photos',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;



drop policy if exists "Message photos are readable by the space members" on storage.objects;
create policy "Message photos are readable by the space members"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'message-photos'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_couple_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

drop policy if exists "Message photos can be uploaded by their owner" on storage.objects;
create policy "Message photos can be uploaded by their owner"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'message-photos'
    and owner_id::text = auth.uid()::text
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_couple_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

drop policy if exists "Message photos can be replaced by their owner" on storage.objects;
create policy "Message photos can be replaced by their owner"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'message-photos'
    and owner_id::text = auth.uid()::text
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_couple_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  )
  with check (
    bucket_id = 'message-photos'
    and owner_id::text = auth.uid()::text
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_couple_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

-- Either member may delete objects in their own space's folder so clearing
-- the shared chat history also removes the shared photos.
drop policy if exists "Message photos can be deleted by the space members" on storage.objects;
create policy "Message photos can be deleted by the space members"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'message-photos'
    and case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_couple_member(((storage.foldername(name))[1])::uuid)
      else false
    end
  );

-- ============================================================
-- 3. Photo-aware message RPCs
-- ============================================================
-- These replace the messaging.sql versions with the same public RPC names.
-- The 4-argument send call still works because the photo arguments default
-- to null. Photo messages require a real uploaded object owned by the sender
-- at the exact expected path; clients cannot attach another member's object
-- or an arbitrary Storage path.

drop function if exists public.get_couple_messages(uuid, timestamptz, uuid, integer);
drop function if exists public.send_couple_message(uuid, text, uuid, uuid);
drop function if exists public.send_couple_message(uuid, text, uuid, uuid, text, text, integer);
drop function if exists public.edit_couple_message(uuid, text);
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
  photo_path text,
  photo_mime text,
  photo_size integer,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reply_to_has_photo boolean,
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
    m.photo_path,
    m.photo_mime,
    m.photo_size,
    m.client_id,
    m.created_at,
    m.edited_at,
    m.delivered_at,
    m.reply_to_id,
    p.sender_id,
    p.body,
    (m.reply_to_deleted or (m.reply_to_id is not null and p.id is null)),
    case
      when m.reply_to_deleted or m.reply_to_id is null then false
      else p.photo_path is not null
    end,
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
  photo_path text,
  photo_mime text,
  photo_size integer,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reply_to_has_photo boolean,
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
      m.photo_path,
      m.photo_mime,
      m.photo_size,
      m.client_id,
      m.created_at,
      m.edited_at,
      m.delivered_at,
      m.reply_to_id,
      p.sender_id,
      p.body,
      (m.reply_to_deleted or (m.reply_to_id is not null and p.id is null)),
      case
        when m.reply_to_deleted or m.reply_to_id is null then false
        else p.photo_path is not null
      end,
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

create function public.send_couple_message(
  p_couple_id uuid,
  p_body text,
  p_client_id uuid default null,
  p_reply_to_id uuid default null,
  p_photo_path text default null,
  p_photo_mime text default null,
  p_photo_size integer default null
)
returns table (
  id uuid,
  couple_id uuid,
  sender_id uuid,
  body text,
  photo_path text,
  photo_mime text,
  photo_size integer,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reply_to_has_photo boolean,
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
  v_photo_path text;
  v_photo_mime text;
  v_photo_extension text;
  v_expected_path text;
  v_row public.couple_messages%rowtype;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  -- Same per-couple transaction advisory lock used by messaging and gifts so
  -- simultaneous membership changes cannot interleave with this send.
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

  if p_photo_path is not null
     or p_photo_mime is not null
     or p_photo_size is not null then
    if p_client_id is null
       or p_photo_path is null
       or p_photo_mime is null
       or p_photo_size is null then
      raise exception 'M2U_PHOTO_INVALID';
    end if;

    v_photo_path := btrim(p_photo_path);
    v_photo_mime := lower(btrim(p_photo_mime));

    if v_photo_mime not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif') then
      raise exception 'M2U_PHOTO_INVALID';
    end if;

    if p_photo_size < 1 or p_photo_size > 8388608 then
      raise exception 'M2U_PHOTO_INVALID';
    end if;

    v_photo_extension := case v_photo_mime
      when 'image/jpeg' then '.jpg'
      when 'image/png' then '.png'
      when 'image/webp' then '.webp'
      when 'image/gif' then '.gif'
    end;

    v_expected_path := p_couple_id::text || '/' || p_client_id::text || v_photo_extension;

    if v_photo_path <> v_expected_path then
      raise exception 'M2U_PHOTO_INVALID';
    end if;

    if not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'message-photos'
        and o.name = v_photo_path
        and o.owner_id::text = v_user::text
    ) then
      raise exception 'M2U_PHOTO_NOT_UPLOADED';
    end if;
  end if;

  if v_photo_path is null then
    if v_body !~ '[^[:space:]]' then
      raise exception 'M2U_MESSAGE_EMPTY';
    end if;

    if char_length(v_body) > 2000 then
      raise exception 'M2U_MESSAGE_TOO_LONG';
    end if;
  elsif char_length(v_body) > 2000 then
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

  insert into public.couple_messages (
    couple_id, sender_id, body, photo_path, photo_mime, photo_size,
    client_id, reply_to_id
  )
  values (
    p_couple_id, v_user, v_body,
    case when v_photo_path is null then null else v_photo_path end,
    case when v_photo_path is null then null else v_photo_mime end,
    case when v_photo_path is null then null else p_photo_size end,
    p_client_id, p_reply_to_id
  )
  on conflict on constraint couple_messages_client_unique do nothing
  returning * into v_row;

  if not found then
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

revoke all on function public.send_couple_message(uuid, text, uuid, uuid, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.send_couple_message(uuid, text, uuid, uuid, text, text, integer)
  to authenticated;

create function public.edit_couple_message(
  p_message_id uuid,
  p_body text
)
returns table (
  id uuid,
  couple_id uuid,
  sender_id uuid,
  body text,
  photo_path text,
  photo_mime text,
  photo_size integer,
  client_id uuid,
  created_at timestamptz,
  edited_at timestamptz,
  delivered_at timestamptz,
  reply_to_id uuid,
  reply_to_sender_id uuid,
  reply_to_body text,
  reply_to_deleted boolean,
  reply_to_has_photo boolean,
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
  v_sender_id uuid;
  v_photo_path text;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select m.couple_id, m.sender_id, m.photo_path
    into v_couple_id, v_sender_id, v_photo_path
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

  if v_sender_id <> v_user then
    raise exception 'M2U_MESSAGE_NOT_FOUND';
  end if;

  if v_photo_path is null and v_body !~ '[^[:space:]]' then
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

  return query
    select e.*
      from public.m2u_message_enriched(p_message_id, v_user) e;
end;
$$;

revoke all on function public.edit_couple_message(uuid, text)
  from public, anon, authenticated;
grant execute on function public.edit_couple_message(uuid, text)
  to authenticated;

-- ============================================================
-- 4. Push subscriptions, preferences, and notification queue
-- ============================================================

-- One row per browser push endpoint. A browser endpoint belongs to whichever
-- authenticated account last enabled it, so signing into another account on a
-- shared device cannot deliver the previous account's notifications there.
create table if not exists public.couple_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  failure_count integer not null default 0,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint couple_push_subscriptions_endpoint_unique unique (endpoint),
  constraint couple_push_subscriptions_endpoint_format
    check (
      endpoint ~ '^https://[^[:space:]]+$'
      and char_length(endpoint) between 20 and 2048
    ),
  constraint couple_push_subscriptions_p256dh_format
    check (
      p256dh ~ '^[A-Za-z0-9_+/=-]+$'
      and char_length(p256dh) between 16 and 255
    ),
  constraint couple_push_subscriptions_auth_format
    check (
      auth ~ '^[A-Za-z0-9_+/=-]+$'
      and char_length(auth) between 8 and 255
    ),
  constraint couple_push_subscriptions_user_agent_length
    check (user_agent is null or char_length(user_agent) <= 512),
  constraint couple_push_subscriptions_failure_count_check
    check (failure_count >= 0)
);

create index if not exists couple_push_subscriptions_user_active_idx
  on public.couple_push_subscriptions (user_id)
  where disabled_at is null;

create index if not exists couple_push_subscriptions_couple_idx
  on public.couple_push_subscriptions (couple_id, user_id);

create table if not exists public.couple_push_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default true,
  messages boolean not null default true,
  photos boolean not null default true,
  gifts boolean not null default true,
  letters boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Server-only outbox. Triggers queue one row per recipient and event; the
-- unique dedupe_key makes repeated trigger execution harmless. Rows are
-- claimed and processed by the push-dispatch Edge Function using the service
-- role, so clients have no privileges or RLS policies on this table.
create table if not exists public.couple_push_notifications (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null,
  target_id uuid not null,
  dedupe_key text not null unique,
  attempts integer not null default 0,
  claimed_at timestamptz,
  processed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  constraint couple_push_notifications_kind_check
    check (kind in ('message', 'photo', 'gift', 'letter')),
  constraint couple_push_notifications_attempts_check
    check (attempts >= 0)
);

create index if not exists couple_push_notifications_pending_idx
  on public.couple_push_notifications (processed_at, created_at)
  where processed_at is null;

create index if not exists couple_push_notifications_recipient_idx
  on public.couple_push_notifications (recipient_id, created_at desc);

-- ============================================================
-- 5. RLS and privileges for push tables
-- ============================================================

alter table public.couple_push_subscriptions enable row level security;
alter table public.couple_push_preferences enable row level security;
alter table public.couple_push_notifications enable row level security;

revoke all on table public.couple_push_subscriptions from public, anon, authenticated;
revoke all on table public.couple_push_preferences from public, anon, authenticated;
revoke all on table public.couple_push_notifications from public, anon, authenticated;

grant select on table public.couple_push_subscriptions to authenticated;
grant select on table public.couple_push_preferences to authenticated;

drop policy if exists "Push subscriptions are readable by their owner" on public.couple_push_subscriptions;
create policy "Push subscriptions are readable by their owner"
  on public.couple_push_subscriptions
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Push preferences are readable by their owner" on public.couple_push_preferences;
create policy "Push preferences are readable by their owner"
  on public.couple_push_preferences
  for select
  to authenticated
  using (user_id = auth.uid());

-- ============================================================
-- 6. Push RPCs (all identity derived from auth.uid())
-- ============================================================

create or replace function public.save_couple_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_couple_id uuid;
  v_endpoint text := btrim(coalesce(p_endpoint, ''));
  v_p256dh text := btrim(coalesce(p_p256dh, ''));
  v_auth text := btrim(coalesce(p_auth, ''));
  v_agent_raw text := btrim(coalesce(p_user_agent, ''));
  v_user_agent text := nullif(v_agent_raw, '');
  v_id uuid;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  select cm.couple_id
    into v_couple_id
    from public.couple_members cm
   where cm.user_id = v_user
   order by cm.couple_id
   limit 1;

  if v_couple_id is null then
    raise exception 'M2U_PUSH_NO_SPACE';
  end if;

  if v_endpoint !~ '^https://[^[:space:]]+$'
     or char_length(v_endpoint) not between 20 and 2048
     or v_p256dh !~ '^[A-Za-z0-9_+/=-]+$'
     or char_length(v_p256dh) not between 16 and 255
     or v_auth !~ '^[A-Za-z0-9_+/=-]+$'
     or char_length(v_auth) not between 8 and 255
     or char_length(v_agent_raw) > 512 then
    raise exception 'M2U_PUSH_SUBSCRIPTION_INVALID';
  end if;

  insert into public.couple_push_subscriptions (
    user_id, couple_id, endpoint, p256dh, auth, user_agent
  )
  values (v_user, v_couple_id, v_endpoint, v_p256dh, v_auth, v_user_agent)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        couple_id = excluded.couple_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        failure_count = 0,
        last_failure_at = null,
        disabled_at = null,
        updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.save_couple_push_subscription(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.save_couple_push_subscription(text, text, text, text)
  to authenticated;

create or replace function public.remove_couple_push_subscription(p_endpoint text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_endpoint text := btrim(coalesce(p_endpoint, ''));
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  if v_endpoint = '' then
    return false;
  end if;

  delete from public.couple_push_subscriptions s
   where s.endpoint = v_endpoint
     and s.user_id = v_user;

  return found;
end;
$$;

revoke all on function public.remove_couple_push_subscription(text)
  from public, anon, authenticated;
grant execute on function public.remove_couple_push_subscription(text)
  to authenticated;

create or replace function public.set_couple_push_preferences(
  p_enabled boolean,
  p_messages boolean default true,
  p_photos boolean default true,
  p_gifts boolean default true,
  p_letters boolean default true
)
returns public.couple_push_preferences
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_row public.couple_push_preferences%rowtype;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  if p_enabled is null then
    raise exception 'M2U_PUSH_PREFERENCES_INVALID';
  end if;

  insert into public.couple_push_preferences (
    user_id, enabled, messages, photos, gifts, letters, updated_at
  )
  values (
    v_user,
    p_enabled,
    coalesce(p_messages, true),
    coalesce(p_photos, true),
    coalesce(p_gifts, true),
    coalesce(p_letters, true),
    now()
  )
  on conflict (user_id) do update
    set enabled = excluded.enabled,
        messages = excluded.messages,
        photos = excluded.photos,
        gifts = excluded.gifts,
        letters = excluded.letters,
        updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.set_couple_push_preferences(boolean, boolean, boolean, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.set_couple_push_preferences(boolean, boolean, boolean, boolean, boolean)
  to authenticated;

-- ============================================================
-- 7. Queue notifications for incoming messages, photos, gifts, letters
-- ============================================================
-- Recipient and actor come from the stored row (never from client input).
-- Own actions are skipped, and the dedupe key makes each target notify a
-- given recipient at most once. A queue failure is logged as a warning but
-- never blocks sending the message, gift, or letter.

create or replace function public.m2u_queue_push_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient uuid;
  v_actor uuid;
  v_kind text;
  v_target uuid;
  v_dedupe text;
begin
  if TG_TABLE_NAME = 'couple_messages' then
    if TG_OP <> 'INSERT' then
      return NEW;
    end if;

    v_actor := NEW.sender_id;
    v_target := NEW.id;
    v_kind := case when NEW.photo_path is not null then 'photo' else 'message' end;

    select cm.user_id
      into v_recipient
      from public.couple_members cm
     where cm.couple_id = NEW.couple_id
       and cm.user_id <> NEW.sender_id
     order by cm.user_id
     limit 1;

  elsif TG_TABLE_NAME = 'couple_gifts' then
    if TG_OP <> 'INSERT' then
      return NEW;
    end if;

    v_actor := NEW.sender_id;
    v_recipient := NEW.recipient_id;
    v_kind := 'gift';
    v_target := NEW.id;

  elsif TG_TABLE_NAME = 'couple_letters' then
    if TG_OP = 'INSERT' then
      if NEW.status <> 'sent' then
        return NEW;
      end if;
    elsif TG_OP = 'UPDATE' then
      if NEW.status <> 'sent' or OLD.status = 'sent' then
        return NEW;
      end if;
    else
      return NEW;
    end if;

    v_actor := NEW.sender_id;
    v_recipient := NEW.recipient_id;
    v_kind := 'letter';
    v_target := NEW.id;

  else
    return NEW;
  end if;

  if v_recipient is null or v_actor is null or v_recipient = v_actor then
    return NEW;
  end if;

  v_dedupe := v_kind || ':' || v_target::text || ':' || v_recipient::text;

  begin
    insert into public.couple_push_notifications (
      couple_id, recipient_id, actor_id, kind, target_id, dedupe_key
    )
    values (
      NEW.couple_id, v_recipient, v_actor, v_kind, v_target, v_dedupe
    )
    on conflict (dedupe_key) do nothing;
  exception when others then
    raise warning 'Me To U push queue skipped: %', sqlerrm;
  end;

  return NEW;
end;
$$;

revoke all on function public.m2u_queue_push_notification()
  from public, anon, authenticated;

drop trigger if exists m2u_push_on_message on public.couple_messages;
create trigger m2u_push_on_message
  after insert on public.couple_messages
  for each row
  execute function public.m2u_queue_push_notification();

drop trigger if exists m2u_push_on_gift on public.couple_gifts;
create trigger m2u_push_on_gift
  after insert on public.couple_gifts
  for each row
  execute function public.m2u_queue_push_notification();

drop trigger if exists m2u_push_on_letter on public.couple_letters;
create trigger m2u_push_on_letter
  after insert or update of status on public.couple_letters
  for each row
  execute function public.m2u_queue_push_notification();

-- Realtime for photo message INSERT/UPDATE/DELETE is already enabled by
-- supabase/messaging.sql: couple_messages keeps REPLICA IDENTITY FULL and is
-- a member of the supabase_realtime publication. No private content is put in
-- the publication beyond what messaging.sql already exposes to members.

-- ============================================================
-- 8. Service-only push dispatch helpers
-- ============================================================
-- The Edge Function authenticates with the service role key (which bypasses
-- RLS) and calls this RPC to atomically lease a batch of pending queue rows.
-- A row that is mid-delivery is invisible to other workers for five minutes;
-- after five failed attempts it is left for manual inspection instead of
-- being retried forever. Clients can never execute this function.

create or replace function public.m2u_claim_push_notifications(
  p_limit integer default 50
)
returns setof public.couple_push_notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  return query
  with candidates as (
    select n.id
    from public.couple_push_notifications n
    where n.processed_at is null
      and n.attempts < 5
      and (
        n.claimed_at is null
        or n.claimed_at < now() - interval '5 minutes'
      )
    order by n.created_at asc, n.id asc
    limit v_limit
    for update skip locked
  )
  update public.couple_push_notifications n
     set claimed_at = now(),
         attempts = n.attempts + 1
    from candidates c
   where n.id = c.id
  returning n.*;
end;
$$;

revoke all on function public.m2u_claim_push_notifications(integer)
  from public, anon, authenticated;
grant execute on function public.m2u_claim_push_notifications(integer)
  to service_role;

-- Explicit service-role privileges for the dispatcher's REST lookups and
-- status updates. service_role still bypasses RLS as usual; no browser role
-- gains any new access here.
grant select on table public.couple_push_preferences to service_role;
grant select, update on table public.couple_push_subscriptions to service_role;
grant select, update on table public.couple_push_notifications to service_role;
