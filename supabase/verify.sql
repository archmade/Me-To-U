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
    ('couple_messages'),
    ('couple_message_reactions'),
    ('couple_message_reads'),
    ('couple_gift_favorites'),
    ('couple_gifts'),
    ('couple_letters'),
    ('couple_letter_favorites'),
    ('couple_push_subscriptions'),
    ('couple_push_preferences'),
    ('couple_push_notifications')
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
    ('m2u_message_enriched(uuid,uuid)'),
    ('get_couple_messages(uuid,timestamp with time zone,uuid,integer)'),
    ('send_couple_message(uuid,text,uuid,uuid,text,text,integer)'),
    ('edit_couple_message(uuid,text)'),
    ('delete_couple_message(uuid)'),
    ('toggle_couple_reaction(uuid,text)'),
    ('clear_couple_messages(uuid)'),
    ('mark_couple_messages_delivered(uuid,uuid[])'),
    ('mark_couple_messages_read(uuid,uuid)'),
    ('m2u_other_member(uuid,uuid)'),
    ('send_couple_gift(uuid,text,text)'),
    ('mark_couple_gift_seen(uuid)'),
    ('create_couple_letter_draft(uuid,text,text)'),
    ('update_couple_letter_draft(uuid,text,text)'),
    ('delete_couple_letter_draft(uuid)'),
    ('send_couple_letter(uuid)'),
    ('toggle_couple_letter_favorite(uuid)'),
    ('toggle_couple_gift_favorite(uuid)'),
    ('save_couple_push_subscription(text,text,text,text)'),
    ('remove_couple_push_subscription(text)'),
    ('set_couple_push_preferences(boolean,boolean,boolean,boolean,boolean)'),
    ('m2u_claim_push_notifications(integer)')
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
    'couple_messages', 'couple_message_reactions', 'couple_message_reads',
    'couple_gift_favorites', 'couple_gifts', 'couple_letters',
    'couple_letter_favorites', 'couple_push_subscriptions',
    'couple_push_preferences', 'couple_push_notifications'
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
    'couple_messages', 'couple_message_reactions', 'couple_message_reads',
    'couple_gift_favorites', 'couple_gifts', 'couple_letters',
    'couple_letter_favorites', 'couple_push_subscriptions',
    'couple_push_preferences', 'couple_push_notifications'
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
-- anon_can_* should be false; authenticated_can_select should be true
-- (filtered by RLS); authenticated_can_insert/update/delete should be false
-- for all three tables (writes go through the security definer RPCs).
select
  c.relname as table_name,
  relreplident = 'f' as replica_identity_full,
  exists (
    select 1
    from pg_publication_tables pt
    where pt.pubname = 'supabase_realtime'
      and pt.schemaname = 'public'
      and pt.tablename = c.relname
  ) as realtime_enabled,
  has_table_privilege('anon', format('public.%I', c.relname), 'select') as anon_can_select,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'select') as authenticated_can_select,
  has_table_privilege('anon', format('public.%I', c.relname), 'insert') as anon_can_insert,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'insert') as authenticated_can_insert,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'update') as authenticated_can_update,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'delete') as authenticated_can_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'couple_messages', 'couple_message_reactions', 'couple_message_reads'
  )
order by c.relname;

select
  to_regprocedure('public.get_couple_messages(uuid,timestamp with time zone,uuid,integer)') is not null as get_couple_messages,
  to_regprocedure('public.send_couple_message(uuid,text,uuid,uuid,text,text,integer)') is not null as send_couple_message,
  to_regprocedure('public.edit_couple_message(uuid,text)') is not null as edit_couple_message,
  to_regprocedure('public.delete_couple_message(uuid)') is not null as delete_couple_message,
  to_regprocedure('public.toggle_couple_reaction(uuid,text)') is not null as toggle_couple_reaction,
  to_regprocedure('public.clear_couple_messages(uuid)') is not null as clear_couple_messages,
  to_regprocedure('public.mark_couple_messages_delivered(uuid,uuid[])') is not null as mark_couple_messages_delivered,
  to_regprocedure('public.mark_couple_messages_read(uuid,uuid)') is not null as mark_couple_messages_read,
  not has_function_privilege('anon', 'public.m2u_message_enriched(uuid,uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.m2u_message_enriched(uuid,uuid)', 'execute')
    as internal_enricher_locked_down;

-- 9. Gifts and love letters ------------------------------------
-- anon_can_* should be false; authenticated_can_select should be true
-- (filtered by RLS); insert/update/delete should be false for anon and
-- authenticated (all writes go through security definer RPCs).
select
  c.relname as table_name,
  relreplident = 'f' as replica_identity_full,
  exists (
    select 1
    from pg_publication_tables pt
    where pt.pubname = 'supabase_realtime'
      and pt.schemaname = 'public'
      and pt.tablename = c.relname
  ) as realtime_enabled,
  has_table_privilege('anon', format('public.%I', c.relname), 'select') as anon_can_select,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'select') as authenticated_can_select,
  has_table_privilege('anon', format('public.%I', c.relname), 'insert') as anon_can_insert,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'insert') as authenticated_can_insert,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'update') as authenticated_can_update,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'delete') as authenticated_can_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'couple_gift_favorites', 'couple_gifts', 'couple_letters',
    'couple_letter_favorites'
  )
order by c.relname;

select
  to_regprocedure('public.send_couple_gift(uuid,text,text)') is not null as send_couple_gift,
  to_regprocedure('public.mark_couple_gift_seen(uuid)') is not null as mark_couple_gift_seen,
  to_regprocedure('public.create_couple_letter_draft(uuid,text,text)') is not null as create_couple_letter_draft,
  to_regprocedure('public.update_couple_letter_draft(uuid,text,text)') is not null as update_couple_letter_draft,
  to_regprocedure('public.delete_couple_letter_draft(uuid)') is not null as delete_couple_letter_draft,
  to_regprocedure('public.send_couple_letter(uuid)') is not null as send_couple_letter,
  to_regprocedure('public.toggle_couple_letter_favorite(uuid)') is not null as toggle_couple_letter_favorite,
  to_regprocedure('public.toggle_couple_gift_favorite(uuid)') is not null as toggle_couple_gift_favorite,
  not has_function_privilege('anon', 'public.m2u_other_member(uuid,uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.m2u_other_member(uuid,uuid)', 'execute')
    as internal_partner_lookup_locked_down;

-- 10. Private message photos and web push -----------------------
-- Run supabase/photos_pwa_push.sql after messaging.sql and
-- gifts_letters.sql to create these objects.

select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'message-photos';

select policyname, cmd, roles
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and policyname like 'Message photos%'
order by policyname;

-- Subscriptions and preferences: only their owner can SELECT; writes go
-- through security definer RPCs. The notification queue is service-role
-- only and has no client policies.
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  has_table_privilege('anon', format('public.%I', c.relname), 'select') as anon_can_select,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'select') as authenticated_can_select,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'insert') as authenticated_can_insert,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'update') as authenticated_can_update,
  has_table_privilege('authenticated', format('public.%I', c.relname), 'delete') as authenticated_can_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'couple_push_subscriptions', 'couple_push_preferences',
    'couple_push_notifications'
  )
order by c.relname;

select
  to_regprocedure('public.save_couple_push_subscription(text,text,text,text)') is not null as save_couple_push_subscription,
  to_regprocedure('public.remove_couple_push_subscription(text)') is not null as remove_couple_push_subscription,
  to_regprocedure('public.set_couple_push_preferences(boolean,boolean,boolean,boolean,boolean)') is not null as set_couple_push_preferences,
  to_regprocedure('public.m2u_claim_push_notifications(integer)') is not null as m2u_claim_push_notifications,
  to_regprocedure('public.m2u_queue_push_notification()') is not null as m2u_queue_push_notification,
  not has_function_privilege('anon', 'public.m2u_queue_push_notification()', 'execute')
    and not has_function_privilege('authenticated', 'public.m2u_queue_push_notification()', 'execute')
    as queue_trigger_locked_down,
  not has_function_privilege('anon', 'public.m2u_claim_push_notifications(integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.m2u_claim_push_notifications(integer)', 'execute')
    as push_claim_locked_down;

select tgname as trigger_name, tgenabled as enabled
from pg_trigger
where tgrelid in (
    'public.couple_messages'::regclass,
    'public.couple_gifts'::regclass,
    'public.couple_letters'::regclass
  )
  and tgname in (
    'm2u_push_on_message', 'm2u_push_on_gift', 'm2u_push_on_letter'
  )
order by tgname;
