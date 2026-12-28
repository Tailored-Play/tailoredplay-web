-- =============================================================================
-- TailoredPlay — Passes, promo codes and access for chosen people
-- Migration: 003_passes_and_codes.sql
-- Prices, discounts and grants are decided here, never in the browser.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ACCOUNTS: keep profiles.is_anonymous in step with the sign-in system
-- -----------------------------------------------------------------------------
create or replace function public.sync_profile_account_state()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set is_anonymous = coalesce(new.is_anonymous, false)
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_account_changed on auth.users;
create trigger on_auth_user_account_changed
  after update on auth.users
  for each row
  when (old.is_anonymous is distinct from new.is_anonymous)
  execute procedure public.sync_profile_account_state();

-- -----------------------------------------------------------------------------
-- 2. TABLES
-- -----------------------------------------------------------------------------
create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9-]{4,32}$'),
  percent_off int not null check (percent_off between 1 and 100),
  plan_type text null check (plan_type in ('party_pass_24h', 'pro_monthly', 'lifetime')),
  max_uses int null check (max_uses > 0),
  expires_at timestamptz null,
  is_active boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now(),
  -- A free code must say which pass it gives
  check (percent_off < 100 or plan_type is not null)
);

-- A standing discount for one person. Free access is a granted pass instead.
create table if not exists public.user_discounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  percent_off int not null check (percent_off between 1 and 99),
  created_at timestamptz not null default now()
);

create table if not exists public.pass_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_type text not null check (plan_type in ('party_pass_24h', 'pro_monthly', 'lifetime')),
  list_price_ars numeric(12,2) not null,
  percent_off int not null default 0 check (percent_off between 0 and 100),
  amount_ars numeric(12,2) not null check (amount_ars >= 0),
  promo_code_id uuid null references public.promo_codes(id),
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunded')),
  provider_order_id text null unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz null
);
create index if not exists idx_pass_orders_user on public.pass_orders(user_id, created_at desc);
create index if not exists idx_pass_orders_code on public.pass_orders(promo_code_id);

alter table public.entitlement_logs
  add column if not exists duration interval,
  add column if not exists grants_rewarded boolean not null default false,
  add column if not exists revoked_at timestamptz null;
update public.entitlement_logs set duration = granted_until - created_at where duration is null;
alter table public.entitlement_logs alter column duration set not null;
alter table public.entitlement_logs drop constraint if exists entitlement_logs_provider_check;
alter table public.entitlement_logs add constraint entitlement_logs_provider_check
  check (provider in ('mercadopago', 'promo_code', 'admin_manual'));

alter table public.promo_codes enable row level security;
alter table public.user_discounts enable row level security;
alter table public.pass_orders enable row level security;

drop policy if exists "Admins manage promo codes" on public.promo_codes;
create policy "Admins manage promo codes"
  on public.promo_codes for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage discounts" on public.user_discounts;
create policy "Admins manage discounts"
  on public.user_discounts for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "People see their own orders, admins see all" on public.pass_orders;
create policy "People see their own orders, admins see all"
  on public.pass_orders for select using (auth.uid() = user_id or public.is_admin());

-- Grants now go only through the functions below, so passes always add up.
drop policy if exists "Only admins or service role can insert entitlement logs" on public.entitlement_logs;

-- -----------------------------------------------------------------------------
-- 3. INTERNAL FUNCTIONS (not callable from the browser)
-- -----------------------------------------------------------------------------

-- Rebuilds a person's pass dates from every grant that still counts. A new pass
-- adds to the time left, and a refund removes only what that payment gave.
create or replace function public.recompute_passes(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g record;
  v_until timestamptz;
  v_rewarded timestamptz;
  v_plan text;
begin
  for g in
    select * from public.entitlement_logs
    where user_id = p_user and revoked_at is null
    order by created_at, id
  loop
    v_until := greatest(v_until, g.created_at) + g.duration;
    if g.grants_rewarded then
      v_rewarded := greatest(v_rewarded, g.created_at) + g.duration;
    end if;
    if v_until > now() and v_plan is distinct from 'lifetime' then
      v_plan := g.plan_type;
    end if;
    update public.entitlement_logs set granted_until = v_until
    where id = g.id and granted_until is distinct from v_until;
  end loop;

  update public.profiles
  set ad_free_until = v_until,
      rewarded_ad_free_until = v_rewarded,
      active_plan_type = v_plan
  where id = p_user;
end;
$$;

create or replace function public.grant_pass(
  p_user uuid, p_plan text, p_provider text, p_reference text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.monetization_settings;
  v_duration interval;
begin
  select * into s from public.monetization_settings where id = 1;
  v_duration := case p_plan
    when 'party_pass_24h' then interval '24 hours'
    when 'pro_monthly' then interval '30 days'
    when 'lifetime' then interval '100 years'
  end;
  if v_duration is null then
    raise exception 'Unknown pass';
  end if;

  perform 1 from public.profiles where id = p_user for update;
  insert into public.entitlement_logs (
    user_id, provider, plan_type, external_reference, granted_until,
    created_at, duration, grants_rewarded
  ) values (
    p_user, p_provider, p_plan, p_reference, clock_timestamp() + v_duration,
    clock_timestamp(), v_duration,
    case p_plan
      when 'party_pass_24h' then s.plan_party_pass_grants_rewarded_free
      when 'pro_monthly' then s.plan_pro_monthly_grants_rewarded_free
      else s.plan_lifetime_grants_rewarded_free
    end
  );
  perform public.recompute_passes(p_user);
end;
$$;

-- The best single discount applies; a code and a personal discount do not add up.
create or replace function public.price_pass(p_user uuid, p_plan text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.monetization_settings;
  c public.promo_codes;
  v_list numeric;
  v_on_sale boolean;
  v_personal int;
  v_percent int;
  v_code_error text;
  v_uses int;
begin
  select * into s from public.monetization_settings where id = 1;
  case p_plan
    when 'party_pass_24h' then v_list := s.party_pass_price_ars; v_on_sale := s.plan_party_pass_enabled;
    when 'pro_monthly' then v_list := s.pro_monthly_price_ars; v_on_sale := s.plan_pro_monthly_enabled;
    when 'lifetime' then v_list := s.lifetime_price_ars; v_on_sale := s.plan_lifetime_enabled;
    else raise exception 'Unknown pass';
  end case;

  select percent_off into v_personal from public.user_discounts where user_id = p_user;
  v_personal := coalesce(v_personal, 0);

  if nullif(trim(p_code), '') is not null then
    select * into c from public.promo_codes where code = upper(trim(p_code));
    if c.id is null or not c.is_active then
      v_code_error := 'not_found';
    elsif c.expires_at is not null and c.expires_at <= now() then
      v_code_error := 'expired';
    elsif c.plan_type is not null and c.plan_type <> p_plan then
      v_code_error := 'other_pass';
    elsif exists (
      select 1 from public.pass_orders
      where promo_code_id = c.id and user_id = p_user and status <> 'pending'
    ) then
      v_code_error := 'already_used';
    elsif c.max_uses is not null then
      -- Unfinished checkouts hold their use for an hour
      select count(*) into v_uses from public.pass_orders
      where promo_code_id = c.id
        and (status <> 'pending'
          or (user_id <> p_user and created_at > now() - interval '1 hour'));
      if v_uses >= c.max_uses then
        v_code_error := 'used_up';
      end if;
    end if;
  end if;

  v_percent := v_personal;
  if c.id is not null and v_code_error is null and c.percent_off > v_personal then
    v_percent := c.percent_off;
  end if;

  return jsonb_build_object(
    'plan_type', p_plan,
    'on_sale', v_on_sale,
    'list_price_ars', v_list,
    'percent_off', v_percent,
    'amount_ars', case when v_percent = 100 then 0
      else greatest(1, round(v_list * (100 - v_percent) / 100)) end,
    'promo_code_id', case when c.id is not null and v_code_error is null
      and c.percent_off > v_personal then c.id end,
    'code_plan_type', case when v_code_error in ('other_pass') or v_code_error is null then c.plan_type end,
    'code_error', v_code_error
  );
end;
$$;

-- Called by the server after Mercado Pago confirms the payment. Safe to repeat.
create or replace function public.complete_pass_order(p_order uuid, p_provider_order_id text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.pass_orders;
begin
  select * into o from public.pass_orders where id = p_order for update;
  if o.id is null then return 'unknown'; end if;
  if o.status <> 'pending' then return o.status; end if;

  update public.pass_orders
  set status = 'paid', paid_at = now(), provider_order_id = p_provider_order_id
  where id = o.id;
  perform public.grant_pass(o.user_id, o.plan_type, 'mercadopago', o.id::text);
  return 'paid';
end;
$$;

create or replace function public.refund_pass_order(p_order uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.pass_orders;
begin
  select * into o from public.pass_orders where id = p_order for update;
  if o.id is null then return 'unknown'; end if;
  if o.status = 'refunded' then return 'refunded'; end if;

  update public.pass_orders set status = 'refunded' where id = o.id;
  update public.entitlement_logs set revoked_at = now()
  where external_reference = o.id::text and revoked_at is null;
  perform public.recompute_passes(o.user_id);
  return 'refunded';
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. FUNCTIONS FOR PLAYERS
-- -----------------------------------------------------------------------------
create or replace function public.quote_pass(p_plan text, p_code text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  return public.price_pass(auth.uid(), p_plan, p_code) - 'promo_code_id';
end;
$$;

-- Starts a purchase. A 100% code finishes at once and gives the pass.
create or replace function public.create_pass_order(p_plan text, p_code text default null)
returns public.pass_orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  q jsonb;
  o public.pass_orders;
begin
  if v_user is null or coalesce(
    (select is_anonymous from auth.users where id = v_user), true
  ) then
    raise exception 'Sign in with your email first';
  end if;

  -- One at a time per person and per code, so a limited code cannot be overused
  perform 1 from public.profiles where id = v_user for update;
  perform 1 from public.promo_codes where code = upper(trim(p_code)) for update;

  if (select count(*) from public.pass_orders
      where user_id = v_user and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Too many tries. Please wait an hour.';
  end if;

  q := public.price_pass(v_user, p_plan, p_code);
  if q->>'code_error' is not null then
    raise exception 'This code cannot be used';
  end if;
  if (q->>'amount_ars')::numeric > 0 and not (q->>'on_sale')::boolean then
    raise exception 'This pass is not on sale';
  end if;

  insert into public.pass_orders (
    user_id, plan_type, list_price_ars, percent_off, amount_ars, promo_code_id
  ) values (
    v_user, p_plan, (q->>'list_price_ars')::numeric, (q->>'percent_off')::int,
    (q->>'amount_ars')::numeric, (q->>'promo_code_id')::uuid
  ) returning * into o;

  if o.amount_ars = 0 then
    update public.pass_orders set status = 'paid', paid_at = now()
    where id = o.id returning * into o;
    perform public.grant_pass(v_user, p_plan, 'promo_code', o.id::text);
  end if;
  return o;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. FUNCTIONS FOR ADMINS
-- -----------------------------------------------------------------------------
create or replace function public.admin_grant_pass(p_user uuid, p_plan text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  perform public.grant_pass(p_user, p_plan, 'admin_manual', gen_random_uuid()::text);
end;
$$;

create or replace function public.admin_revoke_passes(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update public.entitlement_logs set revoked_at = now()
  where user_id = p_user and revoked_at is null;
  perform public.recompute_passes(p_user);
end;
$$;

-- Emails stay out of profiles, because party members can read each other's profile.
create or replace function public.admin_find_people(p_query text default '')
returns table (
  id uuid, username text, avatar_url text, email text, is_anonymous boolean,
  ad_free_until timestamptz, active_plan_type text, percent_off int
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
    select p.id, p.username, p.avatar_url, u.email::text, p.is_anonymous,
           p.ad_free_until, p.active_plan_type, d.percent_off
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.user_discounts d on d.user_id = p.id
    where coalesce(trim(p_query), '') = ''
       or strpos(lower(coalesce(u.email, '')), lower(trim(p_query))) > 0
       or strpos(lower(p.username), lower(trim(p_query))) > 0
    order by p.is_anonymous, p.created_at desc
    limit 50;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. WHO MAY CALL WHAT
-- -----------------------------------------------------------------------------
revoke execute on function
  public.sync_profile_account_state(),
  public.recompute_passes(uuid),
  public.grant_pass(uuid, text, text, text),
  public.price_pass(uuid, text, text),
  public.complete_pass_order(uuid, text),
  public.refund_pass_order(uuid),
  public.quote_pass(text, text),
  public.create_pass_order(text, text),
  public.admin_grant_pass(uuid, text),
  public.admin_revoke_passes(uuid),
  public.admin_find_people(text)
from public, anon, authenticated;

grant execute on function
  public.quote_pass(text, text),
  public.create_pass_order(text, text),
  public.admin_grant_pass(uuid, text),
  public.admin_revoke_passes(uuid),
  public.admin_find_people(text)
to authenticated;

grant execute on function
  public.complete_pass_order(uuid, text),
  public.refund_pass_order(uuid)
to service_role;
