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
    ('couple_invitations'),
    ('couple_messages')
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
    ('is_couple_mate(uuid)'),
    ('get_couple_messages(uuid,timestamp with time zone,uuid,integer)'),
    ('send_couple_message(uuid,text,uuid)')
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
    'profiles', 'couple_spaces', 'couple_members', 'couple_invitations',
    'couple_messages'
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
    'profiles', 'couple_spaces', 'couple_members', 'couple_invitations',
    'couple_messages'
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

-- 8. Private messaging -----------------------------------------
-- anon_can_select and authenticated_can_insert should be false; only
-- authenticated members may read (through RLS) and send (through the RPC).
select
  to_regclass('public.couple_messages') is not null as messages_table,
  to_regprocedure('public.get_couple_messages(uuid,timestamp with time zone,uuid,integer)') is not null as get_couple_messages,
  to_regprocedure('public.send_couple_message(uuid,text,uuid)') is not null as send_couple_message,
  exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'couple_messages'
  ) as realtime_enabled,
  case when to_regclass('public.couple_messages') is null then null
    else has_table_privilege('anon', 'public.couple_messages', 'select') end as anon_can_select,
  case when to_regclass('public.couple_messages') is null then null
    else has_table_privilege('authenticated', 'public.couple_messages', 'select') end as authenticated_can_select,
  case when to_regclass('public.couple_messages') is null then null
    else has_table_privilege('anon', 'public.couple_messages', 'insert') end as anon_can_insert,
  case when to_regclass('public.couple_messages') is null then null
    else has_table_privilege('authenticated', 'public.couple_messages', 'insert') end as authenticated_can_insert;

