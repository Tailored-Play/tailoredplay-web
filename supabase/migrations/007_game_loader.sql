-- =============================================================================
-- TailoredPlay — Game loader: tags, chat rules and drafts from agents
-- Migration: 007_game_loader.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CHAT RULES: how much players may talk, moment by moment
-- -----------------------------------------------------------------------------
-- A list of {moment, event?, limit, words?, note?, note_es?}. The loader checks
-- each rule (src/lib/game-sheet.ts), and admins are the only ones who write here.
alter table public.games
  add column if not exists chat_rules jsonb not null default '[]'::jsonb;
alter table public.games drop constraint if exists games_chat_rules_check;
alter table public.games add constraint games_chat_rules_check
  check (jsonb_typeof(chat_rules) = 'array' and pg_column_size(chat_rules) <= 30000);

-- -----------------------------------------------------------------------------
-- 2. TAGS
-- -----------------------------------------------------------------------------
create table if not exists public.game_tags (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 40),
  name text not null check (length(trim(name)) between 1 and 40),
  name_es text not null default '' check (length(name_es) <= 40),
  category text not null check (category in ('type', 'mood', 'activity', 'occasion')),
  sort_order int not null default 100
);

create unique index if not exists idx_game_tags_name on public.game_tags (lower(trim(name)));

create table if not exists public.game_tag_links (
  game_id uuid not null references public.games(id) on delete cascade,
  tag_id uuid not null references public.game_tags(id) on delete cascade,
  primary key (game_id, tag_id)
);
create index if not exists idx_game_tag_links_tag on public.game_tag_links(tag_id);

alter table public.game_tags enable row level security;
alter table public.game_tag_links enable row level security;

drop policy if exists "Everyone sees tags" on public.game_tags;
create policy "Everyone sees tags" on public.game_tags for select using (true);
drop policy if exists "Only admins add tags" on public.game_tags;
create policy "Only admins add tags" on public.game_tags for insert with check (public.is_admin());
drop policy if exists "Only admins change tags" on public.game_tags;
create policy "Only admins change tags" on public.game_tags for update
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Only admins delete tags" on public.game_tags;
create policy "Only admins delete tags" on public.game_tags for delete using (public.is_admin());

-- The games table decides which games this person can see
drop policy if exists "Tags of visible games" on public.game_tag_links;
create policy "Tags of visible games" on public.game_tag_links for select
  using (exists (select 1 from public.games g where g.id = game_id));
drop policy if exists "Only admins tag games" on public.game_tag_links;
create policy "Only admins tag games" on public.game_tag_links for insert with check (public.is_admin());
drop policy if exists "Only admins untag games" on public.game_tag_links;
create policy "Only admins untag games" on public.game_tag_links for delete using (public.is_admin());

revoke all on public.game_tags, public.game_tag_links from anon, authenticated;
grant select on public.game_tags, public.game_tag_links to anon, authenticated;
grant insert, update, delete on public.game_tags to authenticated;
grant insert, delete on public.game_tag_links to authenticated;

-- Replaces the tags of a game, all or nothing
create or replace function public.set_game_tags(p_game uuid, p_tags text[])
returns void
language plpgsql
set search_path = public
as $$
declare
  unknown text;
begin
  if not public.is_admin() then raise exception 'Only admins can tag games'; end if;
  select string_agg(x, ', ') into unknown
  from unnest(p_tags) x where not exists (select 1 from game_tags t where t.slug = x);
  if unknown is not null then raise exception 'Unknown tags: %', unknown; end if;

  delete from game_tag_links where game_id = p_game;
  insert into game_tag_links (game_id, tag_id)
  select p_game, t.id from game_tags t where t.slug = any (p_tags);
end;
$$;

-- Every game with the first tag gets the second one, and the first disappears
create or replace function public.merge_game_tags(p_from uuid, p_into uuid)
returns void
language plpgsql
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can merge tags'; end if;
  if p_from = p_into then raise exception 'Choose two different tags'; end if;
  if (select count(*) from game_tags where id in (p_from, p_into)) < 2 then
    raise exception 'One of the tags no longer exists';
  end if;
  insert into game_tag_links (game_id, tag_id)
  select game_id, p_into from game_tag_links where tag_id = p_from
  on conflict do nothing;
  delete from game_tags where id = p_from;
end;
$$;

revoke execute on function public.set_game_tags(uuid, text[]) from public, anon;
revoke execute on function public.merge_game_tags(uuid, uuid) from public, anon;
grant execute on function public.set_game_tags(uuid, text[]) to authenticated;
grant execute on function public.merge_game_tags(uuid, uuid) to authenticated;

-- The same list as STARTER_TAGS in src/lib/game-sheet.ts. Only fills an empty table,
-- so a tag that was deleted does not come back.
insert into public.game_tags (slug, name, name_es, category, sort_order)
select * from (values
  ('cards', 'Cards', 'Cartas', 'type', 10),
  ('board', 'Board', 'Tablero', 'type', 20),
  ('puzzle', 'Puzzle', 'Rompecabezas', 'type', 30),
  ('trivia', 'Trivia', 'Trivia', 'type', 40),
  ('words', 'Words', 'Palabras', 'type', 50),
  ('drawing', 'Drawing', 'Dibujo', 'type', 60),
  ('action', 'Action', 'Acción', 'type', 70),
  ('relaxed', 'Relaxed', 'Tranquilo', 'mood', 10),
  ('tense', 'Tense', 'Tenso', 'mood', 20),
  ('funny', 'Funny', 'Divertido', 'mood', 30),
  ('chaotic', 'Chaotic', 'Caótico', 'mood', 40),
  ('bluff', 'Bluff', 'Engañar', 'activity', 10),
  ('negotiate', 'Negotiate', 'Negociar', 'activity', 20),
  ('push-your-luck', 'Push your luck', 'Tentar la suerte', 'activity', 30),
  ('deduce', 'Deduce', 'Deducir', 'activity', 40),
  ('remember', 'Remember', 'Recordar', 'activity', 50),
  ('react-fast', 'React fast', 'Reaccionar rápido', 'activity', 60),
  ('talk-a-lot', 'Talk a lot', 'Hablar mucho', 'activity', 70),
  ('icebreaker', 'Breaking the ice', 'Romper el hielo', 'occasion', 10),
  ('quick-break', 'Quick break', 'Pausa corta', 'occasion', 20),
  ('main-event', 'Main event', 'Plato fuerte', 'occasion', 30)
) starter
where not exists (select 1 from public.game_tags);

-- -----------------------------------------------------------------------------
-- 3. DRAFTS: what agents prepared, waiting for an admin
-- -----------------------------------------------------------------------------
-- One per game: a newer draft replaces the older one. Only the server writes them,
-- after checking the agent's key, and nothing here changes a game by itself.
create table if not exists public.game_drafts (
  slug text primary key check (slug ~ '^[a-z0-9-]{1,64}$'),
  -- New for every version, so nobody accepts or discards a draft they did not see
  id uuid not null default gen_random_uuid(),
  fields jsonb not null check (jsonb_typeof(fields) = 'object' and pg_column_size(fields) <= 150000),
  note text not null default '' check (length(note) <= 1000),
  author text not null default '' check (length(author) <= 80),
  created_at timestamptz not null default now()
);
alter table public.game_drafts enable row level security;
drop policy if exists "Only admins see drafts" on public.game_drafts;
create policy "Only admins see drafts" on public.game_drafts for select using (public.is_admin());
drop policy if exists "Only admins discard drafts" on public.game_drafts;
create policy "Only admins discard drafts" on public.game_drafts for delete using (public.is_admin());
revoke all on public.game_drafts from anon, authenticated;
grant select, delete on public.game_drafts to authenticated;
grant all on public.game_drafts, public.game_tags, public.game_tag_links to service_role;
