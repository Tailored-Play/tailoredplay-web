-- =============================================================================
-- TailoredPlay — Sale prices for passes
-- Migration: 009_pass_sales.sql
-- =============================================================================

-- A pass without a sale price has no sale. A sale runs from its first day to the end of
-- its last day, in Argentina's time. Ley 24.240, article 7, asks offers for both dates.
alter table public.monetization_settings
  add column if not exists party_pass_sale_price_ars numeric(12, 2) null,
  add column if not exists party_pass_sale_starts_on date null,
  add column if not exists party_pass_sale_ends_on date null,
  add column if not exists party_pass_sale_shows_percent boolean not null default true,
  add column if not exists pro_monthly_sale_price_ars numeric(12, 2) null,
  add column if not exists pro_monthly_sale_starts_on date null,
  add column if not exists pro_monthly_sale_ends_on date null,
  add column if not exists pro_monthly_sale_shows_percent boolean not null default true,
  add column if not exists lifetime_sale_price_ars numeric(12, 2) null,
  add column if not exists lifetime_sale_starts_on date null,
  add column if not exists lifetime_sale_ends_on date null,
  add column if not exists lifetime_sale_shows_percent boolean not null default true;
alter table public.monetization_settings drop constraint if exists monetization_sales_check;
alter table public.monetization_settings add constraint monetization_sales_check check (
  (party_pass_sale_price_ars is null or coalesce(
    party_pass_sale_price_ars >= 1 and party_pass_sale_price_ars < party_pass_price_ars
    and party_pass_sale_starts_on <= party_pass_sale_ends_on, false))
  and (pro_monthly_sale_price_ars is null or coalesce(
    pro_monthly_sale_price_ars >= 1 and pro_monthly_sale_price_ars < pro_monthly_price_ars
    and pro_monthly_sale_starts_on <= pro_monthly_sale_ends_on, false))
  and (lifetime_sale_price_ars is null or coalesce(
    lifetime_sale_price_ars >= 1 and lifetime_sale_price_ars < lifetime_price_ars
    and lifetime_sale_starts_on <= lifetime_sale_ends_on, false))
);

-- Whether the code also lowers a sale price, instead of the normal one only
alter table public.promo_codes add column if not exists stacks_with_sale boolean not null default false;

-- The lowest price applies: the sale, the personal discount, or the code. They only add up
-- for a code that says so, on top of a sale. `on_sale` means that people can buy the pass.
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
  v_sale numeric;
  v_amount numeric;
  v_on_sale boolean;
  v_personal int;
  v_percent int;
  v_code_error text;
  v_uses int;
  v_code_percent int := 0;
  v_code_applies boolean;
  v_sale_applies boolean := false;
  v_today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  select * into s from public.monetization_settings where id = 1;
  case p_plan
    when 'party_pass_24h' then v_list := s.party_pass_price_ars; v_on_sale := s.plan_party_pass_enabled;
      if v_today between s.party_pass_sale_starts_on and s.party_pass_sale_ends_on then v_sale := s.party_pass_sale_price_ars; end if;
    when 'pro_monthly' then v_list := s.pro_monthly_price_ars; v_on_sale := s.plan_pro_monthly_enabled;
      if v_today between s.pro_monthly_sale_starts_on and s.pro_monthly_sale_ends_on then v_sale := s.pro_monthly_sale_price_ars; end if;
    when 'lifetime' then v_list := s.lifetime_price_ars; v_on_sale := s.plan_lifetime_enabled;
      if v_today between s.lifetime_sale_starts_on and s.lifetime_sale_ends_on then v_sale := s.lifetime_sale_price_ars; end if;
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

  if c.id is not null and v_code_error is null then
    v_code_percent := c.percent_off;
  end if;
  v_percent := greatest(v_personal, v_code_percent);
  v_code_applies := v_code_percent > v_personal;
  v_amount := case when v_percent = 100 then 0
    else greatest(1, round(v_list * (100 - v_percent) / 100)) end;

  if v_sale is not null then
    if v_code_percent > 0 and c.stacks_with_sale then
      v_sale := case when v_code_percent = 100 then 0
        else greatest(1, round(v_sale * (100 - v_code_percent) / 100)) end;
    else
      v_code_percent := 0;
    end if;
    if v_sale <= v_amount then
      v_sale_applies := true;
      v_amount := v_sale;
      v_percent := floor((v_list - v_sale) * 100 / v_list);
      v_code_applies := v_code_percent > 0;
    end if;
  end if;

  return jsonb_build_object(
    'plan_type', p_plan,
    'on_sale', v_on_sale,
    'list_price_ars', v_list,
    'sale_applies', v_sale_applies,
    'percent_off', v_percent,
    'amount_ars', v_amount,
    'promo_code_id', case when v_code_applies then c.id end,
    -- False when a code works but another discount is at least as good
    'code_applies', v_code_applies,
    'code_plan_type', case when v_code_error in ('other_pass') or v_code_error is null then c.plan_type end,
    'code_error', v_code_error
  );
end;
$$;
