-- =============================================================================
-- TailoredPlay — Games for chosen people
-- Migration: 011_game_access.sql
-- Does not need 010.
-- =============================================================================

-- A game that is "Coming soon" or hidden can be given to single people. They can host it,
-- and everyone in their party plays along.
create table if not exists public.game_access (
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  given_by uuid null default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create index if not exists idx_game_access_user on public.game_access(user_id);

alter table public.game_access enable row level security;
drop policy if exists "People see their own games, admins see all" on public.game_access;
create policy "People see their own games, admins see all" on public.game_access for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "Only admins give games" on public.game_access;
create policy "Only admins give games" on public.game_access for insert with check (public.is_admin());
drop policy if exists "Only admins take games back" on public.game_access;
create policy "Only admins take games back" on public.game_access for delete using (public.is_admin());
revoke all on public.game_access from anon, authenticated;
grant select, insert, delete on public.game_access to authenticated;

-- The one place that says whether someone was given a game. Groups of games and kinds of
-- players or parties belong here later.
create or replace function public.has_game_access(p_user uuid, p_game uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.game_access a where a.user_id = p_user and a.game_id = p_game
  );
$$;

-- Hidden games this visitor may see: their own, and the ones their party's host brought.
create or replace function public.can_see_hidden_game(p_game uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.has_game_access(auth.uid(), p_game) or exists (
    select 1
    from public.party_members m
    join public.parties p on p.id = m.party_id
    where m.user_id = auth.uid()
      and (p.current_game_id = p_game or p_game = any (p.game_queue))
      and public.has_game_access(p.host_id, p_game)
  );
$$;

drop policy if exists "Published games are viewable by everyone, all games by admins" on public.games;
create policy "Published games are viewable by everyone, all games by admins"
  on public.games for select
  using (is_published = true or public.is_admin() or public.can_see_hidden_game(id));

-- The page only offers open games. This stops a host who goes around it.
create or replace function public.require_open_game()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A game that is already running goes on
  if tg_op = 'UPDATE' and old.status = 'in_game' and new.current_round = old.current_round
     and new.current_game_id is not distinct from old.current_game_id then
    return new;
  end if;
  if not exists (
    select 1 from public.games g
    where g.id = new.current_game_id and g.is_published and not g.coming_soon
  ) and not public.has_game_access(new.host_id, new.current_game_id) then
    raise exception 'This game is not open yet';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_require_open_game on public.parties;
create trigger trg_require_open_game
  before insert or update on public.parties
  for each row
  when (new.status = 'in_game' and new.current_game_id is not null)
  execute procedure public.require_open_game();

revoke execute on function
  public.has_game_access(uuid, uuid),
  public.can_see_hidden_game(uuid),
  public.require_open_game()
from public, anon, authenticated;
grant execute on function public.can_see_hidden_game(uuid) to anon, authenticated;
