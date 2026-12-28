-- =============================================================================
-- TailoredPlay — Game showcase, party finder and line-ups
-- Migration: 006_game_showcase.sql
-- Who a game is for, everyone's favorites, and the games a party plays in a row.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. WHO A GAME IS FOR
-- -----------------------------------------------------------------------------
alter table public.games
  add column if not exists min_age int not null default 10,
  -- 1: anyone, 2: has played a few games, 3: plays often
  add column if not exists experience int not null default 1,
  add column if not exists play_style text not null default 'competitive';
alter table public.games drop constraint if exists games_min_age_check;
alter table public.games add constraint games_min_age_check check (min_age between 3 and 18);
alter table public.games drop constraint if exists games_experience_check;
alter table public.games add constraint games_experience_check check (experience between 1 and 3);
alter table public.games drop constraint if exists games_play_style_check;
alter table public.games add constraint games_play_style_check
  check (play_style in ('competitive', 'cooperative', 'teams'));

-- -----------------------------------------------------------------------------
-- 2. LINE-UPS: the games a party plays, in order
-- -----------------------------------------------------------------------------
alter table public.parties
  add column if not exists game_queue uuid[] not null default '{}';
alter table public.parties drop constraint if exists parties_game_queue_check;
alter table public.parties add constraint parties_game_queue_check
  check (cardinality(game_queue) <= 30);

-- -----------------------------------------------------------------------------
-- 3. FAVORITES
-- -----------------------------------------------------------------------------
create table if not exists public.game_favorites (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index if not exists idx_game_favorites_game on public.game_favorites(game_id);

alter table public.game_favorites enable row level security;
drop policy if exists "People see their own favorites" on public.game_favorites;
create policy "People see their own favorites"
  on public.game_favorites for select using ((select auth.uid()) = user_id);
drop policy if exists "People add their own favorites" on public.game_favorites;
create policy "People add their own favorites"
  on public.game_favorites for insert with check ((select auth.uid()) = user_id);
drop policy if exists "People remove their own favorites" on public.game_favorites;
create policy "People remove their own favorites"
  on public.game_favorites for delete using ((select auth.uid()) = user_id);

revoke all on public.game_favorites from anon, authenticated;
grant select, insert, delete on public.game_favorites to authenticated;

-- -----------------------------------------------------------------------------
-- 4. THE SHELF: what the showcase needs, in one call
-- -----------------------------------------------------------------------------
create index if not exists idx_scores_recorded_at on public.scores(recorded_at desc);

-- Only game ids leave this function: no names, no parties, no numbers.
create or replace function public.game_shelf()
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select jsonb_build_object(
    -- Rounds played by everyone in the last 90 days
    'top', coalesce((
      select jsonb_agg(x.game_id order by x.rounds desc, x.game_id) from (
        select s.game_id, count(distinct (s.party_id, s.round_number)) as rounds
        from public.scores s
        join public.games g on g.id = s.game_id and g.is_published
        where s.recorded_at > now() - interval '90 days'
        group by s.game_id
        order by rounds desc, s.game_id
        limit 10
      ) x), '[]'::jsonb),
    -- Every game this person has played, the most played first
    'mine', coalesce((
      select jsonb_agg(x.game_id order by x.rounds desc, x.game_id) from (
        select s.game_id, count(distinct (s.party_id, s.round_number)) as rounds
        from public.scores s
        where s.user_id = auth.uid()
        group by s.game_id
      ) x), '[]'::jsonb),
    'favorites', coalesce((
      select jsonb_agg(f.game_id order by f.created_at desc)
      from public.game_favorites f where f.user_id = auth.uid()), '[]'::jsonb),
    -- The middle size of this person's last ten parties with company
    'usual_players', (
      select percentile_disc(0.5) within group (order by x.people) from (
        select count(*)::int as people
        from public.party_members m
        join public.parties p on p.id = m.party_id
        where m.party_id in (
          select mine.party_id from public.party_members mine where mine.user_id = auth.uid()
        )
        group by p.id, p.created_at
        having count(*) >= 2
        order by p.created_at desc
        limit 10
      ) x)
  );
$$;

revoke execute on function public.game_shelf() from public, anon, authenticated;
grant execute on function public.game_shelf() to authenticated;
