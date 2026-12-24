-- Online payments: Edahabia/CIB through SlickPay, cards and Apple/Google Pay through Stripe.
-- Additive: two rows, one column, one index and one function. Nothing existing changes.

INSERT INTO public.payment_methods
  (code, name, country_id, is_online, provider, active, customer_enabled, business_enabled, display_order)
VALUES
  ('edahabia_cib', 'Edahabia / CIB',
   (SELECT id FROM public.countries WHERE iso_code = 'DZ'), true, 'slickpay', true, true, true, 1),
  ('card', 'Card, Apple Pay, Google Pay', NULL, true, 'stripe', true, true, true, 2)
ON CONFLICT (code) DO NOTHING;

-- The page the client was sent to, so a second tap opens the same one instead of a second bill.
ALTER TABLE public.payment_intents ADD COLUMN IF NOT EXISTS checkout_url text;

-- One open bill per booking, whatever is tapped twice: two could both be paid.
CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_one_open_idx
  ON public.payment_intents (booking_id) WHERE status = 'created';

-- Everything a paid bill changes, in one transaction: the payment, the books, the booking and
-- the bill itself. The provider's message and the client coming back often arrive together; the
-- lock lets one of them through and the other finds the work done.
--
-- `_already_paid` and `_live` (not cancelled) are what the caller based its `_postings` on. If
-- another payment or a cancellation landed in between, nothing is written and the caller counts
-- again. Money that arrives for a cancelled booking is kept for the client: "refund pending".
CREATE OR REPLACE FUNCTION public.settle_online_payment(
  _intent_id uuid,
  _already_paid numeric,
  _live boolean,
  _postings jsonb
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  bill public.payment_intents;
  paid_before numeric;
  total numeric;
  live boolean;
  outcome payment_status;
  payment uuid;
  entry_group uuid := gen_random_uuid();
BEGIN
  SELECT * INTO bill FROM payment_intents WHERE id = _intent_id;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  -- Always the booking first, then the bill: two bills of one booking queue up here.
  SELECT total_price, status::text NOT IN ('cancelled', 'expired') INTO total, live
  FROM bookings WHERE id = bill.booking_id FOR UPDATE;
  SELECT * INTO bill FROM payment_intents WHERE id = _intent_id FOR UPDATE;
  IF bill.status = 'succeeded' THEN RETURN 'done'; END IF;

  SELECT coalesce(sum(received_amount), 0) INTO paid_before
  FROM payments WHERE booking_id = bill.booking_id AND status IN ('paid', 'partially_paid');
  IF abs(paid_before - _already_paid) > 0.005 OR live <> _live THEN RETURN 'changed'; END IF;

  IF (SELECT coalesce(sum(CASE p.direction WHEN 'debit' THEN p.amount ELSE -p.amount END), 1)
      FROM jsonb_to_recordset(_postings) AS p(direction text, amount numeric)) <> 0 THEN
    RAISE EXCEPTION 'Ledger posting not balanced';
  END IF;

  -- The salon may have added a service since: then the rest is paid there.
  outcome := CASE WHEN paid_before + bill.expected_amount >= total - 0.005
    THEN 'paid' ELSE 'partially_paid' END;

  INSERT INTO payments (booking_id, business_id, customer_id, kind, method_code, status,
    expected_amount, received_amount, currency, provider, provider_reference, created_by, completed_at)
  VALUES (bill.booking_id, bill.business_id, bill.customer_id, CASE outcome WHEN 'paid' THEN 'full' ELSE 'partial' END, bill.method_code, outcome,
    bill.expected_amount, bill.expected_amount, bill.currency, bill.provider,
    bill.provider_reference, bill.customer_id, now())
  RETURNING id INTO payment;

  INSERT INTO ledger_transactions (transaction_group_id, account_type, account_ref, direction,
    amount, currency, type, business_id, booking_id, payment_id, actor_id, metadata)
  SELECT entry_group, p.account_type::ledger_account_type, p.account_ref::uuid,
    p.direction::ledger_direction, p.amount, bill.currency, p.type, bill.business_id,
    bill.booking_id, payment, bill.customer_id, jsonb_build_object('provider', bill.provider)
  FROM jsonb_to_recordset(_postings)
    AS p(account_type text, account_ref text, direction text, amount numeric, type text)
  WHERE p.amount > 0;

  UPDATE bookings SET
    payment_status = CASE WHEN live THEN outcome ELSE 'refund_pending'::payment_status END, paid_at = now(), paid_by = bill.customer_id
  WHERE id = bill.booking_id;
  UPDATE payment_intents SET status = 'succeeded', completed_at = now() WHERE id = bill.id;
  RETURN 'paid';
END;
$$;

REVOKE ALL ON FUNCTION public.settle_online_payment(uuid, numeric, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_online_payment(uuid, numeric, boolean, jsonb) TO service_role;
