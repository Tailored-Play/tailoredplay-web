-- =============================================================================
-- TailoredPlay — Give a game to an email or a username
-- Migration: 013_give_games_by_name.sql
-- Needs 011.
-- =============================================================================

-- Games that wait for someone who has not signed in with that email yet
create table if not exists public.game_access_waiting (
  email text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  game_id uuid not null references public.games(id) on delete cascade,
  given_by uuid null references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (email, game_id)
);

alter table public.game_access_waiting enable row level security;
drop policy if exists "Only admins see waiting games" on public.game_access_waiting;
create policy "Only admins see waiting games" on public.game_access_waiting for select using (public.is_admin());
drop policy if exists "Only admins take waiting games back" on public.game_access_waiting;
create policy "Only admins take waiting games back" on public.game_access_waiting for delete using (public.is_admin());
revoke all on public.game_access_waiting from anon, authenticated;
grant select, delete on public.game_access_waiting to authenticated;

-- Answers the person's name, or null when the game waits for that email to sign in
create or replace function public.admin_give_game(p_who text, p_game uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_who text := lower(trim(coalesce(p_who, '')));
  v_ids uuid[];
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;

  if position('@' in v_who) > 0 then
    -- Only a confirmed email proves who it is
    select array_agg(u.id) into v_ids
    from auth.users u join public.profiles p on p.id = u.id
    where lower(u.email) = v_who and u.email_confirmed_at is not null;
    if v_ids is null then
      insert into public.game_access_waiting (email, game_id, given_by)
      values (v_who, p_game, auth.uid())
      on conflict do nothing;
      return null;
    end if;
  else
    select array_agg(p.id) into v_ids from public.profiles p where lower(p.username) = v_who;
    if v_ids is null then
      raise exception 'Nobody has this username. Check it, or use their email';
    end if;
    -- Anyone can choose any username
    if array_length(v_ids, 1) > 1 then
      raise exception 'Several people have this username. Use their email';
    end if;
  end if;

  insert into public.game_access (game_id, user_id, given_by)
  select p_game, id, auth.uid() from unnest(v_ids) id
  on conflict do nothing;
  return (select username from public.profiles where id = v_ids[1]);
end;
$$;

-- Everyone who was given a game. Without a user the game still waits for that email.
create or replace function public.admin_list_game_access()
returns table (game_id uuid, user_id uuid, username text, email text)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
    select * from (
      select a.game_id, a.user_id, p.username, u.email::text as email
      from public.game_access a
      join public.profiles p on p.id = a.user_id
      join auth.users u on u.id = a.user_id
      union all
      select w.game_id, null::uuid, null::text, w.email from public.game_access_waiting w
    ) x
    order by coalesce(x.email, x.username);
end;
$$;

-- Hands over what waited, once someone proves that the email is theirs
create or replace function public.claim_waiting_games()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  with claimed as (
    delete from public.game_access_waiting w where w.email = lower(new.email)
    returning w.game_id, w.given_by
  )
  insert into public.game_access (game_id, user_id, given_by)
  select c.game_id, new.id, c.given_by from claimed c
  on conflict do nothing;
  return new;
exception when others then
  -- Signing in matters more
  raise warning 'Waiting games were not handed over: %', sqlerrm;
  return new;
end;
$$;

-- "zz": triggers run by name, and the one that makes the profile must come first
drop trigger if exists zz_claim_waiting_games on auth.users;
create trigger zz_claim_waiting_games
  after insert or update on auth.users
  for each row
  when (new.email is not null and new.email_confirmed_at is not null)
  execute procedure public.claim_waiting_games();

revoke execute on function
  public.admin_give_game(text, uuid),
  public.admin_list_game_access(),
  public.claim_waiting_games()
from public, anon, authenticated;
grant execute on function public.admin_give_game(text, uuid), public.admin_list_game_access() to authenticated;
