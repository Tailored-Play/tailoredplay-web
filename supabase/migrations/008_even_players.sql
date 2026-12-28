-- =============================================================================
-- TailoredPlay — Games that need an even number of players
-- Migration: 008_even_players.sql
-- =============================================================================

alter table public.games
  -- Played in pairs or in two equal teams, so 3 or 5 people cannot play it
  add column if not exists even_players boolean not null default false;
alter table public.games drop constraint if exists games_even_players_check;
alter table public.games add constraint games_even_players_check
  check (not even_players or (min_players % 2 = 0 and max_players % 2 = 0));
