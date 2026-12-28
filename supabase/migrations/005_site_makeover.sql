-- =============================================================================
-- TailoredPlay — Passes that start when the host says so, cancellation requests,
-- and richer game pages
-- Migration: 005_site_makeover.sql
-- A bought pass waits until its owner starts it. Until then it can be returned.
-- Once started it is a used service (Disposición 954/2025, art. 3 b).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. GAMES: everything a game page needs, so a new game needs no code
-- -----------------------------------------------------------------------------
alter table public.games
  add column if not exists tagline text not null default '',
  add column if not exists how_to_play text not null default '',
  add column if not exists accent_color text not null default '#2f6bff',
  add column if not exists screenshots text[] not null default '{}',
  add column if not exists translations jsonb not null default '{}'::jsonb,
  add column if not exists coming_soon boolean not null default false,
  add column if not exists sort_order int not null default 100;
alter table public.games drop constraint if exists games_accent_color_check;
alter table public.games add constraint games_accent_color_check
  check (accent_color ~ '^#[0-9a-fA-F]{6}$');

update public.games set
  tagline = 'One air supply, one vault, too much treasure.',
  description = 'Dive together, grab relics and get back to the submarine before the shared air runs out. Every relic you carry makes the way back harder.',
  how_to_play = E'Play a card to choose how deep you dive.\nGrab the relic on your ledge, or leave it.\nEverything you carry uses more of the shared air.\nGet back to the submarine before the air runs out to keep your relics.',
  accent_color = '#ff5c7a',
  thumbnail_url = '/art/abyssal-relics-cover.webp',
  screenshots = array['/art/abyssal-relics-1.webp', '/art/abyssal-relics-2.webp', '/art/abyssal-relics-3.webp'],
  sort_order = 10,
  translations = jsonb_build_object('es', jsonb_build_object(
    'tagline', 'Un solo tanque de aire, una bóveda y demasiados tesoros.',
    'description', 'Buceen juntos, agarren reliquias y vuelvan al submarino antes de que se acabe el aire compartido. Cada reliquia que cargás hace más difícil la vuelta.',
    'how_to_play', E'Jugá una carta para elegir cuánto bajás.\nAgarrá la reliquia de tu cornisa o dejala.\nTodo lo que cargás gasta más aire del grupo.\nVolvé al submarino antes de que se acabe el aire para quedarte con tus reliquias.'))
where slug = 'abyssal-relics' and tagline = '';

-- -----------------------------------------------------------------------------
-- 2. PASSES WAIT UNTIL THEY ARE STARTED
-- -----------------------------------------------------------------------------
alter table public.pass_orders add column if not exists started_at timestamptz null;
-- Before this update a paid pass started at once
update public.pass_orders set started_at = coalesce(paid_at, created_at)
where status = 'paid' and started_at is null;

alter table public.pass_orders drop constraint if exists pass_orders_status_check;
alter table public.pass_orders add constraint pass_orders_status_check
  check (status in ('pending', 'paid', 'refund_requested', 'refunded'));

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
  return 'paid';
end;
$$;

-- Starts a purchase. A 100% code finishes at once; the pass then waits too.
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
    user_id, plan_type, list_price_ars, percent_off, amount_ars, promo_code_id, status, paid_at
  ) values (
    v_user, p_plan, (q->>'list_price_ars')::numeric, (q->>'percent_off')::int,
    (q->>'amount_ars')::numeric, (q->>'promo_code_id')::uuid,
    case when (q->>'amount_ars')::numeric = 0 then 'paid' else 'pending' end,
    case when (q->>'amount_ars')::numeric = 0 then now() end
  ) returning * into o;
  return o;
end;
$$;

-- The owner starts a waiting pass. From here on it counts as used.
create or replace function public.start_pass(p_order uuid)
returns public.pass_orders
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.pass_orders;
begin
  select * into o from public.pass_orders
  where id = p_order and user_id = auth.uid() for update;
  if o.id is null then raise exception 'Unknown pass'; end if;
  if o.started_at is not null then return o; end if;
  if o.status <> 'paid' then raise exception 'This pass cannot be started'; end if;

  update public.pass_orders set started_at = now() where id = o.id returning * into o;
  perform public.grant_pass(
    o.user_id, o.plan_type,
    case when o.amount_ars = 0 then 'promo_code' else 'mercadopago' end,
    o.id::text
  );
  return o;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. CANCELLATION REQUESTS (Botón de arrepentimiento, Botón de baja de servicio)
-- -----------------------------------------------------------------------------
create table if not exists public.cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  kind text not null check (kind in ('withdrawal', 'service_end')),
  email text not null check (length(email) between 3 and 254),
  order_id uuid null references public.pass_orders(id) on delete set null,
  message text not null default '' check (length(message) <= 2000),
  user_id uuid null references public.profiles(id) on delete set null,
  status text not null default 'new' check (status in ('new', 'done', 'refused')),
  answer text not null default '' check (length(answer) <= 2000),
  created_at timestamptz not null default now(),
  answered_at timestamptz null
);
create index if not exists idx_cancellation_requests_open
  on public.cancellation_requests(status, created_at desc);
create index if not exists idx_cancellation_requests_user on public.cancellation_requests(user_id);
create index if not exists idx_cancellation_requests_order on public.cancellation_requests(order_id);

alter table public.cancellation_requests enable row level security;
drop policy if exists "People see their own requests, admins see all" on public.cancellation_requests;
create policy "People see their own requests, admins see all"
  on public.cancellation_requests for select
  using (auth.uid() = user_id or public.is_admin());

create or replace function public.new_request_code()
returns text
language sql
volatile
set search_path = public
as $$
  select 'TP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
$$;

-- Open to everyone, without an account, as the law asks.
create or replace function public.submit_cancellation(
  p_kind text, p_email text, p_message text default ''
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := public.new_request_code();
begin
  if p_kind not in ('withdrawal', 'service_end') then raise exception 'Unknown request'; end if;
  if trim(coalesce(p_email, '')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Check the email address';
  end if;
  if (select count(*) from public.cancellation_requests
      where created_at > now() - interval '1 hour'
        and (lower(email) = lower(trim(p_email)) or user_id = auth.uid())) >= 5 then
    raise exception 'Too many requests. Please wait an hour.';
  end if;
  insert into public.cancellation_requests (code, kind, email, message, user_id)
  values (v_code, p_kind, trim(p_email), left(coalesce(p_message, ''), 2000), auth.uid());
  return v_code;
end;
$$;

-- One click for a signed-in buyer: a paid pass that was never started.
-- The right lasts 10 days and moves to the next business day, so 14 days covers it.
create or replace function public.withdraw_pass(p_order uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.pass_orders;
  v_code text;
begin
  select * into o from public.pass_orders
  where id = p_order and user_id = auth.uid() for update;
  if o.id is null then raise exception 'Unknown pass'; end if;
  if o.status = 'refund_requested' then
    select code into v_code from public.cancellation_requests
    where order_id = o.id order by created_at limit 1;
    return v_code;
  end if;
  if o.status <> 'paid' or o.amount_ars = 0 then raise exception 'This pass cannot be returned'; end if;
  if o.started_at is not null then raise exception 'This pass was already started'; end if;
  if o.paid_at < now() - interval '14 days' then raise exception 'The time to return this pass is over'; end if;

  v_code := public.new_request_code();
  update public.pass_orders set status = 'refund_requested' where id = o.id;
  insert into public.cancellation_requests (code, kind, email, order_id, user_id)
  values (v_code, 'withdrawal', (select email from auth.users where id = o.user_id), o.id, o.user_id);
  return v_code;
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
  update public.cancellation_requests set status = 'done', answered_at = now()
  where order_id = o.id and status = 'new';
  perform public.recompute_passes(o.user_id);
  return 'refunded';
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. FUNCTIONS FOR ADMINS
-- -----------------------------------------------------------------------------
create or replace function public.admin_list_orders()
returns table (
  id uuid, email text, username text, plan_type text, amount_ars numeric, percent_off int,
  status text, created_at timestamptz, paid_at timestamptz, started_at timestamptz
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
    select o.id, u.email::text, p.username, o.plan_type, o.amount_ars, o.percent_off,
           o.status, o.created_at, o.paid_at, o.started_at
    from public.pass_orders o
    join public.profiles p on p.id = o.user_id
    join auth.users u on u.id = o.user_id
    where o.status <> 'pending'
    order by o.created_at desc
    limit 200;
end;
$$;

create or replace function public.admin_answer_request(p_id uuid, p_status text, p_answer text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_status not in ('done', 'refused') then raise exception 'Unknown status'; end if;
  update public.cancellation_requests
  set status = p_status, answer = left(coalesce(p_answer, ''), 2000), answered_at = now()
  where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. WHO MAY CALL WHAT
-- -----------------------------------------------------------------------------
revoke execute on function
  public.start_pass(uuid),
  public.new_request_code(),
  public.submit_cancellation(text, text, text),
  public.withdraw_pass(uuid),
  public.admin_list_orders(),
  public.admin_answer_request(uuid, text, text)
from public, anon, authenticated;

grant execute on function
  public.start_pass(uuid),
  public.withdraw_pass(uuid),
  public.admin_list_orders(),
  public.admin_answer_request(uuid, text, text)
to authenticated;

grant execute on function public.submit_cancellation(text, text, text) to anon, authenticated;
