-- STEP 2. Run only after reading the result of step 1.
-- Removes every salon, booking and user except the super admin. All or nothing: if anything
-- fails, nothing changes. A private copy of what was there is kept in "dallty_backup".
begin;

do $$
declare t record; n bigint;
begin
  if not exists (
    select 1 from auth.users u join public.user_roles r on r.user_id = u.id where r.role = 'super_admin'
  ) then
    raise exception 'No super admin found. Nothing was changed.';
  end if;

  -- Never overwrite an earlier copy: this stops a second run.
  create schema dallty_backup;
  revoke all on schema dallty_backup from public, anon, authenticated;
  create table dallty_backup.auth_users as select * from auth.users;
  create table dallty_backup.auth_identities as select * from auth.identities;
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('select count(*) from (select 1 from public.%I limit 1) x', t.tablename) into n;
    if n > 0 then
      execute format('create table dallty_backup.%I as select * from public.%I', t.tablename, t.tablename);
    end if;
  end loop;
end $$;

-- Listed one by one and without CASCADE: if something unexpected points here, it stops.
truncate
  public.booking_confirmation_calls, public.booking_items, public.booking_status_history,
  public.reviews, public.review_reports, public.waitlist_entries, public.temporary_blocks,
  public.staff_payout_items, public.staff_payouts, public.staff_payout_rules,
  public.refunds, public.ledger_transactions, public.payment_intents, public.payments,
  public.subscription_events, public.subscription_payments, public.business_subscriptions,
  public.notification_deliveries, public.notification_outbox, public.notifications,
  public.affiliate_referrals, public.business_referrals, public.business_slug_redirects,
  public.staff_join_requests, public.favorites, public.recently_viewed,
  public.device_tokens, public.idempotency_keys, public.auth_otp_codes,
  public.auth_login_attempts, public.rate_limit_hits, public.bookings;

-- Takes their services, team, hours, photos and memberships with them.
delete from public.businesses;

delete from auth.users u
where not exists (
  select 1 from public.user_roles r where r.user_id = u.id and r.role = 'super_admin'
);

commit;

select 'salons left' as what, count(*) from public.businesses
union all select 'professionals left', count(*) from public.staff
union all select 'bookings left', count(*) from public.bookings
union all select 'users left (only super admin)', count(*) from auth.users;
