-- Referral rewards, as decided on 22 December 2026.
--
-- Sellers: whoever referred a seller earns N1,000 when that seller has their
-- first order delivered. Before this, the N5,000 reward was paid when an
-- admin switched a referred seller's store on, but every account is switched
-- on at sign-up, so no referral had earned anything since July. The award
-- now happens here, in the database, whoever marks the order delivered;
-- admin-action no longer awards anything. One reward per referred seller
-- (the existing unique referrer/referred pair), so the three N5,000 rewards
-- from July are not paid twice.
--
-- Buyers: a buyer who comes through a referral link gets N500 off their
-- first order (bogo-promo works it out at checkout; BUYSELL pays for it, so
-- sellers and the courier are paid in full). This adds the column that
-- records it on the order, and a rule that a buyer has at most one such
-- order that is not cancelled.
--
-- Also:
--   - buysell_my_referral_signups(): how many people signed up with the
--     caller's link, for the referral page (it showed a made-up click count).
--   - Signed-in users could add any referral earning, with any amount, for
--     anyone, themselves included. Earnings are only created by the server,
--     so that permission is removed.
--
-- Running this again changes nothing.

alter table public.orders
  add column if not exists referral_discount_amount numeric not null default 0;

create unique index if not exists orders_one_referral_discount_per_buyer
  on public.orders (buyer_id)
  where referral_discount_amount > 0 and status <> 'cancelled';

-- Seller first-sale referral reward.
create or replace function public.buysell_award_seller_first_sale_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  seller record;
  referrer uuid;
begin
  for seller in
    select p.id, p.name, p.email, nullif(trim(p.referred_by), '') as code
      from public.profiles p
     where p.id in (
       select a.seller_id from public.order_seller_allocations a
        where a.order_id = new.id and a.seller_id is not null
       union
       select new.seller_id where new.seller_id is not null
     )
  loop
    continue when seller.code is null;
    select r.id into referrer
      from public.profiles r
     where r.referral_code = seller.code or r.id::text = seller.code
     limit 1;
    continue when referrer is null or referrer = seller.id;
    insert into public.referrals (referrer_id, referred_id, referred_name, referred_email, source, amount, paid)
    values (referrer, seller.id, coalesce(seller.name, 'New seller'), coalesce(seller.email, ''), 'seller_first_sale', 1000, false)
    on conflict (referrer_id, referred_id) do nothing;
  end loop;
  return new;
exception when others then
  -- A reward must never stop an order being marked delivered.
  raise warning 'Referral reward for order % failed: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.buysell_award_seller_first_sale_referral() from public, anon, authenticated;

drop trigger if exists buysell_award_seller_first_sale_referral on public.orders;
create trigger buysell_award_seller_first_sale_referral
  after update of status on public.orders
  for each row
  when (new.status = 'delivered' and old.status is distinct from 'delivered')
  execute function public.buysell_award_seller_first_sale_referral();

-- Sign-ups through the caller's referral link.
create or replace function public.buysell_my_referral_signups()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
    from public.profiles p
    join public.profiles me on me.id = auth.uid()
   where p.id <> me.id
     and nullif(trim(p.referred_by), '') is not null
     and (p.referred_by = me.referral_code or p.referred_by = me.id::text);
$$;

revoke all on function public.buysell_my_referral_signups() from public, anon;
grant execute on function public.buysell_my_referral_signups() to authenticated;

-- Only the server (service role) and admins create referral earnings.
drop policy if exists "Authenticated users can insert referrals" on public.referrals;
