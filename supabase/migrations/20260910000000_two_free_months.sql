-- 1. New salons: two months free, then one month at 450 DA, paid only once the free months end.
-- 2. Until its first payment a salon takes 100 online bookings a month. Paying lifts the limit.
-- Can be run more than once. Nothing existing is deleted.

-- ============================================================
-- 1. The offer
-- ============================================================
ALTER TABLE public.subscription_plans ADD COLUMN IF NOT EXISTS trial_booking_limit integer
  CHECK (trial_booking_limit > 0);

-- Only while the earlier offer is still there: what the team changes later is kept.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscription_plans
    WHERE trial_booking_limit IS NULL AND intro_price = 150 AND intro_months = 3) THEN
    -- `monthly_booking_limit` was never applied, and paid plans are sold without a limit.
    UPDATE public.subscription_plans SET trial_duration_days = 60, intro_price = 450,
      intro_months = 1, trial_booking_limit = 100, monthly_booking_limit = NULL
    WHERE plan_key IN ('starter', 'professional', 'enterprise');

    -- Salons that joined before and never paid get the same two months, from the day they joined.
    UPDATE public.business_subscriptions s SET
      status = 'trialing', grace_period_ends_at = NULL,
      trial_ends_at = b.created_at + interval '60 days',
      current_period_end = b.created_at + interval '60 days'
    FROM public.businesses b
    WHERE b.id = s.business_id AND b.owner_id IS NOT NULL
      -- An "active" plan without an end and without a payment would be free for ever.
      AND (s.status IN ('trialing', 'past_due', 'expired') OR (s.status = 'active' AND s.current_period_end IS NULL))
      AND b.created_at + interval '60 days' > coalesce(s.current_period_end, now())
      AND NOT EXISTS (SELECT 1 FROM public.subscription_payments p WHERE p.business_id = b.id);
    UPDATE public.businesses b SET trial_ends_at = s.trial_ends_at
    FROM public.business_subscriptions s
    WHERE s.business_id = b.id AND s.status = 'trialing' AND b.owner_id IS NOT NULL;
  END IF;
END;
$$;

-- A salon that was already on Dallty and gets its owner starts its free months that day.
CREATE OR REPLACE FUNCTION public.start_free_months() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  chosen text := coalesce((SELECT plan_key FROM subscription_plans WHERE plan_key = NEW.plan::text AND is_active), 'starter');
  ends timestamptz := now() + make_interval(days =>
    (SELECT trial_duration_days FROM subscription_plans WHERE plan_key = chosen));
BEGIN
  IF EXISTS (SELECT 1 FROM subscription_payments WHERE business_id = NEW.id) THEN RETURN NULL; END IF;
  INSERT INTO business_subscriptions (business_id, plan_key, status, trial_ends_at, current_period_start, current_period_end)
  VALUES (NEW.id, chosen, 'trialing', ends, now(), ends)
  ON CONFLICT (business_id) DO UPDATE SET status = 'trialing', trial_ends_at = ends,
    current_period_start = now(), current_period_end = ends, grace_period_ends_at = NULL;
  UPDATE businesses SET trial_ends_at = ends WHERE id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.start_free_months() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS businesses_start_free_months ON public.businesses;
CREATE TRIGGER businesses_start_free_months AFTER UPDATE OF owner_id ON public.businesses
FOR EACH ROW WHEN (OLD.owner_id IS NULL AND NEW.owner_id IS NOT NULL)
EXECUTE FUNCTION public.start_free_months();

-- ============================================================
-- 2. The limit
-- ============================================================
-- Every booking made on the site starts as a held time. What the salon adds itself does not.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS is_online boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS keeps_place boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.mark_online_booking() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.is_online := true;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_online_booking() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_mark_online ON public.bookings;
CREATE TRIGGER bookings_mark_online BEFORE INSERT ON public.bookings
FOR EACH ROW WHEN (NEW.status = 'held') EXECUTE FUNCTION public.mark_online_booking();

-- Once confirmed, a booking counts whatever the salon does with it next, so cancelling it or
-- sending it back cannot make room. Only its own client gives the place back, by cancelling.
CREATE OR REPLACE FUNCTION public.keep_online_place() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.keeps_place := OLD.keeps_place OR 'confirmed' IN (OLD.status::text, NEW.status::text);
  IF NEW.status = 'cancelled' AND auth.uid() = NEW.customer_id THEN
    NEW.keeps_place := false;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_online_place() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_keep_place ON public.bookings;
CREATE TRIGGER bookings_keep_place BEFORE UPDATE OF status ON public.bookings
FOR EACH ROW WHEN (OLD.is_online AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.keep_online_place();
CREATE INDEX IF NOT EXISTS bookings_online_idx ON public.bookings (business_id, created_at) WHERE is_online;

-- How many bookings the site brought this month, and how many it may bring: null is no limit.
-- Months are those of Algeria. One the client cancels, or the salon refuses, gives its place back.
CREATE OR REPLACE FUNCTION public.salon_online_bookings(_business_id uuid)
RETURNS TABLE (used integer, allowed integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    (SELECT count(*)::integer FROM bookings b
      WHERE b.business_id = _business_id AND b.is_online
        AND (b.status IN ('pending', 'confirmed', 'completed', 'no_show') OR b.keeps_place)
        AND b.created_at >= date_trunc('month', now() AT TIME ZONE 'Africa/Algiers') AT TIME ZONE 'Africa/Algiers'),
    CASE WHEN EXISTS (SELECT 1 FROM subscription_payments p WHERE p.business_id = _business_id)
      THEN plan.monthly_booking_limit ELSE plan.trial_booking_limit END
  FROM business_subscriptions s
  JOIN subscription_plans plan ON plan.plan_key = s.plan_key
  WHERE s.business_id = _business_id
$$;
REVOKE ALL ON FUNCTION public.salon_online_bookings(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.salon_online_bookings(uuid) TO service_role;
