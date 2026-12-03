-- Referral trust rules.
-- 1. Status "expired": accepted but not posted within 48 hours (seeker refunded).
-- 2. One accepted referral per seeker per company (enforced by the database, so races cannot bypass it).
-- 3. Atomic credit changes, so concurrent requests cannot overdraw or lose an update.

alter table public.referral_requests drop constraint if exists referral_requests_status_check;
alter table public.referral_requests
  add constraint referral_requests_status_check
  check (status in ('requested', 'declined', 'accepted', 'referral_posted', 'completed', 'expired'));

create unique index if not exists referral_one_active_per_company
  on public.referral_requests (seeker_id, lower(trim(company)))
  where status in ('accepted', 'referral_posted', 'completed');

-- Spends credits only if the balance covers it. Returns the new balance, or null if not enough.
create or replace function public.spend_wallet_credits(p_user_id uuid, p_amount integer)
returns integer
language plpgsql
security definer
as $$
declare
  new_balance integer;
begin
  update public.users
     set wallet = wallet - p_amount
   where id = p_user_id and wallet >= p_amount
  returning wallet into new_balance;
  return new_balance;
end;
$$;

-- Adds credits atomically. Returns the new balance.
create or replace function public.add_wallet_credits(p_user_id uuid, p_amount integer)
returns integer
language plpgsql
security definer
as $$
declare
  new_balance integer;
begin
  update public.users
     set wallet = wallet + p_amount
   where id = p_user_id
  returning wallet into new_balance;
  return new_balance;
end;
$$;

revoke all on function public.spend_wallet_credits(uuid, integer) from public, anon, authenticated;
revoke all on function public.add_wallet_credits(uuid, integer) from public, anon, authenticated;
