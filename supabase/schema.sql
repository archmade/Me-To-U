-- ============================================================
-- Me To U — profiles, usernames, and sign-in helpers
-- Run this once in: Supabase Dashboard → SQL Editor → New query
-- Safe to run again; it only creates or replaces objects below.
-- ============================================================

-- 1. Profiles -------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format
    check (username ~ '^[A-Za-z0-9_]{3,20}$')
);

-- The app selects these two columns on every authenticated page. Keep them
-- here as well as in onboarding.sql so a partial setup can never break
-- profile loading. onboarding.sql adds the stricter length/format checks.
alter table public.profiles
  add column if not exists display_name text;

alter table public.profiles
  add column if not exists avatar_url text;

-- Usernames are unique regardless of letter case.
create unique index if not exists profiles_username_lower_key
  on public.profiles (lower(username));

alter table public.profiles enable row level security;

drop policy if exists "Profiles are readable by their owner" on public.profiles;
create policy "Profiles are readable by their owner"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "Profiles can be updated by their owner" on public.profiles;
create policy "Profiles can be updated by their owner"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Fallback for accounts whose auth trigger did not run (for example, accounts
-- created before this schema was installed). The app upserts into the row with
-- the authenticated user's own id, so this cannot create a second profile.
drop policy if exists "Profiles can be created by their owner" on public.profiles;
create policy "Profiles can be created by their owner"
  on public.profiles
  for insert
  to authenticated
  with check (
    id = auth.uid()
    and (
      avatar_url is null
      or split_part(avatar_url, '/', 1) = id::text
    )
  );

grant select, insert, update on public.profiles to authenticated;

-- Keep updated_at honest.
create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_profiles_updated_at();

-- 2. Create a profile automatically on sign-up ----------------
-- Reads the username sent in signUp options.data.username.
-- The unique index above makes the whole sign-up fail if it is taken,
-- so usernames can never be duplicated.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired_username text;
begin
  desired_username := nullif(btrim(new.raw_user_meta_data ->> 'username'), '');

  if desired_username is null
     or desired_username !~ '^[A-Za-z0-9_]{3,20}$' then
    desired_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 15);
  end if;

  insert into public.profiles (id, username)
  values (new.id, desired_username)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- 3. Username availability check -------------------------------

create or replace function public.is_username_available(
  p_username text,
  p_exclude_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.profiles
    where lower(username) = lower(btrim(p_username))
      and (p_exclude_id is null or id <> p_exclude_id)
  );
$$;

grant execute on function public.is_username_available(text, uuid)
  to anon, authenticated;

-- 4. Username sign-in ------------------------------------------
-- A username must never be resolvable to an email address from the browser.
-- An anon-callable lookup would expose account emails and allow enumeration.
-- Username sign-in is handled by the `sign-in-with-username` Edge Function,
-- which uses the service role on the server and never returns the email.
--
-- Drop the old, insecure helper if it was ever created.
drop function if exists public.email_for_username(text);

-- 5. Backfill profiles for accounts created before this SQL ---------
-- Harmless if there are none. A metadata username is used only when it is
-- valid and still free; otherwise the account gets a deterministic fallback
-- based on its id, so no existing user is left without a profile.

with missing as (
  select
    u.id,
    nullif(btrim(u.raw_user_meta_data ->> 'username'), '') as desired,
    row_number() over (
      partition by lower(nullif(btrim(u.raw_user_meta_data ->> 'username'), ''))
      order by u.created_at, u.id
    ) as desired_rank
  from auth.users u
  left join public.profiles p on p.id = u.id
  where p.id is null
)
insert into public.profiles (id, username)
select
  m.id,
  case
    when m.desired ~ '^[A-Za-z0-9_]{3,20}$'
      and m.desired_rank = 1
      and not exists (
        select 1
        from public.profiles taken
        where lower(taken.username) = lower(m.desired)
      )
      then m.desired
    else 'user_' || substr(replace(m.id::text, '-', ''), 1, 15)
  end
from missing m
on conflict do nothing;
