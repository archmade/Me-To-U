-- ============================================================
-- Me To U — read-only setup check
-- Run in: Supabase Dashboard → SQL Editor → New query
-- This file changes nothing. Every row should say present = true.
-- ============================================================

-- 1. Tables ---------------------------------------------------
select
  expected.table_name,
  to_regclass('public.' || expected.table_name) is not null as present
from (
  values
    ('profiles'),
    ('couple_spaces'),
    ('couple_members'),
    ('couple_invitations')
) as expected(table_name)
order by expected.table_name;

-- 2. Functions the app calls ----------------------------------
select
  expected.signature,
  to_regprocedure('public.' || expected.signature) is not null as present
from (
  values
    ('is_username_available(text,uuid)'),
    ('create_couple_space(text)'),
    ('create_couple_invitation(uuid,integer)'),
    ('get_invitation_preview(text)'),
    ('accept_couple_invitation(text)'),
    ('get_my_couple()'),
    ('is_couple_member(uuid,uuid)'),
    ('is_couple_mate(uuid)')
) as expected(signature)
order by expected.signature;

-- 3. Sign-up trigger on auth.users ----------------------------
select
  tgname as trigger_name,
  tgenabled as enabled
from pg_trigger
where tgrelid = 'auth.users'::regclass
  and tgname = 'on_auth_user_created';

-- 4. Row Level Security ---------------------------------------
select
  relname as table_name,
  relrowsecurity as rls_enabled
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in (
    'profiles', 'couple_spaces', 'couple_members', 'couple_invitations'
  )
order by relname;

-- 5. Policies -------------------------------------------------
select
  tablename,
  policyname,
  cmd,
  roles
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles', 'couple_spaces', 'couple_members', 'couple_invitations'
  )
order by tablename, policyname;

-- 6. Private avatar bucket and its policies -------------------
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'avatars';

select policyname, cmd, roles
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and policyname like 'Avatars%'
order by policyname;

-- 7. Account/profile counts (run after the tables exist) ------
select
  (select count(*) from auth.users) as auth_users,
  (select count(*) from public.profiles) as profiles,
  (
    select count(*)
    from auth.users u
    left join public.profiles p on p.id = u.id
    where p.id is null
  ) as users_without_profiles;
