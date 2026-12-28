-- =============================================================================
-- TailoredPlay — Launch Hardening Migration
-- Migration: 002_launch_hardening.sql
-- Covers: B4 (private party reads), B5 (privilege escalation), H6 (score uniqueness
-- & server-side ranking), B8 (UUID game seed), D1/D2 (free & ad-free launch defaults).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SECURITY-HARDENED HELPER FUNCTIONS
-- -----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_party_member(p_party_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.party_members
    where party_id = p_party_id and user_id = auth.uid()
  ) or exists (
    select 1 from public.parties
    where id = p_party_id and host_id = auth.uid()
  );
$$;

-- Never trust raw_user_meta_data->>'role' on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  adjectives text[] := array['Agile', 'Synergy', 'Quantum', 'Dynamic', 'Nimble', 'Pixel', 'Cosmic', 'Turbo', 'Velvet', 'Hyper'];
  animals text[] := array['Capybara', 'Otter', 'Falcon', 'Penguin', 'Fox', 'Koala', 'Dolphin', 'Panda', 'Lynx', 'Toucan'];
  random_adj text;
  random_animal text;
  random_num int;
  generated_username text;
begin
  random_adj := adjectives[1 + floor(random() * array_length(adjectives, 1))::int];
  random_animal := animals[1 + floor(random() * array_length(animals, 1))::int];
  random_num := 10 + floor(random() * 90)::int;
  generated_username := coalesce(
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    random_adj || random_animal || random_num::text
  );

  insert into public.profiles (id, is_anonymous, username, avatar_url, role)
  values (
    new.id,
    coalesce(new.is_anonymous, true),
    generated_username,
    '',
    'user'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. PRIVILEGED COLUMN PROTECTION TRIGGERS (B5)
-- These run as the caller (security invoker). As security definer, current_user
-- would always be the owner and the first check would let everyone through.
-- -----------------------------------------------------------------------------
create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- Allow service_role (webhooks/migrations) and verified admins
  if current_user in ('postgres', 'service_role') or auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.ad_free_until is distinct from old.ad_free_until
     or new.active_plan_type is distinct from old.active_plan_type
     or new.rewarded_ad_free_until is distinct from old.rewarded_ad_free_until
     or new.is_anonymous is distinct from old.is_anonymous then
    raise exception 'Cannot modify privileged profile fields';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_columns on public.profiles;
create trigger trg_protect_profile_privileged_columns
  before update on public.profiles
  for each row execute procedure public.protect_profile_privileged_columns();

create or replace function public.protect_party_privileged_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('postgres', 'service_role') or auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;

  if new.ad_free_override is distinct from old.ad_free_override
     or new.rewarded_ad_free_override is distinct from old.rewarded_ad_free_override
     or new.host_id is distinct from old.host_id then
    raise exception 'Cannot modify privileged party fields';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_party_privileged_columns on public.parties;
create trigger trg_protect_party_privileged_columns
  before update on public.parties
  for each row execute procedure public.protect_party_privileged_columns();

create or replace function public.protect_party_member_role()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user in ('postgres', 'service_role') or auth.role() = 'service_role' or public.is_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.party_id is distinct from old.party_id
     or new.user_id is distinct from old.user_id then
    raise exception 'Cannot modify party member role or party';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_party_member_role on public.party_members;
create trigger trg_protect_party_member_role
  before update on public.party_members
  for each row execute procedure public.protect_party_member_role();

-- -----------------------------------------------------------------------------
-- 3. LOCK DOWN ROW LEVEL SECURITY POLICIES (B4 + B5)
-- -----------------------------------------------------------------------------

-- PROFILES
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
drop policy if exists "Users can insert their own profile" on public.profiles;
drop policy if exists "Users can update own profile or admins can update any" on public.profiles;

create policy "Profiles viewable by self, party co-members, or admins"
  on public.profiles for select using (
    auth.uid() = id
    or public.is_admin()
    or exists (
      select 1
      from public.party_members pm_me
      join public.party_members pm_other on pm_me.party_id = pm_other.party_id
      where pm_me.user_id = auth.uid()
        and pm_other.user_id = public.profiles.id
    )
  );

create policy "Users can insert own non-privileged profile"
  on public.profiles for insert with check (
    auth.uid() = id
    and role = 'user'
    and ad_free_until is null
    and active_plan_type is null
    and rewarded_ad_free_until is null
  );

create policy "Users can update own profile or admins can update any"
  on public.profiles for update using (auth.uid() = id or public.is_admin());

-- PARTIES
drop policy if exists "Parties are viewable by everyone with the invite code" on public.parties;
drop policy if exists "Authenticated users can create parties" on public.parties;
drop policy if exists "Host or admin can update party" on public.parties;

create policy "Parties are viewable only by members, host, or admins"
  on public.parties for select using (
    -- host_id is checked directly so a host can read back the party being created
    auth.uid() = host_id or public.is_party_member(id) or public.is_admin()
  );

create policy "Authenticated users can create standard parties"
  on public.parties for insert with check (
    auth.uid() = host_id
    and ad_free_override = false
    and rewarded_ad_free_override = false
  );

create policy "Host or admin can update party"
  on public.parties for update using (auth.uid() = host_id or public.is_admin());

-- PARTY_MEMBERS
drop policy if exists "Party members are viewable by everyone" on public.party_members;
drop policy if exists "Users can join parties or host can manage members" on public.party_members;
drop policy if exists "Hosts can add themselves to their own party" on public.party_members;
drop policy if exists "Users can update their own connection status or host/admin can update" on public.party_members;

create policy "Party members viewable only by party members or admins"
  on public.party_members for select using (
    public.is_party_member(party_id) or public.is_admin()
  );

-- Guests join only through join_party_by_invite_code, which checks the code and
-- the size limit. A host may add their own row when creating a party.
create policy "Hosts can add themselves to their own party"
  on public.party_members for insert with check (
    public.is_admin()
    or (
      auth.uid() = user_id
      and role = 'host'
      and exists (
        select 1 from public.parties p
        where p.id = party_id and p.host_id = auth.uid()
      )
    )
  );

create policy "Users can update own connection status or host/admin can update"
  on public.party_members for update using (
    auth.uid() = user_id
    or exists (select 1 from public.parties p where p.id = party_id and p.host_id = auth.uid())
    or public.is_admin()
  );

-- PARTY_MESSAGES
drop policy if exists "Party messages are viewable by everyone in the party" on public.party_messages;
drop policy if exists "Authenticated users can post party messages" on public.party_messages;

create policy "Party messages viewable only by party members or admins"
  on public.party_messages for select using (
    public.is_party_member(party_id) or public.is_admin()
  );

create policy "Only party members can post party messages"
  on public.party_messages for insert with check (
    auth.uid() = user_id and public.is_party_member(party_id)
  );

-- SCORES
drop policy if exists "Scores are viewable by everyone" on public.scores;
drop policy if exists "Players can submit their own scores or host can submit party scores" on public.scores;

create policy "Scores viewable by party members, own user, or admins"
  on public.scores for select using (
    auth.uid() = user_id
    or public.is_party_member(party_id)
    or public.is_admin()
  );

create policy "Only admins can directly insert scores (players use submit_party_score RPC)"
  on public.scores for insert with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. UNIQUE SCORE CONSTRAINT + SERVER-SIDE JOIN & SCORING RPCS (B4 + H4 + H6)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'uq_scores_party_game_round_user'
  ) then
    alter table public.scores
      add constraint uq_scores_party_game_round_user
      unique (party_id, game_id, round_number, user_id);
  end if;
end $$;

create or replace function public.join_party_by_invite_code(p_invite_code text)
returns public.parties
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_party public.parties;
  v_member_count int;
  v_already_member boolean;
  v_role text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_party
  from public.parties
  where upper(invite_code) = upper(trim(p_invite_code))
  limit 1;

  if v_party.id is null then
    return null;
  end if;

  select exists (
    select 1 from public.party_members
    where party_id = v_party.id and user_id = v_uid
  ) into v_already_member;

  if not v_already_member and v_party.host_id <> v_uid then
    select count(*) into v_member_count
    from public.party_members
    where party_id = v_party.id and is_connected = true;

    if v_member_count >= v_party.target_players then
      raise exception 'Party is full';
    end if;
  end if;

  v_role := case when v_party.host_id = v_uid then 'host' else 'player' end;

  insert into public.party_members (party_id, user_id, role, is_connected)
  values (v_party.id, v_uid, v_role, true)
  on conflict (party_id, user_id)
  do update set is_connected = true, role = v_role;

  return v_party;
end;
$$;

grant execute on function public.join_party_by_invite_code(text) to authenticated;

create or replace function public.submit_party_score(
  p_party_id uuid,
  p_game_id uuid,
  p_round_number int,
  p_score_value numeric,
  p_metadata jsonb default '{}'::jsonb
)
returns public.scores
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_points_table int[] := array[100, 80, 65, 50, 40, 30, 25, 20, 15, 10];
  v_row public.scores;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_party_member(p_party_id) then
    raise exception 'Must be a member of the party to submit a score';
  end if;

  insert into public.scores (
    party_id, game_id, user_id, round_number, score_value, party_points, metadata, recorded_at
  )
  values (
    p_party_id, p_game_id, v_uid, greatest(1, p_round_number), p_score_value, 10, coalesce(p_metadata, '{}'::jsonb), now()
  )
  on conflict (party_id, game_id, round_number, user_id)
  do update set
    score_value = excluded.score_value,
    metadata = excluded.metadata,
    recorded_at = now();

  -- Re-rank all players in this (party_id, round_number) descending
  with ranked as (
    select
      id,
      row_number() over (order by score_value desc, recorded_at asc) as rn
    from public.scores
    where party_id = p_party_id and round_number = greatest(1, p_round_number)
  )
  update public.scores s
  set party_points = case
    when r.rn <= array_length(v_points_table, 1) then v_points_table[r.rn]
    else 10
  end
  from ranked r
  where s.id = r.id;

  select * into v_row
  from public.scores
  where party_id = p_party_id
    and game_id = p_game_id
    and round_number = greatest(1, p_round_number)
    and user_id = v_uid;

  return v_row;
end;
$$;

grant execute on function public.submit_party_score(uuid, uuid, int, numeric, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. FREE & AD-FREE LAUNCH DEFAULTS (D1 = No, D2 = No) + GAME SEED (B8)
-- -----------------------------------------------------------------------------
update public.monetization_settings
set
  ads_enabled_globally = false,
  enable_web_banners = false,
  enable_preroll_ads = false,
  enable_midgame_ads = false,
  enable_rewarded_ads = false,
  plan_party_pass_enabled = false,
  plan_pro_monthly_enabled = false,
  plan_lifetime_enabled = false,
  updated_at = now()
where id = 1;

insert into public.games (
  id, slug, title, description, thumbnail_url,
  min_players, max_players, ideal_duration_mins,
  sync_type, r2_base_url, build_file_prefix, ads_mode, is_published
)
values (
  '11111111-1111-4111-8111-111111111101',
  'abyssal-relics',
  'Abyssal Relics',
  'Dive into a shared deep-sea vault with your team. Push your luck, grab cursed relics, and surface before the pressure closes in.',
  '',
  1, 8, 10,
  'multiplayer_ngo',
  '/builds/abyssal-relics',
  'Build',
  'inherit',
  true
)
on conflict (slug) do nothing;

-- -----------------------------------------------------------------------------
-- 6. PRIVATE REALTIME CHANNEL POLICIES (B3)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'realtime' and table_name = 'messages'
  ) then
    execute 'drop policy if exists "Party members can read party realtime channel" on realtime.messages';
    execute 'drop policy if exists "Party members can write party realtime channel" on realtime.messages';

    execute $p1$
      create policy "Party members can read party realtime channel"
        on realtime.messages for select to authenticated
        using (
          topic like 'party:%'
          and public.is_party_member(substring(topic from 7)::uuid)
        )
    $p1$;

    execute $p2$
      create policy "Party members can write party realtime channel"
        on realtime.messages for insert to authenticated
        with check (
          topic like 'party:%'
          and public.is_party_member(substring(topic from 7)::uuid)
        )
    $p2$;
  else
    raise exception 'realtime.messages is missing: private party channels cannot be protected';
  end if;
end $$;
