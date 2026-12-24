-- 1. Plans: real prices, and a bill the salon pays online or from its balance.
-- 2. Euro prices for foreign cards.
-- 3. What Dallty holds for each salon, and one weekly payment for all of them.
-- 4. What a salon takes off a professional's pay.
-- 5. People who only play with bookings are stopped for a while.
-- Can be run more than once. Nothing existing is deleted.

-- ============================================================
-- 1. Plans
-- ============================================================
-- Only while the first, made-up prices are still there. Every salon that never paid gets a new
-- trial, also one that already ended, so nobody is blocked by a price they did not know about.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscription_plans WHERE is_provisional) THEN
    UPDATE public.subscription_plans SET
      monthly_price = 1500, yearly_price = 15000, trial_duration_days = 14, grace_period_days = 3,
      description = NULL, is_provisional = false
    WHERE plan_key = 'starter' AND is_provisional;
    UPDATE public.subscription_plans SET description = NULL, is_provisional = false
    WHERE plan_key IN ('professional', 'enterprise') AND is_provisional;
    UPDATE public.business_subscriptions s SET status = 'trialing', grace_period_ends_at = NULL,
      trial_ends_at = now() + interval '14 days', current_period_end = now() + interval '14 days'
    WHERE status IN ('trialing', 'past_due', 'expired')
      AND NOT EXISTS (SELECT 1 FROM public.subscription_payments p WHERE p.subscription_id = s.id);
    UPDATE public.businesses b SET trial_ends_at = s.trial_ends_at
    FROM public.business_subscriptions s
    WHERE s.business_id = b.id AND s.status = 'trialing';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.plan_bills (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id        uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  plan_key           text NOT NULL REFERENCES public.subscription_plans (plan_key),
  billing_interval   text NOT NULL CHECK (billing_interval IN ('monthly', 'yearly')),
  amount             numeric(10,2) NOT NULL CHECK (amount > 0),
  currency           text NOT NULL DEFAULT 'DZD' REFERENCES public.currencies (code),
  period_start       timestamptz NOT NULL,
  period_end         timestamptz NOT NULL,
  method_code        text NOT NULL CHECK (method_code IN ('balance', 'edahabia_cib', 'card')),
  charged_amount     numeric(10,2),
  charged_currency   text,
  provider_reference text,
  checkout_url       text,
  status             text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'succeeded', 'failed', 'cancelled', 'expired')),
  created_by         uuid NOT NULL REFERENCES auth.users (id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  completed_at       timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS plan_bills_one_open_idx ON public.plan_bills (business_id) WHERE status = 'created';
CREATE INDEX IF NOT EXISTS plan_bills_business_idx ON public.plan_bills (business_id, created_at);
ALTER TABLE public.plan_bills ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_bills FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.plan_bills TO service_role;

-- ============================================================
-- 2. Euro prices. The salon always gets its own price in dinars; the difference is in the fee.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.money_settings (
  id               boolean PRIMARY KEY DEFAULT true CHECK (id),
  euro_client_rate numeric(8,2) NOT NULL DEFAULT 280 CHECK (euro_client_rate > 0),
  euro_salon_rate  numeric(8,2) NOT NULL DEFAULT 270 CHECK (euro_salon_rate > 0),
  card_fee_percent numeric(5,2) NOT NULL DEFAULT 3.25 CHECK (card_fee_percent >= 0 AND card_fee_percent < 50),
  card_fee_fixed   numeric(5,2) NOT NULL DEFAULT 0.25 CHECK (card_fee_fixed >= 0),
  minimum_payout   numeric(10,2) NOT NULL DEFAULT 500 CHECK (minimum_payout >= 100),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.money_settings (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.money_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.money_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.money_settings TO service_role;

-- What the card was really charged, when it is not the price in dinars.
ALTER TABLE public.payment_intents ADD COLUMN IF NOT EXISTS charged_amount numeric(10,2);
ALTER TABLE public.payment_intents ADD COLUMN IF NOT EXISTS charged_currency text;

-- ============================================================
-- 3. The salon's money
-- ============================================================
CREATE TABLE IF NOT EXISTS public.salon_bank_accounts (
  business_id uuid PRIMARY KEY REFERENCES public.businesses (id) ON DELETE CASCADE,
  first_name  text NOT NULL,
  last_name   text NOT NULL,
  rib         text NOT NULL CHECK (rib ~ '^[0-9]{20}$'),
  phone       text NOT NULL,
  address     text NOT NULL,
  contact_ref text,
  updated_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.salon_bank_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salon_bank_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.salon_bank_accounts TO service_role;

CREATE TABLE IF NOT EXISTS public.payout_runs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  total              numeric(12,2) NOT NULL DEFAULT 0,
  status             text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'paid', 'cancelled')),
  provider_reference text,
  checkout_url       text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  paid_at            timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS payout_runs_one_open_idx ON public.payout_runs (status) WHERE status = 'waiting';
CREATE TABLE IF NOT EXISTS public.salon_payouts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id      uuid NOT NULL REFERENCES public.payout_runs (id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE RESTRICT,
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  status      text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'paid', 'cancelled')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  paid_at     timestamptz,
  UNIQUE (run_id, business_id)
);
CREATE INDEX IF NOT EXISTS salon_payouts_business_idx ON public.salon_payouts (business_id, created_at);
ALTER TABLE public.payout_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salon_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payout_runs, public.salon_payouts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payout_runs, public.salon_payouts TO service_role;

-- When the appointment was to end, written down when the client goes to pay and again once paid;
-- the later one counts. Salons can move an appointment themselves, and moving it earlier, even
-- while the client is paying, must not bring the money forward.
ALTER TABLE public.payment_intents ADD COLUMN IF NOT EXISTS service_ends_at timestamptz;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS service_ends_at timestamptz;
CREATE OR REPLACE FUNCTION public.remember_service_end() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT ends_at INTO NEW.service_ends_at FROM bookings WHERE id = NEW.booking_id;
  IF TG_TABLE_NAME = 'payments' THEN
    NEW.service_ends_at := greatest(NEW.service_ends_at,
      (SELECT max(i.service_ends_at) FROM payment_intents i WHERE i.booking_id = NEW.booking_id));
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.remember_service_end() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS payments_remember_service_end ON public.payments;
CREATE TRIGGER payments_remember_service_end BEFORE INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.remember_service_end();
DROP TRIGGER IF EXISTS payment_intents_remember_service_end ON public.payment_intents;
CREATE TRIGGER payment_intents_remember_service_end BEFORE INSERT ON public.payment_intents
FOR EACH ROW EXECUTE FUNCTION public.remember_service_end();
UPDATE public.payment_intents i SET service_ends_at = b.ends_at
FROM public.bookings b WHERE b.id = i.booking_id AND i.service_ends_at IS NULL;
UPDATE public.payments p SET service_ends_at = b.ends_at
FROM public.bookings b WHERE b.id = p.booking_id AND p.service_ends_at IS NULL;

-- A paid appointment that was cancelled is owed back to the client: nobody brings it back from a
-- browser to be paid for it.
CREATE OR REPLACE FUNCTION public.keep_paid_booking_cancelled() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'PAID_BOOKING_IS_CANCELLED';
END;
$$;
REVOKE ALL ON FUNCTION public.keep_paid_booking_cancelled() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_keep_paid_cancelled ON public.bookings;
CREATE TRIGGER bookings_keep_paid_cancelled BEFORE UPDATE OF status ON public.bookings
FOR EACH ROW
WHEN (OLD.status IN ('cancelled', 'expired') AND NEW.status IS DISTINCT FROM OLD.status
  AND OLD.payment_status IS DISTINCT FROM 'unpaid' AND auth.uid() IS NOT NULL)
EXECUTE FUNCTION public.keep_paid_booking_cancelled();

-- `ready` can be sent or spent on the plan: online payments for appointments that are over, less
-- Dallty's share and what already left. `coming` is paid too, but the appointment is ahead, and
-- the client may still have to get it back. Cash never passes through Dallty, so it is not here.
CREATE OR REPLACE FUNCTION public.salon_money(_business_id uuid)
RETURNS TABLE (ready numeric, coming numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH online AS (
    SELECT l.amount, greatest(b.ends_at, coalesce(p.service_ends_at, 'infinity')) <= now() AS over
    FROM ledger_transactions l
    JOIN bookings b ON b.id = l.booking_id
    LEFT JOIN payments p ON p.id = l.payment_id
    WHERE l.business_id = _business_id
      AND l.account_type = 'business_balance' AND l.direction = 'credit' AND l.type = 'service_revenue'
      AND b.status::text IN ('confirmed', 'completed', 'no_show')
      AND EXISTS (
        SELECT 1 FROM ledger_transactions o
        WHERE o.transaction_group_id = l.transaction_group_id AND o.type = 'online_received')
  ), gone AS (
    SELECT coalesce(sum(l.amount), 0) AS amount
    FROM ledger_transactions l
    LEFT JOIN payments p ON p.id = l.payment_id
    WHERE l.business_id = _business_id AND (
      (l.account_type = 'external_cash' AND l.direction = 'credit' AND l.type IN ('plan_from_balance', 'salon_payout'))
      OR (l.account_type = 'business_balance' AND l.direction = 'debit'
        AND (l.type = 'commission' OR (l.type = 'refund' AND p.provider IN ('stripe', 'slickpay')))))
  ), leaving AS (
    SELECT coalesce(sum(amount), 0) AS amount
    FROM salon_payouts WHERE business_id = _business_id AND status = 'waiting'
  )
  SELECT
    coalesce((SELECT sum(amount) FROM online WHERE over), 0)
      - (SELECT amount FROM gone) - (SELECT amount FROM leaving),
    coalesce((SELECT sum(amount) FROM online WHERE NOT over), 0)
$$;
REVOKE ALL ON FUNCTION public.salon_money(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.salon_money(uuid) TO service_role;

-- Everything that takes money out of a salon's balance waits its turn here.
CREATE OR REPLACE FUNCTION public.lock_salon_money() RETURNS void
LANGUAGE sql SET search_path = public AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('salon-money', 0))
$$;
REVOKE ALL ON FUNCTION public.lock_salon_money() FROM PUBLIC, anon, authenticated;

-- Once a week, everyone who is owed enough and gave a bank account. Returns the run to pay, the
-- one still waiting if there is one, or null when there is nothing to send this week.
CREATE OR REPLACE FUNCTION public.prepare_payout_run() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  run uuid;
  least_amount numeric;
BEGIN
  PERFORM lock_salon_money();
  SELECT id INTO run FROM payout_runs WHERE status = 'waiting';
  IF FOUND THEN RETURN run; END IF;
  IF EXISTS (SELECT 1 FROM payout_runs
    WHERE status = 'paid' AND created_at >= date_trunc('week', now())) THEN
    RETURN NULL;
  END IF;
  SELECT minimum_payout INTO least_amount FROM money_settings;
  INSERT INTO payout_runs DEFAULT VALUES RETURNING id INTO run;
  INSERT INTO salon_payouts (run_id, business_id, amount)
  SELECT run, a.business_id, floor(m.ready)
  FROM salon_bank_accounts a
  JOIN businesses b ON b.id = a.business_id AND b.owner_id IS NOT NULL AND b.status::text <> 'suspended'
  CROSS JOIN LATERAL salon_money(a.business_id) m
  WHERE floor(m.ready) >= least_amount;
  IF NOT FOUND THEN
    DELETE FROM payout_runs WHERE id = run;
    RETURN NULL;
  END IF;
  UPDATE payout_runs SET total = (SELECT sum(amount) FROM salon_payouts WHERE run_id = run) WHERE id = run;
  RETURN run;
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_payout_run() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_payout_run() TO service_role;

-- Called only after the payment company said the run is paid, or that it never will be.
CREATE OR REPLACE FUNCTION public.finish_payout_run(_run_id uuid, _paid boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  run payout_runs;
  one salon_payouts;
  entry_group uuid;
BEGIN
  PERFORM lock_salon_money();
  SELECT * INTO run FROM payout_runs WHERE id = _run_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF run.status <> 'waiting' THEN RETURN run.status; END IF;
  IF _paid THEN
    -- Cash that moves from Dallty's account to the salon's. What the salon earned does not change,
    -- so its balance is not touched: part of it may already be counted as its team's pay.
    FOR one IN SELECT * FROM salon_payouts WHERE run_id = run.id AND status = 'waiting' LOOP
      entry_group := gen_random_uuid();
      INSERT INTO ledger_transactions (transaction_group_id, account_type, account_ref, direction,
        amount, currency, type, business_id, reason)
      VALUES
        (entry_group, 'external_cash', one.business_id, 'debit', one.amount, 'DZD', 'salon_payout', one.business_id, 'salon_payout:' || one.id),
        (entry_group, 'external_cash', one.business_id, 'credit', one.amount, 'DZD', 'salon_payout', one.business_id, 'salon_payout:' || one.id);
    END LOOP;
  END IF;
  UPDATE salon_payouts SET status = CASE WHEN _paid THEN 'paid' ELSE 'cancelled' END,
    paid_at = CASE WHEN _paid THEN now() END WHERE run_id = run.id AND status = 'waiting';
  UPDATE payout_runs SET status = CASE WHEN _paid THEN 'paid' ELSE 'cancelled' END,
    paid_at = CASE WHEN _paid THEN now() END WHERE id = run.id;
  RETURN CASE WHEN _paid THEN 'paid' ELSE 'cancelled' END;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_payout_run(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_payout_run(uuid, boolean) TO service_role;

-- A paid plan bill, all at once: the payment, the books, the plan and its new end.
-- 'done' was already settled, 'short' means the balance is too small, 'changed' that the
-- plan moved on since the bill was made.
CREATE OR REPLACE FUNCTION public.settle_plan_bill(_bill_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  bill plan_bills;
  sub business_subscriptions;
  payment uuid;
  entry_group uuid := gen_random_uuid();
  held_group uuid := gen_random_uuid();
  starts timestamptz;
  ends timestamptz;
  kind text;
BEGIN
  PERFORM lock_salon_money();
  SELECT * INTO bill FROM plan_bills WHERE id = _bill_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF bill.status = 'succeeded' THEN RETURN 'done'; END IF;
  IF bill.method_code = 'balance' THEN
    IF bill.status <> 'created' THEN RETURN 'closed'; END IF;
    IF (SELECT ready FROM salon_money(bill.business_id)) < bill.amount THEN RETURN 'short'; END IF;
  END IF;
  SELECT * INTO sub FROM business_subscriptions WHERE business_id = bill.business_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  -- Paid late, the days start when it was paid, never in the past.
  starts := greatest(bill.period_start, now());
  ends := starts + (bill.period_end - bill.period_start);
  IF bill.period_start > now() THEN starts := bill.period_start; ends := bill.period_end; END IF;
  -- Another bill was paid in the meantime: these days come after those.
  IF bill.plan_key = sub.plan_key AND sub.status = 'active' AND sub.current_period_end > starts THEN
    ends := sub.current_period_end + (ends - starts);
    starts := sub.current_period_end;
  END IF;

  INSERT INTO subscription_payments (business_id, subscription_id, plan_key, billing_interval, amount,
    currency, period_start, period_end, payment_method, provider_reference, recorded_by, ledger_group_id)
  VALUES (bill.business_id, sub.id, bill.plan_key, bill.billing_interval, bill.amount, bill.currency,
    starts, ends, bill.method_code, bill.provider_reference, bill.created_by, entry_group)
  RETURNING id INTO payment;

  -- From the balance: the money Dallty held for the salon is handed over, then paid like any other.
  IF bill.method_code = 'balance' THEN
    INSERT INTO ledger_transactions (transaction_group_id, account_type, account_ref, direction,
      amount, currency, type, business_id, actor_id, reason)
    SELECT held_group, 'external_cash', bill.business_id, side::ledger_direction, bill.amount, bill.currency,
      'plan_from_balance', bill.business_id, bill.created_by, 'subscription_payment:' || payment
    FROM unnest(ARRAY['debit', 'credit']) side;
  END IF;
  INSERT INTO ledger_transactions (transaction_group_id, account_type, account_ref, direction,
    amount, currency, type, business_id, actor_id, reason)
  VALUES
    (entry_group, 'external_cash', bill.business_id, 'debit', bill.amount, bill.currency,
      'subscription_payment', bill.business_id, bill.created_by, 'subscription_payment:' || payment),
    (entry_group, 'dallty_revenue', bill.business_id, 'credit', bill.amount, bill.currency,
      'subscription_payment', bill.business_id, bill.created_by, 'subscription_payment:' || payment);

  kind := CASE WHEN bill.plan_key = sub.plan_key THEN 'renewed'
    WHEN (SELECT monthly_price FROM subscription_plans WHERE plan_key = bill.plan_key)
      >= (SELECT monthly_price FROM subscription_plans WHERE plan_key = sub.plan_key) THEN 'upgraded'
    ELSE 'downgraded' END;
  UPDATE business_subscriptions SET plan_key = bill.plan_key, billing_interval = bill.billing_interval,
    status = 'active', current_period_start = starts, current_period_end = ends,
    grace_period_ends_at = NULL, cancel_at_period_end = false, canceled_at = NULL
  WHERE id = sub.id;
  UPDATE businesses SET plan = bill.plan_key WHERE id = bill.business_id;
  INSERT INTO subscription_events (business_id, subscription_id, event_type, from_plan_key, to_plan_key, actor_id, details)
  VALUES
    (bill.business_id, sub.id, kind, sub.plan_key, bill.plan_key, bill.created_by, jsonb_build_object('billId', bill.id)),
    (bill.business_id, sub.id, 'payment_recorded', sub.plan_key, bill.plan_key, bill.created_by,
      jsonb_build_object('paymentId', payment, 'amount', bill.amount, 'currency', bill.currency));
  UPDATE plan_bills SET status = 'succeeded', completed_at = now(), period_start = starts, period_end = ends
  WHERE id = bill.id;
  RETURN 'paid';
END;
$$;
REVOKE ALL ON FUNCTION public.settle_plan_bill(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_plan_bill(uuid) TO service_role;

-- ============================================================
-- 4. Taken off a professional's pay, every time they are paid
-- ============================================================
CREATE TABLE IF NOT EXISTS public.staff_deductions (
  staff_id     uuid PRIMARY KEY REFERENCES public.staff (id) ON DELETE CASCADE,
  business_id  uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  fixed_amount numeric(10,2) CHECK (fixed_amount > 0),
  percentage   numeric(5,2) CHECK (percentage > 0 AND percentage <= 100),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(fixed_amount, percentage) = 1)
);
ALTER TABLE public.staff_deductions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_deductions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.staff_deductions TO service_role;
-- `amount` stays what the professional receives; this is what the salon kept of it.
ALTER TABLE public.staff_payouts ADD COLUMN IF NOT EXISTS deduction numeric(12,2) NOT NULL DEFAULT 0;

-- ============================================================
-- 5. Playing with bookings
-- ============================================================
-- What the phone or computer looks like, scrambled. Many phones look the same, so it only ever
-- counts together with the same connection, never alone.
ALTER TABLE public.booking_devices ADD COLUMN IF NOT EXISTS look_hash text;
CREATE INDEX IF NOT EXISTS booking_devices_look_idx ON public.booking_devices (look_hash, ip_hash, created_at);

-- A client cancels straight from their own page, so the database is where it is seen.
ALTER TABLE public.booking_devices ADD COLUMN IF NOT EXISTS client_cancelled boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.remember_client_cancelled() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE booking_devices SET client_cancelled = true WHERE booking_id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.remember_client_cancelled() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_remember_client_cancelled ON public.bookings;
CREATE TRIGGER bookings_remember_client_cancelled AFTER UPDATE OF status ON public.bookings
FOR EACH ROW
WHEN (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM NEW.status AND auth.uid() = NEW.customer_id)
EXECUTE FUNCTION public.remember_client_cancelled();

CREATE TABLE IF NOT EXISTS public.booking_pauses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  device_hash text NOT NULL,
  look_hash   text,
  ip_hash     text NOT NULL,
  reason      text NOT NULL,
  until       timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_pauses_device_idx ON public.booking_pauses (device_hash, until);
CREATE INDEX IF NOT EXISTS booking_pauses_customer_idx ON public.booking_pauses (customer_id, until);
CREATE INDEX IF NOT EXISTS booking_pauses_look_idx ON public.booking_pauses (look_hash, ip_hash, until);
ALTER TABLE public.booking_pauses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_pauses FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.booking_pauses TO service_role;

-- Until when this person or device cannot book, or null. The first pause is a day, the next ones
-- within a month a week. Another browser on the same device is recognised by the account, or by
-- the device's look on the same connection.
CREATE OR REPLACE FUNCTION public.booking_pause(
  _customer_id uuid, _device_hash text, _look_hash text, _ip_hash text
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  paused timestamptz;
  before boolean;
  since timestamptz;
  given_up integer;
  cancelled integer;
  absent integer;
  why text;
BEGIN
  _look_hash := nullif(_look_hash, '');
  SELECT max(p.until), bool_or(p.created_at > now() - interval '30 days'), max(p.until)
  INTO paused, before, since
  FROM booking_pauses p
  WHERE p.customer_id = _customer_id OR p.device_hash = _device_hash
    OR (p.look_hash = _look_hash AND p.ip_hash = _ip_hash);
  IF paused > now() THEN RETURN paused; END IF;

  -- What was already punished does not count again.
  since := coalesce(since, '-infinity');
  SELECT
    count(*) FILTER (WHERE b.status = 'expired' AND d.created_at > now() - interval '1 day'),
    count(*) FILTER (WHERE d.client_cancelled AND d.created_at > now() - interval '7 days'),
    count(*) FILTER (WHERE b.status = 'no_show')
  INTO given_up, cancelled, absent
  FROM booking_devices d
  JOIN bookings b ON b.id = d.booking_id
  WHERE d.created_at > greatest(since, now() - interval '30 days')
    AND (b.customer_id = _customer_id OR d.device_hash = _device_hash
      OR (d.look_hash = _look_hash AND d.ip_hash = _ip_hash));

  why := CASE WHEN given_up >= 12 THEN 'given_up' WHEN cancelled >= 4 THEN 'cancelled'
    WHEN absent >= 3 THEN 'absent' END;
  IF why IS NULL THEN RETURN NULL; END IF;
  paused := now() + CASE WHEN before THEN interval '7 days' ELSE interval '1 day' END;
  INSERT INTO booking_pauses (customer_id, device_hash, look_hash, ip_hash, reason, until)
  VALUES (_customer_id, _device_hash, _look_hash, _ip_hash, why, paused);
  RETURN paused;
END;
$$;
REVOKE ALL ON FUNCTION public.booking_pause(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_pause(uuid, text, text, text) TO service_role;
