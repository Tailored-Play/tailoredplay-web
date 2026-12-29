-- =============================================================================
-- TailoredPlay — Safe Realtime channel RLS + Inactive party retention & cleanup
-- Migration: 010_chat_and_party_cleanup.sql
--
-- 1. Hardens realtime.messages policies so non-UUID topics never fail casting
--    and admins can join any party channel.
-- 2. Tracks `parties.last_activity_at` across party updates, joins, chat, and
--    scores.
-- 3. Deletes inactive parties after 1 month, or after 2 months when hosted by
--    a monthly/lifetime payer or frequent payer (3+ paid orders/grants).
-- 4. Schedules daily cleanup via pg_cron when available.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. HARDENED PRIVATE REALTIME CHANNEL POLICIES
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
          case
            when topic ~ '^party:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then public.is_party_member(substring(topic from 7)::uuid) or public.is_admin()
            else false
          end
        )
    $p1$;

    execute $p2$
      create policy "Party members can write party realtime channel"
        on realtime.messages for insert to authenticated
        with check (
          case
            when topic ~ '^party:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              then public.is_party_member(substring(topic from 7)::uuid) or public.is_admin()
            else false
          end
        )
    $p2$;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1b. CHAT MESSAGE LENGTH GUARD (matches UI maxLength=500)
-- -----------------------------------------------------------------------------
alter table public.party_messages
  drop constraint if exists party_messages_content_length_check;
alter table public.party_messages
  add constraint party_messages_content_length_check
  check (length(trim(content)) between 1 and 500) not valid;

-- -----------------------------------------------------------------------------
-- 2. TRACK PARTY ACTIVITY (last_activity_at)
-- -----------------------------------------------------------------------------
alter table public.parties
  add column if not exists last_activity_at timestamptz not null default now();

-- Backfill existing parties with the most recent recorded activity
update public.parties p
set last_activity_at = greatest(
  p.created_at,
  coalesce(p.timer_started_at, p.created_at),
  coalesce((select max(m.created_at) from public.party_messages m where m.party_id = p.id), p.created_at),
  coalesce((select max(s.recorded_at) from public.scores s where s.party_id = p.id), p.created_at),
  coalesce((select max(pm.joined_at) from public.party_members pm where pm.party_id = p.id), p.created_at)
);

create index if not exists idx_parties_last_activity
  on public.parties (last_activity_at);

create or replace function public.bump_party_last_activity_on_update()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.last_activity_at is not distinct from old.last_activity_at then
    new.last_activity_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_parties_bump_last_activity on public.parties;
create trigger trg_parties_bump_last_activity
  before update on public.parties
  for each row execute procedure public.bump_party_last_activity_on_update();

create or replace function public.touch_party_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.parties
  set last_activity_at = now()
  where id = new.party_id;
  return new;
end;
$$;

revoke execute on function public.touch_party_activity() from public, anon, authenticated;

drop trigger if exists trg_party_members_touch_activity on public.party_members;
create trigger trg_party_members_touch_activity
  after insert or update on public.party_members
  for each row execute procedure public.touch_party_activity();

drop trigger if exists trg_party_messages_touch_activity on public.party_messages;
create trigger trg_party_messages_touch_activity
  after insert on public.party_messages
  for each row execute procedure public.touch_party_activity();

drop trigger if exists trg_scores_touch_activity on public.scores;
create trigger trg_scores_touch_activity
  after insert or update on public.scores
  for each row execute procedure public.touch_party_activity();

-- -----------------------------------------------------------------------------
-- 3. EXTENDED RETENTION CHECK & INACTIVE PARTY CLEANUP
-- Standard retention: 1 month of inactivity.
-- Extended retention (2 months): hosts who are monthly/lifetime payers or
-- frequent payers (3+ paid pass orders or 3+ non-revoked paid entitlements).
-- -----------------------------------------------------------------------------
create or replace function public.is_extended_retention_host(p_host_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select
    -- Currently holds a monthly or lifetime plan
    exists (
      select 1 from public.profiles pr
      where pr.id = p_host_id
        and pr.active_plan_type in ('pro_monthly', 'lifetime')
        and (pr.ad_free_until is null or pr.ad_free_until > now())
    )
    -- Or has a non-revoked monthly/lifetime entitlement
    or exists (
      select 1 from public.entitlement_logs el
      where el.user_id = p_host_id
        and el.revoked_at is null
        and el.plan_type in ('pro_monthly', 'lifetime')
    )
    -- Or has a paid monthly/lifetime order
    or exists (
      select 1 from public.pass_orders po
      where po.user_id = p_host_id
        and po.status = 'paid'
        and po.plan_type in ('pro_monthly', 'lifetime')
    )
    -- Or is a frequent payer: 3+ paid pass orders
    or (
      select count(*) from public.pass_orders po
      where po.user_id = p_host_id
        and po.status = 'paid'
        and po.amount_ars > 0
    ) >= 3
    -- Or 3+ non-revoked Mercado Pago entitlements
    or (
      select count(*) from public.entitlement_logs el
      where el.user_id = p_host_id
        and el.revoked_at is null
        and el.provider = 'mercadopago'
    ) >= 3;
$$;

create or replace function public.cleanup_inactive_parties()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int;
begin
  with deleted as (
    delete from public.parties p
    where p.last_activity_at < now() - case
      when public.is_extended_retention_host(p.host_id) then interval '2 months'
      else interval '1 month'
    end
    returning p.id
  )
  select count(*) into v_deleted from deleted;
  return v_deleted;
end;
$$;

create or replace function public.admin_cleanup_inactive_parties()
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only';
  end if;
  return public.cleanup_inactive_parties();
end;
$$;

revoke execute on function
  public.is_extended_retention_host(uuid),
  public.cleanup_inactive_parties(),
  public.admin_cleanup_inactive_parties()
from public, anon, authenticated;

grant execute on function public.cleanup_inactive_parties() to service_role;
grant execute on function public.admin_cleanup_inactive_parties() to authenticated;

-- -----------------------------------------------------------------------------
-- 4. DAILY SCHEDULED CLEANUP (pg_cron, when available in Supabase)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'cron' and p.proname = 'schedule'
  ) then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'tailoredplay-cleanup-inactive-parties';

    perform cron.schedule(
      'tailoredplay-cleanup-inactive-parties',
      '0 4 * * *',
      'select public.cleanup_inactive_parties();'
    );
  end if;
end $$;
