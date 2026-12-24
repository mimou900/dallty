-- 1. Two faults found in the live log: a salon could not add a person from the browser, and the
--    list of services inside a booking was never saved.
-- 2. The owner puts money on the salon's Dallty balance, only to pay its plan.
-- 3. The first months of a plan at a small price, once per salon.
-- 4. Clients who keep cancelling, moving or not coming pay a deposit before the next booking.
-- Can be run more than once. Nothing existing is deleted.

-- ============================================================
-- 1. Repairs
-- ============================================================
-- It reads the plan, which a browser may not do: run as the caller it refused every new person.
ALTER FUNCTION public.enforce_staff_limit() SECURITY DEFINER;
ALTER FUNCTION public.enforce_staff_limit() SET search_path = public;
REVOKE ALL ON FUNCTION public.enforce_staff_limit() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fill_booking_item_branch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT branch_id INTO NEW.branch_id FROM bookings WHERE id = NEW.booking_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fill_booking_item_branch() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS booking_items_fill_branch ON public.booking_items;
CREATE TRIGGER booking_items_fill_branch BEFORE INSERT ON public.booking_items
FOR EACH ROW WHEN (NEW.branch_id IS NULL) EXECUTE FUNCTION public.fill_booking_item_branch();

-- ============================================================
-- 2. The balance
-- ============================================================
ALTER TYPE public.ledger_account_type ADD VALUE IF NOT EXISTS 'salon_credit';

CREATE TABLE IF NOT EXISTS public.balance_topups (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id        uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  amount             numeric(10,2) NOT NULL CHECK (amount >= 100 AND amount <= 200000),
  currency           text NOT NULL DEFAULT 'DZD' REFERENCES public.currencies (code),
  method_code        text NOT NULL CHECK (method_code IN ('edahabia_cib', 'card')),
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
CREATE UNIQUE INDEX IF NOT EXISTS balance_topups_one_open_idx ON public.balance_topups (business_id) WHERE status = 'created';
CREATE INDEX IF NOT EXISTS balance_topups_business_idx ON public.balance_topups (business_id, created_at);
ALTER TABLE public.balance_topups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.balance_topups FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.balance_topups TO service_role;

-- How much of a plan was paid with money the owner had put there.
ALTER TABLE public.plan_bills ADD COLUMN IF NOT EXISTS credit_used numeric(10,2) NOT NULL DEFAULT 0;

-- What the owner put on the balance and has not used yet. It buys plans and is never sent to a
-- bank account, so it is kept apart from what clients paid (`salon_money`).
CREATE OR REPLACE FUNCTION public.salon_credit(_business_id uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT sum(amount) FROM balance_topups WHERE business_id = _business_id AND status = 'succeeded'), 0)
    - coalesce((SELECT sum(credit_used) FROM plan_bills WHERE business_id = _business_id AND status = 'succeeded'), 0)
$$;
REVOKE ALL ON FUNCTION public.salon_credit(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.salon_credit(uuid) TO service_role;

-- Called only after the payment company said it is paid. Once, however often it is called.
CREATE OR REPLACE FUNCTION public.settle_balance_topup(_topup_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  one balance_topups;
  entry_group uuid := gen_random_uuid();
BEGIN
  PERFORM lock_salon_money();
  SELECT * INTO one FROM balance_topups WHERE id = _topup_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF one.status = 'succeeded' THEN RETURN 'done'; END IF;
  INSERT INTO ledger_transactions (transaction_group_id, account_type, account_ref, direction,
    amount, currency, type, business_id, actor_id, reason)
  VALUES
    (entry_group, 'external_cash', one.business_id, 'debit', one.amount, one.currency,
      'balance_topup', one.business_id, one.created_by, 'balance_topup:' || one.id),
    (entry_group, 'salon_credit', one.business_id, 'credit', one.amount, one.currency,
      'balance_topup', one.business_id, one.created_by, 'balance_topup:' || one.id);
  UPDATE balance_topups SET status = 'succeeded', completed_at = now() WHERE id = one.id;
  RETURN 'paid';
END;
$$;
REVOKE ALL ON FUNCTION public.settle_balance_topup(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_balance_topup(uuid) TO service_role;

-- ============================================================
-- 3. The first months
-- ============================================================
ALTER TABLE public.subscription_plans ADD COLUMN IF NOT EXISTS intro_price numeric(10,2) CHECK (intro_price > 0);
ALTER TABLE public.subscription_plans ADD COLUMN IF NOT EXISTS intro_months integer CHECK (intro_months BETWEEN 1 AND 12);
ALTER TABLE public.plan_bills ADD COLUMN IF NOT EXISTS intro boolean NOT NULL DEFAULT false;
-- Only the first time: a price the team changes later is kept.
UPDATE public.subscription_plans SET intro_months = 3,
  intro_price = CASE plan_key WHEN 'starter' THEN 100 ELSE 200 END
WHERE plan_key IN ('starter', 'professional', 'enterprise') AND intro_months IS NULL AND intro_price IS NULL;
UPDATE public.subscription_plans SET
  name_ar = CASE plan_key WHEN 'starter' THEN 'البداية' WHEN 'professional' THEN 'المحترف' ELSE 'الكبير' END
WHERE plan_key IN ('starter', 'professional', 'enterprise') AND name_ar IS NULL;

-- As before, with two changes: the balance is first what the owner put there and then what
-- clients paid, and the small price is only for a salon that never paid a plan ('changed').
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
  credit numeric := 0;
BEGIN
  PERFORM lock_salon_money();
  SELECT * INTO bill FROM plan_bills WHERE id = _bill_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF bill.status = 'succeeded' THEN RETURN 'done'; END IF;
  IF bill.method_code = 'balance' THEN
    IF bill.status <> 'created' THEN RETURN 'closed'; END IF;
    IF bill.intro AND EXISTS (SELECT 1 FROM subscription_payments WHERE business_id = bill.business_id) THEN
      RETURN 'changed';
    END IF;
    credit := least(bill.amount, greatest(0, salon_credit(bill.business_id)));
    IF credit < bill.amount
      AND (SELECT ready FROM salon_money(bill.business_id)) < bill.amount - credit THEN
      RETURN 'short';
    END IF;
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

  -- From what clients paid: the money Dallty held for the salon is handed over, then paid like
  -- any other. What the owner put there arrived long ago, so no cash moves for that part.
  IF bill.method_code = 'balance' AND credit < bill.amount THEN
    INSERT INTO ledger_transactions (transaction_group_id, account_type, account_ref, direction,
      amount, currency, type, business_id, actor_id, reason)
    SELECT held_group, 'external_cash', bill.business_id, side::ledger_direction, bill.amount - credit, bill.currency,
      'plan_from_balance', bill.business_id, bill.created_by, 'subscription_payment:' || payment
    FROM unnest(ARRAY['debit', 'credit']) side;
  END IF;
  INSERT INTO ledger_transactions (transaction_group_id, account_type, account_ref, direction,
    amount, currency, type, business_id, actor_id, reason)
  SELECT entry_group, line.account::ledger_account_type, bill.business_id, line.side::ledger_direction,
    line.amount, bill.currency, 'subscription_payment', bill.business_id, bill.created_by,
    'subscription_payment:' || payment
  FROM (VALUES
    ('external_cash', 'debit', bill.amount - credit),
    ('salon_credit', 'debit', credit),
    ('dallty_revenue', 'credit', bill.amount)) AS line(account, side, amount)
  WHERE line.amount > 0;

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
  UPDATE plan_bills SET status = 'succeeded', completed_at = now(), period_start = starts, period_end = ends,
    credit_used = credit
  WHERE id = bill.id;
  RETURN 'paid';
END;
$$;
REVOKE ALL ON FUNCTION public.settle_plan_bill(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_plan_bill(uuid) TO service_role;

-- ============================================================
-- 4. Cancelling, moving, not coming
-- ============================================================
CREATE TABLE IF NOT EXISTS public.client_marks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  booking_id  uuid NOT NULL REFERENCES public.bookings (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('cancelled', 'moved', 'absent')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_marks_customer_idx ON public.client_marks (customer_id, created_at);
CREATE INDEX IF NOT EXISTS client_marks_created_idx ON public.client_marks (created_at);
CREATE UNIQUE INDEX IF NOT EXISTS client_marks_once_idx ON public.client_marks (booking_id, kind) WHERE kind <> 'moved';
ALTER TABLE public.client_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.client_marks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.client_marks TO service_role;

-- A client cancels straight from their own page, so the database is where it is seen. What the
-- salon cancels is never held against the client, and a corrected "did not come" is forgotten.
CREATE OR REPLACE FUNCTION public.mark_client_behaviour() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.status::text = 'no_show' THEN
    DELETE FROM client_marks WHERE booking_id = NEW.id AND kind = 'absent';
  END IF;
  IF NEW.status::text = 'no_show' THEN
    INSERT INTO client_marks (customer_id, booking_id, kind) VALUES (NEW.customer_id, NEW.id, 'absent')
    ON CONFLICT DO NOTHING;
  ELSIF NEW.status::text = 'cancelled' AND OLD.status::text IN ('pending', 'confirmed')
    AND auth.uid() = NEW.customer_id THEN
    INSERT INTO client_marks (customer_id, booking_id, kind) VALUES (NEW.customer_id, NEW.id, 'cancelled')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_client_behaviour() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_mark_client_behaviour ON public.bookings;
CREATE TRIGGER bookings_mark_client_behaviour AFTER UPDATE OF status ON public.bookings
FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.customer_id IS NOT NULL)
EXECUTE FUNCTION public.mark_client_behaviour();

ALTER TABLE public.money_settings ADD COLUMN IF NOT EXISTS changes_a_day integer NOT NULL DEFAULT 2 CHECK (changes_a_day > 0);
ALTER TABLE public.money_settings ADD COLUMN IF NOT EXISTS changes_a_month integer NOT NULL DEFAULT 5 CHECK (changes_a_month > 0);
ALTER TABLE public.money_settings ADD COLUMN IF NOT EXISTS absences_a_month integer NOT NULL DEFAULT 2 CHECK (absences_a_month > 0);
ALTER TABLE public.money_settings ADD COLUMN IF NOT EXISTS deposit_percent integer NOT NULL DEFAULT 30 CHECK (deposit_percent BETWEEN 5 AND 100);
ALTER TABLE public.money_settings ADD COLUMN IF NOT EXISTS deposit_minimum numeric(10,2) NOT NULL DEFAULT 200 CHECK (deposit_minimum >= 100);
ALTER TABLE public.payment_intents ADD COLUMN IF NOT EXISTS is_deposit boolean NOT NULL DEFAULT false;

-- How often this person cancelled or moved, and until when a deposit is needed: null for most.
-- Days and months are those of Algeria. Another account on the same device counts too.
CREATE OR REPLACE FUNCTION public.client_booking_rule(_customer_id uuid, _device_hash text DEFAULT NULL)
RETURNS TABLE (changes integer, allowed integer, reason text, deposit_until timestamptz, percent integer, minimum numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH clock AS (
    SELECT date_trunc('day', now() AT TIME ZONE 'Africa/Algiers') AT TIME ZONE 'Africa/Algiers' AS today,
      date_trunc('month', now() AT TIME ZONE 'Africa/Algiers') AT TIME ZONE 'Africa/Algiers' AS month_start,
      (date_trunc('day', now() AT TIME ZONE 'Africa/Algiers') + interval '1 day') AT TIME ZONE 'Africa/Algiers' AS tomorrow,
      (date_trunc('month', now() AT TIME ZONE 'Africa/Algiers') + interval '1 month') AT TIME ZONE 'Africa/Algiers' AS next_month
  ), seen AS (
    SELECT count(*) FILTER (WHERE m.kind <> 'absent')::integer AS changes,
      count(*) FILTER (WHERE m.kind <> 'absent' AND m.created_at >= c.today)::integer AS today,
      count(*) FILTER (WHERE m.kind = 'absent')::integer AS absent
    FROM clock c JOIN client_marks m ON m.created_at >= c.month_start
      AND (m.customer_id = _customer_id OR (_device_hash IS NOT NULL AND EXISTS (
        SELECT 1 FROM booking_devices d WHERE d.booking_id = m.booking_id AND d.device_hash = _device_hash)))
  ), judged AS (
    SELECT s.*, CASE WHEN s.absent >= r.absences_a_month THEN 'absent'
      WHEN s.changes >= r.changes_a_month THEN 'month'
      WHEN s.today >= r.changes_a_day THEN 'today' END AS why
    FROM seen s CROSS JOIN money_settings r
  )
  SELECT j.changes, r.changes_a_month, j.why,
    CASE j.why WHEN 'today' THEN c.tomorrow WHEN 'month' THEN c.next_month WHEN 'absent' THEN c.next_month END,
    r.deposit_percent, r.deposit_minimum
  FROM judged j CROSS JOIN money_settings r CROSS JOIN clock c
$$;
REVOKE ALL ON FUNCTION public.client_booking_rule(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.client_booking_rule(uuid, text) TO service_role;

-- As before, but only for those who take times and give them up again and again. Cancelling and
-- not coming now lead to a deposit instead of a pause.
CREATE OR REPLACE FUNCTION public.booking_pause(
  _customer_id uuid, _device_hash text, _look_hash text, _ip_hash text
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  paused timestamptz;
  before boolean;
  given_up integer;
BEGIN
  _look_hash := nullif(_look_hash, '');
  SELECT max(p.until), bool_or(p.created_at > now() - interval '30 days')
  INTO paused, before
  FROM booking_pauses p
  WHERE p.reason = 'given_up' AND (p.customer_id = _customer_id OR p.device_hash = _device_hash
    OR (p.look_hash = _look_hash AND p.ip_hash = _ip_hash));
  IF paused > now() THEN RETURN paused; END IF;

  -- What was already punished does not count again.
  SELECT count(*) INTO given_up
  FROM booking_devices d
  JOIN bookings b ON b.id = d.booking_id
  WHERE b.status = 'expired'
    AND d.created_at > greatest(coalesce(paused, '-infinity'), now() - interval '1 day')
    AND (b.customer_id = _customer_id OR d.device_hash = _device_hash
      OR (d.look_hash = _look_hash AND d.ip_hash = _ip_hash));
  IF given_up < 12 THEN RETURN NULL; END IF;
  paused := now() + CASE WHEN before THEN interval '7 days' ELSE interval '1 day' END;
  INSERT INTO booking_pauses (customer_id, device_hash, look_hash, ip_hash, reason, until)
  VALUES (_customer_id, _device_hash, _look_hash, _ip_hash, 'given_up', paused);
  RETURN paused;
END;
$$;
REVOKE ALL ON FUNCTION public.booking_pause(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_pause(uuid, text, text, text) TO service_role;

-- As before, plus the deposits of clients who then cancelled themselves: the salon keeps those.
-- One the salon cancelled is still owed back to the client.
CREATE OR REPLACE FUNCTION public.salon_money(_business_id uuid)
RETURNS TABLE (ready numeric, coming numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH online AS (
    SELECT l.amount,
      CASE WHEN b.latest_ends_at IS NOT NULL THEN greatest(b.latest_ends_at, b.ends_at) <= now()
        ELSE false END AS over
    FROM ledger_transactions l
    JOIN bookings b ON b.id = l.booking_id
    WHERE l.business_id = _business_id
      AND l.account_type = 'business_balance' AND l.direction = 'credit' AND l.type = 'service_revenue'
      AND (b.status::text IN ('confirmed', 'completed', 'no_show')
        OR (b.status::text = 'cancelled'
          AND EXISTS (SELECT 1 FROM client_marks m WHERE m.booking_id = b.id AND m.kind = 'cancelled')
          AND EXISTS (
            SELECT 1 FROM payments p
            JOIN payment_intents i ON i.booking_id = p.booking_id AND i.provider_reference = p.provider_reference
            WHERE p.id = l.payment_id AND i.is_deposit AND i.status = 'succeeded')))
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
