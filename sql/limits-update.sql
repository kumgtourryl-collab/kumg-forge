-- ============================================================
-- KUMG Forge: limits release (Free / Pro / Ultra)
-- ============================================================
-- Paste this WHOLE file into Supabase -> SQL Editor and press Run.
-- Safe to run more than once. It already contains the earlier "KUMG Run"
-- migration, so you do not need to run that one first.
-- It never deletes your users' data.

-- 1) Plans: free, pro, ultra ("studio" is the old name for ultra and still works)
alter table profiles drop constraint if exists profiles_plan_check;
alter table profiles add constraint profiles_plan_check
  check (plan in ('free','pro','studio','ultra'));

-- 2) Log of server code runs (Java, Swift, Visual Basic). It never stores the code.
create table if not exists code_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  language text not null,
  status text default 'started',
  ms int,
  created_at timestamptz default now()
);
create index if not exists code_runs_user_time on code_runs (user_id, created_at desc);
create index if not exists code_runs_time on code_runs (created_at desc);

alter table code_runs enable row level security;
drop policy if exists "own code runs read" on code_runs;
create policy "own code runs read" on code_runs for select using (auth.uid() = user_id);
drop policy if exists "admin read all code runs" on code_runs;
create policy "admin read all code runs" on code_runs for select using (public.is_admin());

-- 3) Lock: a signed-in user cannot change their own plan or admin flag from the browser.
--    The server, the SQL Editor and your admin account still can.
create or replace function public.protect_profile_columns()
returns trigger language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not coalesce(public.is_admin(), false) then
    new.plan := old.plan;
    new.is_admin := old.is_admin;
  end if;
  return new;
end;
$$;
drop trigger if exists protect_profile_columns on profiles;
create trigger protect_profile_columns
before update on profiles
for each row execute procedure public.protect_profile_columns();

-- 4) Lock: a signed-in user cannot edit their own wallet balance from the browser.
create or replace function public.protect_wallet_columns()
returns trigger language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not coalesce(public.is_admin(), false) then
    if tg_op = 'INSERT' then
      new.balance_cents := 0;
      new.lifetime_cents := 0;
    else
      new.balance_cents := old.balance_cents;
      new.lifetime_cents := old.lifetime_cents;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists protect_wallet_columns on wallets;
create trigger protect_wallet_columns
before insert or update on wallets
for each row execute procedure public.protect_wallet_columns();

-- 5) Payments remember which plan they are for (Pro or Ultra)
alter table manual_payments add column if not exists plan text not null default 'pro';
alter table manual_payments drop constraint if exists manual_payments_plan_check;
alter table manual_payments add constraint manual_payments_plan_check check (plan in ('pro','ultra'));
alter table payments add column if not exists plan text default 'pro';

-- 6) Redeeming Pro from the wallet: do not let Ultra (or Pro) users spend money on it again
create or replace function public.redeem_pro(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare v_balance int; v_plan text; v_cost int := 500;
begin
  select w.balance_cents, p.plan into v_balance, v_plan
  from wallets w join profiles p on p.id = w.user_id where w.user_id = p_user_id;

  if v_balance is null then return jsonb_build_object('ok', false, 'reason', 'no_wallet'); end if;
  if v_plan in ('pro', 'ultra', 'studio') then return jsonb_build_object('ok', false, 'reason', 'already_pro'); end if;
  if v_balance < v_cost then return jsonb_build_object('ok', false, 'reason', 'insufficient', 'balance', v_balance, 'needed', v_cost); end if;

  update wallets set balance_cents = balance_cents - v_cost, updated_at = now() where user_id = p_user_id;
  update profiles set plan = 'pro' where id = p_user_id;
  insert into redemptions (user_id, kind, amount_cents, status, reviewed_at)
  values (p_user_id, 'pro', v_cost, 'approved', now());

  return jsonb_build_object('ok', true, 'cost', v_cost);
end;
$$;

-- 7) AI daily money brake: one row per UTC day, in micro-dollars (1 = $0.000001).
--    Only your server (service key) can read or write it.
create table if not exists ai_spend (
  day date primary key,
  micro bigint not null default 0
);
alter table ai_spend enable row level security;

create or replace function public.ai_spend_add(p_day date, p_micro bigint)
returns bigint language plpgsql security definer set search_path = public
as $$
declare v_total bigint;
begin
  insert into ai_spend (day, micro) values (p_day, greatest(p_micro, 0))
  on conflict (day) do update set micro = ai_spend.micro + excluded.micro
  returning micro into v_total;
  return v_total;
end;
$$;
revoke all on function public.ai_spend_add(date, bigint) from public, anon, authenticated;
grant execute on function public.ai_spend_add(date, bigint) to service_role;

-- 8) Free plan limits enforced in the database too (1 shop, 5 products per shop)
create or replace function public.enforce_free_shop_limit()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_plan text; v_count int;
begin
  select plan into v_plan from profiles where id = new.owner;
  if coalesce(v_plan, 'free') = 'free' then
    select count(*) into v_count from shops where owner = new.owner;
    if v_count >= 1 then
      raise exception 'Free plan allows 1 shop. Upgrade to Pro for unlimited shops.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_free_shop_limit on shops;
create trigger enforce_free_shop_limit
before insert on shops
for each row execute procedure public.enforce_free_shop_limit();

create or replace function public.enforce_free_product_limit()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_owner uuid; v_plan text; v_count int;
begin
  select owner into v_owner from shops where id = new.shop_id;
  select plan into v_plan from profiles where id = v_owner;
  if coalesce(v_plan, 'free') = 'free' then
    select count(*) into v_count from shop_products where shop_id = new.shop_id;
    if v_count >= 5 then
      raise exception 'Free plan allows 5 products per shop. Upgrade to Pro for unlimited products.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists enforce_free_product_limit on shop_products;
create trigger enforce_free_product_limit
before insert on shop_products
for each row execute procedure public.enforce_free_product_limit();

-- 9) Uploads: 5 MB per file in every storage bucket
update storage.buckets set file_size_limit = 5242880
where id in ('avatars', 'shop-images', 'user-media');

-- 10) Cleanup promised in the Privacy Policy: Run logs after 90 days, usage events after 12 months
create or replace function public.purge_old_logs()
returns void language sql security definer set search_path = public
as $$
  delete from code_runs where created_at < now() - interval '90 days';
  delete from events where created_at < now() - interval '12 months';
$$;
revoke all on function public.purge_old_logs() from public, anon, authenticated;
grant execute on function public.purge_old_logs() to service_role;

-- Run it every night (needs the pg_cron extension; Supabase -> Database -> Extensions -> pg_cron).
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('kumg-purge-old-logs', '30 1 * * *', 'select public.purge_old_logs()');
exception when others then
  raise notice 'pg_cron is not switched on yet. Turn it on, then run this file again so the nightly cleanup is scheduled.';
end $$;

-- To give someone a plan by hand:
--   update profiles set plan = 'ultra' where email = 'someone@example.com';
