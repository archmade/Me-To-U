-- ============================================================
-- Me To U — couples, invitations, avatars, and onboarding
-- Run after supabase/schema.sql, once, in:
-- Supabase Dashboard → SQL Editor → New query
--
-- Safe to run again. It only creates or replaces the objects below.
-- ============================================================

-- Fail with a clear message instead of a cascade of "relation does not exist"
-- errors if this file is run before the core schema.
do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception
      'Me To U setup: run supabase/schema.sql before supabase/onboarding.sql.';
  end if;
end
$$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Supabase normally installs pgcrypto in the `extensions` schema. Move it if
-- this project has it elsewhere, because the invitation functions below use
-- extensions.gen_random_bytes() and extensions.digest(). Safe to re-run.
do $$
begin
  if exists (
    select 1
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pgcrypto'
      and n.nspname <> 'extensions'
  ) then
    alter extension pgcrypto set schema extensions;
  end if;
end
$$;

-- 1. Profile fields used by onboarding --------------------------

alter table public.profiles
  add column if not exists display_name text;

alter table public.profiles
  add column if not exists avatar_url text;

-- Normalize values that would otherwise make the constraints below fail on a
-- database that already has profile rows. This does not remove accounts.
update public.profiles
set display_name = null
where display_name is not null
  and char_length(btrim(display_name)) = 0;

update public.profiles
set display_name = left(btrim(display_name), 40)
where display_name is not null
  and char_length(btrim(display_name)) > 40;

update public.profiles
set avatar_url = null
where avatar_url is not null
  and char_length(avatar_url) > 500;

alter table public.profiles
  drop constraint if exists profiles_display_name_format;

alter table public.profiles
  add constraint profiles_display_name_format
  check (
    display_name is null
    or char_length(btrim(display_name)) between 1 and 40
  );

alter table public.profiles
  drop constraint if exists profiles_avatar_url_format;

alter table public.profiles
  add constraint profiles_avatar_url_format
  check (avatar_url is null or char_length(avatar_url) <= 500);

-- A member may only point their avatar at their own storage folder.
drop policy if exists "Profiles can be updated by their owner" on public.profiles;
create policy "Profiles can be updated by their owner"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and (
      avatar_url is null
      or split_part(avatar_url, '/', 1) = id::text
    )
  );

-- 2. Couple spaces and members ----------------------------------

create table if not exists public.couple_spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Our little world',
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint couple_spaces_name_format
    check (char_length(btrim(name)) between 1 and 60)
);

-- One space per user, at most two members per space.
create table if not exists public.couple_members (
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'partner',
  joined_at timestamptz not null default now(),
  constraint couple_members_role
    check (role in ('owner', 'partner')),
  primary key (user_id)
);

create index if not exists couple_members_couple_id_idx
  on public.couple_members (couple_id);

-- Serialize membership inserts per couple and stop a third member.
create or replace function public.enforce_couple_member_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  member_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.couple_id::text, 0));

  select count(*)::integer
    into member_count
  from public.couple_members
  where couple_id = new.couple_id;

  if member_count >= 2 then
    raise exception 'M2U_SPACE_FULL';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_couple_member_limit() from public;

drop trigger if exists couple_members_limit on public.couple_members;
create trigger couple_members_limit
  before insert on public.couple_members
  for each row
  execute function public.enforce_couple_member_limit();

-- Membership helpers are security definer to keep RLS policies simple
-- and to avoid recursive checks on couple_members itself.
create or replace function public.is_couple_member(
  p_couple_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couple_members
    where couple_id = p_couple_id
      and user_id = p_user_id
  );
$$;

revoke all on function public.is_couple_member(uuid, uuid) from public;
grant execute on function public.is_couple_member(uuid, uuid) to authenticated;

create or replace function public.is_couple_mate(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couple_members me
    join public.couple_members them on them.couple_id = me.couple_id
    where me.user_id = auth.uid()
      and them.user_id = p_user_id
  );
$$;

revoke all on function public.is_couple_mate(uuid) from public;
grant execute on function public.is_couple_mate(uuid) to authenticated;

-- Partners inside the same couple may read each other's public profile.
drop policy if exists "Profiles are readable by their partner" on public.profiles;
create policy "Profiles are readable by their partner"
  on public.profiles
  for select
  to authenticated
  using (public.is_couple_mate(id));

-- 3. Invitations ------------------------------------------------
-- Only a SHA-256 hash of the random 256-bit token is stored. The raw
-- token is returned once by create_couple_invitation and lives only in
-- the inviter's browser until the link is used or expires.

create table if not exists public.couple_invitations (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couple_spaces (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint couple_invitations_expiry
    check (expires_at > created_at)
);

create index if not exists couple_invitations_couple_id_idx
  on public.couple_invitations (couple_id);

-- 4. RLS --------------------------------------------------------

alter table public.couple_spaces enable row level security;
alter table public.couple_members enable row level security;
alter table public.couple_invitations enable row level security;

drop policy if exists "Couple spaces are readable by their members" on public.couple_spaces;
create policy "Couple spaces are readable by their members"
  on public.couple_spaces
  for select
  to authenticated
  using (public.is_couple_member(id));

drop policy if exists "Couple spaces can be renamed by their members" on public.couple_spaces;
create policy "Couple spaces can be renamed by their members"
  on public.couple_spaces
  for update
  to authenticated
  using (public.is_couple_member(id))
  with check (public.is_couple_member(id));

drop policy if exists "Couple membership is readable by its members" on public.couple_members;
create policy "Couple membership is readable by its members"
  on public.couple_members
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

drop policy if exists "Invitations are readable by the space members" on public.couple_invitations;
create policy "Invitations are readable by the space members"
  on public.couple_invitations
  for select
  to authenticated
  using (public.is_couple_member(couple_id));

-- Writes to spaces, members, and invitations go through the RPCs below.
grant select on public.couple_spaces to authenticated;
grant update (name) on public.couple_spaces to authenticated;
grant select on public.couple_members to authenticated;
grant select on public.couple_invitations to authenticated;

-- 5. RPC: create the couple space -------------------------------

create or replace function public.create_couple_space(p_name text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_existing uuid;
  v_space uuid;
  v_name text;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select couple_id
    into v_existing
  from public.couple_members
  where user_id = v_user
  limit 1;

  if v_existing is not null then
    return v_existing;
  end if;

  v_name := coalesce(nullif(btrim(p_name), ''), 'Our little world');
  if char_length(v_name) > 60 then
    v_name := left(v_name, 60);
  end if;

  insert into public.couple_spaces (name, created_by)
  values (v_name, v_user)
  returning id into v_space;

  insert into public.couple_members (couple_id, user_id, role)
  values (v_space, v_user, 'owner');

  return v_space;
end;
$$;

revoke all on function public.create_couple_space(text) from public;
grant execute on function public.create_couple_space(text) to authenticated;

-- 6. RPC: create a single-use invitation ------------------------

create or replace function public.create_couple_invitation(
  p_couple_id uuid,
  p_expires_in_hours integer default 24
)
returns table (
  invitation_id uuid,
  token text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_hours integer;
  v_token text;
  v_expires timestamptz;
  v_id uuid;
  v_member_count integer;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  if not public.is_couple_member(p_couple_id, v_user) then
    raise exception 'M2U_NOT_MEMBER';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_couple_id::text, 0));

  select count(*)::integer
    into v_member_count
  from public.couple_members
  where couple_id = p_couple_id;

  if v_member_count >= 2 then
    raise exception 'M2U_SPACE_FULL';
  end if;

  v_hours := greatest(1, least(coalesce(p_expires_in_hours, 24), 168));

  -- Only one live invitation at a time per space. Making a new one
  -- retires the old QR/link.
  update public.couple_invitations
  set revoked_at = now()
  where couple_id = p_couple_id
    and used_at is null
    and revoked_at is null;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires := now() + make_interval(hours => v_hours);

  insert into public.couple_invitations (
    couple_id,
    created_by,
    token_hash,
    expires_at
  )
  values (
    p_couple_id,
    v_user,
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    v_expires
  )
  returning id into v_id;

  return query select v_id, v_token, v_expires;
end;
$$;

revoke all on function public.create_couple_invitation(uuid, integer) from public;
grant execute on function public.create_couple_invitation(uuid, integer) to authenticated;

-- 7. RPC: safe public preview of an invitation ------------------
-- Anyone holding the high-entropy token may see the space name and
-- inviter's display name. No email addresses or member lists leak.

drop function if exists public.get_invitation_preview(text);

create function public.get_invitation_preview(p_token text)
returns table (
  status text,
  space_name text,
  inviter_name text,
  expires_at timestamptz,
  couple_id uuid
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hash text;
begin
  if p_token is null or char_length(btrim(p_token)) < 32 then
    return query
      select 'invalid'::text, null::text, null::text, null::timestamptz, null::uuid;
    return;
  end if;

  v_hash := encode(extensions.digest(btrim(p_token), 'sha256'), 'hex');

  return query
    select
      case
        when i.revoked_at is not null then 'revoked'
        when i.used_at is not null then 'used'
        when i.expires_at <= now() then 'expired'
        else 'valid'
      end,
      s.name,
      coalesce(
        nullif(btrim(p.display_name), ''),
        p.username,
        'Someone who loves you'
      ),
      i.expires_at,
      i.couple_id
    from public.couple_invitations i
    join public.couple_spaces s on s.id = i.couple_id
    left join public.profiles p on p.id = i.created_by
    where i.token_hash = v_hash
    limit 1;

  if not found then
    return query
      select 'invalid'::text, null::text, null::text, null::timestamptz, null::uuid;
  end if;
end;
$$;

revoke all on function public.get_invitation_preview(text) from public;
grant execute on function public.get_invitation_preview(text) to anon, authenticated;

-- 8. RPC: accept an invitation ----------------------------------
-- Single-use, expiry checked, two-member limit checked, and serialized
-- with the membership trigger.

create or replace function public.accept_couple_invitation(p_token text)
returns table (
  couple_id uuid,
  status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_hash text;
  v_invitation public.couple_invitations%rowtype;
  v_member_count integer;
begin
  if v_user is null then
    raise exception 'M2U_NOT_AUTHENTICATED';
  end if;

  if p_token is null or char_length(btrim(p_token)) < 32 then
    raise exception 'M2U_INVITE_INVALID';
  end if;

  v_hash := encode(extensions.digest(btrim(p_token), 'sha256'), 'hex');

  select *
    into v_invitation
  from public.couple_invitations
  where token_hash = v_hash
  for update;

  if not found then
    raise exception 'M2U_INVITE_INVALID';
  end if;

  -- Accepting twice is harmless and keeps refreshes idempotent.
  if v_invitation.used_by = v_user then
    return query select v_invitation.couple_id, 'joined'::text;
    return;
  end if;

  if v_invitation.used_at is not null then
    raise exception 'M2U_INVITE_USED';
  end if;

  if v_invitation.revoked_at is not null then
    raise exception 'M2U_INVITE_REVOKED';
  end if;

  if v_invitation.expires_at <= now() then
    raise exception 'M2U_INVITE_EXPIRED';
  end if;

  if exists (
    select 1
    from public.couple_members cm
    where cm.couple_id = v_invitation.couple_id
      and cm.user_id = v_user
  ) then
    update public.couple_invitations
    set used_at = coalesce(used_at, now()),
        used_by = coalesce(used_by, v_user)
    where id = v_invitation.id;

    return query select v_invitation.couple_id, 'joined'::text;
    return;
  end if;

  if exists (
    select 1
    from public.couple_members cm
    where cm.user_id = v_user
  ) then
    raise exception 'M2U_ALREADY_IN_COUPLE';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_invitation.couple_id::text, 0));

  select count(*)::integer
    into v_member_count
  from public.couple_members cm
  where cm.couple_id = v_invitation.couple_id;

  if v_member_count >= 2 then
    raise exception 'M2U_SPACE_FULL';
  end if;

  insert into public.couple_members (couple_id, user_id, role)
  values (v_invitation.couple_id, v_user, 'partner');

  update public.couple_invitations
  set used_at = now(),
      used_by = v_user
  where id = v_invitation.id;

  -- No second invitation remains usable after the space is complete.
  update public.couple_invitations ci
  set revoked_at = now()
  where ci.couple_id = v_invitation.couple_id
    and ci.id <> v_invitation.id
    and ci.used_at is null
    and ci.revoked_at is null;

  return query select v_invitation.couple_id, 'joined'::text;
end;
$$;

revoke all on function public.accept_couple_invitation(text) from public;
grant execute on function public.accept_couple_invitation(text) to authenticated;

-- 9. RPC: read the current user's couple state ------------------
-- Returns the space, the caller's role, and both member profiles in
-- one round trip. RLS still protects the underlying tables directly.

create or replace function public.get_my_couple()
returns table (
  couple_id uuid,
  space_name text,
  my_role text,
  member_count integer,
  members jsonb,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return;
  end if;

  return query
    select
      s.id,
      s.name,
      me.role,
      (
        select count(*)::integer
        from public.couple_members cm
        where cm.couple_id = s.id
      ),
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'user_id', m.user_id,
              'username', p.username,
              'display_name', p.display_name,
              'avatar_url', p.avatar_url,
              'role', m.role,
              'joined_at', m.joined_at
            )
            order by m.joined_at
          )
          from public.couple_members m
          left join public.profiles p on p.id = m.user_id
          where m.couple_id = s.id
        ),
        '[]'::jsonb
      ),
      s.created_at
    from public.couple_members me
    join public.couple_spaces s on s.id = me.couple_id
    where me.user_id = v_user
    limit 1;
end;
$$;

revoke all on function public.get_my_couple() from public;
grant execute on function public.get_my_couple() to authenticated;

-- 10. Private avatar storage ------------------------------------

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'avatars',
  'avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Avatars are readable by owner and partner" on storage.objects;
create policy "Avatars are readable by owner and partner"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or owner_id::text = auth.uid()::text
      or (
        owner_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and public.is_couple_mate(owner_id::text::uuid)
      )
    )
  );

drop policy if exists "Avatars can be uploaded by their owner" on storage.objects;
create policy "Avatars can be uploaded by their owner"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Avatars can be replaced by their owner" on storage.objects;
create policy "Avatars can be replaced by their owner"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and owner_id::text = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Avatars can be deleted by their owner" on storage.objects;
create policy "Avatars can be deleted by their owner"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and owner_id::text = auth.uid()::text
  );
