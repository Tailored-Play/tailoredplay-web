-- =============================================================================
-- TailoredPlay — Sale prices for passes
-- Migration: 009_pass_sales.sql
-- =============================================================================

alter table public.monetization_settings
  -- Empty when the pass is not on sale
  add column if not exists party_pass_sale_price_ars numeric(12, 2) null,
  add column if not exists pro_monthly_sale_price_ars numeric(12, 2) null,
  add column if not exists lifetime_sale_price_ars numeric(12, 2) null;
alter table public.monetization_settings drop constraint if exists monetization_sale_prices_check;
alter table public.monetization_settings add constraint monetization_sale_prices_check check (
  (party_pass_sale_price_ars is null or (party_pass_sale_price_ars >= 1 and party_pass_sale_price_ars < party_pass_price_ars))
  and (pro_monthly_sale_price_ars is null or (pro_monthly_sale_price_ars >= 1 and pro_monthly_sale_price_ars < pro_monthly_price_ars))
  and (lifetime_sale_price_ars is null or (lifetime_sale_price_ars >= 1 and lifetime_sale_price_ars < lifetime_price_ars))
);

-- The lowest price applies: a sale, a code and a personal discount do not add up.
-- `on_sale` means that people can buy the pass, `sale_price_ars` that it costs less now.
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
begin
  select * into s from public.monetization_settings where id = 1;
  case p_plan
    when 'party_pass_24h' then v_list := s.party_pass_price_ars; v_on_sale := s.plan_party_pass_enabled; v_sale := s.party_pass_sale_price_ars;
    when 'pro_monthly' then v_list := s.pro_monthly_price_ars; v_on_sale := s.plan_pro_monthly_enabled; v_sale := s.pro_monthly_sale_price_ars;
    when 'lifetime' then v_list := s.lifetime_price_ars; v_on_sale := s.plan_lifetime_enabled; v_sale := s.lifetime_sale_price_ars;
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

  v_amount := case when v_percent = 100 then 0
    else greatest(1, round(v_list * (100 - v_percent) / 100)) end;
  if v_sale is not null and v_sale <= v_amount then
    v_amount := v_sale;
    v_percent := floor((v_list - v_sale) * 100 / v_list);
    -- The code stays unused
    if v_code_error is null then c.id := null; end if;
  end if;

  return jsonb_build_object(
    'plan_type', p_plan,
    'on_sale', v_on_sale,
    'list_price_ars', v_list,
    'sale_price_ars', v_sale,
    'percent_off', v_percent,
    'amount_ars', v_amount,
    'promo_code_id', case when c.id is not null and v_code_error is null
      and c.percent_off > v_personal then c.id end,
    -- False when a code works but another discount is at least as good
    'code_applies', c.id is not null and v_code_error is null and c.percent_off > v_personal,
    'code_plan_type', case when v_code_error in ('other_pass') or v_code_error is null then c.plan_type end,
    'code_error', v_code_error
  );
end;
$$;
