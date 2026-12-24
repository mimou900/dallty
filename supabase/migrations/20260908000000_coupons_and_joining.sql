-- Coupons that hold when many people send them at the same moment, professionals who work in
-- several salons, and nobody asking to join their own salon. Safe to run twice.

-- 1. A coupon of one professional only counts for that professional's appointments.
ALTER TABLE public.promotions ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES public.staff(id) ON DELETE CASCADE;
ALTER TABLE public.promotions ADD COLUMN IF NOT EXISTS created_by uuid;
CREATE INDEX IF NOT EXISTS promotions_staff_idx ON public.promotions (staff_id) WHERE staff_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bookings_promotion_idx ON public.bookings (promotion_id) WHERE promotion_id IS NOT NULL;

ALTER TABLE public.promotions DROP CONSTRAINT IF EXISTS promotions_fair_value;
ALTER TABLE public.promotions ADD CONSTRAINT promotions_fair_value CHECK (
  discount_value > 0 AND min_amount >= 0 AND (max_uses IS NULL OR max_uses > 0)
  AND (discount_type = 'fixed' OR (discount_type = 'percent' AND discount_value <= 100))
) NOT VALID;

-- Only server functions write coupons: they check who is asking and for whom.
REVOKE INSERT, UPDATE, DELETE ON public.promotions FROM anon, authenticated;

-- 2. How often a coupon is used is counted from the bookings themselves. A cancelled booking, or
-- a kept time that ran out unpaid, gives its use back.
CREATE OR REPLACE FUNCTION public.coupon_counts(b public.bookings)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT b.status::text NOT IN ('held', 'cancelled', 'expired')
    OR (b.status = 'held' AND (b.hold_expires_at > now() OR b.payment_status <> 'unpaid'))
$$;
REVOKE ALL ON FUNCTION public.coupon_counts(public.bookings) FROM PUBLIC, anon, authenticated;

-- Why this booking may not use this coupon, or NULL when it may.
CREATE OR REPLACE FUNCTION public.coupon_problem(c public.promotions, _booking public.bookings)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  device text;
  uses integer;
  own integer;
BEGIN
  IF NOT c.is_active OR c.business_id IS DISTINCT FROM _booking.business_id
    OR c.starts_at > now() THEN RETURN 'COUPON_UNKNOWN'; END IF;
  IF c.ends_at <= now() THEN RETURN 'COUPON_EXPIRED'; END IF;
  SELECT device_hash INTO device FROM booking_devices WHERE booking_id = _booking.id;
  -- One use per client, on whichever account of the same phone.
  SELECT count(*),
    count(*) FILTER (WHERE b.customer_id = _booking.customer_id OR d.device_hash = device)
  INTO uses, own
  FROM bookings b LEFT JOIN booking_devices d ON d.booking_id = b.id
  WHERE b.promotion_id = c.id AND b.id <> _booking.id AND public.coupon_counts(b);
  IF own > 0 THEN RETURN 'COUPON_ALREADY_USED'; END IF;
  IF uses >= c.max_uses THEN RETURN 'COUPON_USED_UP'; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.coupon_problem(public.promotions, public.bookings) FROM PUBLIC, anon, authenticated;

-- What the booking page shows. Only `claim_coupon` below decides.
CREATE OR REPLACE FUNCTION public.check_coupon(_booking_id uuid, _code text)
RETURNS TABLE (promotion_id uuid, problem text, staff_id uuid, discount_type text,
  discount_value numeric, min_amount numeric)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.promotions;
  b public.bookings;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = _booking_id;
  SELECT * INTO c FROM promotions p
  WHERE p.business_id = b.business_id AND upper(p.code) = upper(btrim(_code));
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT c.id, public.coupon_problem(c, b), c.staff_id, c.discount_type,
    c.discount_value, c.min_amount;
END;
$$;
REVOKE ALL ON FUNCTION public.check_coupon(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_coupon(uuid, text) TO service_role;
DROP FUNCTION IF EXISTS public.check_promo_code(uuid, text, numeric);

-- The real check, made while the booking takes the coupon. The coupon is locked first, so a
-- hundred requests in the same instant pass here one after the other, and each one counts the
-- bookings the ones before it made. The price is worked out here too.
CREATE OR REPLACE FUNCTION public.claim_coupon()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.promotions;
  problem text;
  full_price numeric;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.promotion_id IS NOT DISTINCT FROM OLD.promotion_id
    AND (public.coupon_counts(OLD) OR NEW.payment_status <> 'unpaid') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO c FROM promotions WHERE id = NEW.promotion_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COUPON_UNKNOWN'; END IF;
  problem := public.coupon_problem(c, NEW);
  IF problem IS NOT NULL THEN RAISE EXCEPTION '%', problem; END IF;
  IF c.staff_id IS NOT NULL AND c.staff_id IS DISTINCT FROM NEW.staff_id THEN
    RAISE EXCEPTION 'COUPON_OTHER_PERSON';
  END IF;
  full_price := coalesce(NEW.original_price, NEW.total_price);
  IF full_price < c.min_amount THEN RAISE EXCEPTION 'COUPON_MIN_AMOUNT'; END IF;
  NEW.original_price := full_price;
  NEW.discount_amount := least(full_price, round(CASE c.discount_type
    WHEN 'percent' THEN full_price * c.discount_value / 100 ELSE c.discount_value END));
  NEW.total_price := full_price - NEW.discount_amount;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_coupon() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_claim_coupon ON public.bookings;
CREATE TRIGGER bookings_claim_coupon BEFORE INSERT OR UPDATE OF promotion_id, status ON public.bookings
FOR EACH ROW WHEN (NEW.promotion_id IS NOT NULL AND NEW.status NOT IN ('cancelled', 'expired'))
EXECUTE FUNCTION public.claim_coupon();

CREATE OR REPLACE FUNCTION public.coupon_uses(_business_id uuid)
RETURNS TABLE (promotion_id uuid, uses bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.promotion_id, count(*) FROM bookings b
  WHERE b.business_id = _business_id AND b.promotion_id IS NOT NULL AND public.coupon_counts(b)
  GROUP BY 1
$$;
REVOKE ALL ON FUNCTION public.coupon_uses(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coupon_uses(uuid) TO service_role;

-- 3. The same hole in the limit on tries: requests sent together all read the count before any
-- of them was written down. Now they queue up, one bucket at a time.
CREATE OR REPLACE FUNCTION public.check_rate_limit(_bucket text, _max_hits int, _window_minutes int)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('rate:' || _bucket, 0));
  DELETE FROM rate_limit_hits
  WHERE bucket = _bucket AND created_at < now() - make_interval(mins => _window_minutes);
  IF (SELECT count(*) FROM rate_limit_hits WHERE bucket = _bucket) >= _max_hits THEN
    RETURN false;
  END IF;
  INSERT INTO rate_limit_hits (bucket) VALUES (_bucket);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.check_rate_limit(text, int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, int, int) TO service_role;

-- 4. A professional has one place in the team of each salon they work in, and one body.
-- Only places they agreed to count (`staff.invite_accepted_at`): a salon can add anyone's email,
-- and must not fill, or learn, that person's times somewhere else. So a browser never writes who
-- an entry of the team belongs to, nor that they agreed.
CREATE OR REPLACE FUNCTION public.guard_staff_account()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  old_user uuid;
  old_accepted timestamptz;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    old_user := OLD.user_id;
    old_accepted := OLD.invite_accepted_at;
  END IF;
  IF auth.uid() IS NOT NULL AND (
    (NEW.user_id IS NOT NULL AND NEW.user_id IS DISTINCT FROM old_user)
    OR (NEW.invite_accepted_at IS NOT NULL AND NEW.invite_accepted_at IS DISTINCT FROM old_accepted)
  ) THEN
    RAISE EXCEPTION 'NOT_AUTHORIZED';
  END IF;
  -- Someone else's yes does not count for the new account.
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM old_user
    AND NEW.invite_accepted_at IS NOT DISTINCT FROM old_accepted THEN
    NEW.invite_accepted_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_staff_account() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS staff_guard_account ON public.staff;
CREATE TRIGGER staff_guard_account BEFORE INSERT OR UPDATE ON public.staff
FOR EACH ROW EXECUTE FUNCTION public.guard_staff_account();

CREATE OR REPLACE FUNCTION public.same_person(_staff_id uuid)
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT array_agg(o.id) FILTER (WHERE o.id IS NOT NULL) || _staff_id FROM staff s
  LEFT JOIN staff o ON o.user_id = s.user_id
    AND s.invite_accepted_at IS NOT NULL AND o.invite_accepted_at IS NOT NULL
  WHERE s.id = _staff_id
$$;
REVOKE ALL ON FUNCTION public.same_person(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.same_person(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.one_place_at_a_time()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  person uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IN ('held', 'pending', 'confirmed')
    AND (NEW.staff_id, NEW.starts_at, NEW.ends_at)
      IS NOT DISTINCT FROM (OLD.staff_id, OLD.starts_at, OLD.ends_at) THEN
    RETURN NEW;
  END IF;
  SELECT user_id INTO person FROM staff
  WHERE id = NEW.staff_id AND invite_accepted_at IS NOT NULL;
  IF person IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('person:' || person, 0));
  IF EXISTS (
    SELECT 1 FROM bookings b JOIN staff s ON s.id = b.staff_id
    WHERE s.user_id = person AND s.invite_accepted_at IS NOT NULL
      AND b.staff_id <> NEW.staff_id AND b.id <> NEW.id
      AND (b.status IN ('pending', 'confirmed') OR (b.status = 'held' AND b.hold_expires_at > now()))
      AND tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
  ) THEN
    -- The same answer as a time that is taken in this salon.
    RAISE EXCEPTION 'SLOT_UNAVAILABLE' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.one_place_at_a_time() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_one_place_at_a_time ON public.bookings;
CREATE TRIGGER bookings_one_place_at_a_time
BEFORE INSERT OR UPDATE OF staff_id, starts_at, ends_at, status ON public.bookings
FOR EACH ROW WHEN (NEW.status IN ('held', 'pending', 'confirmed'))
EXECUTE FUNCTION public.one_place_at_a_time();

-- Times taken in one salon are not offered in the other.
DO $$
DECLARE
  body text := pg_get_functiondef('public.get_available_slots(uuid, uuid, uuid, date)'::regprocedure);
BEGIN
  IF position('same_person' IN body) = 0 THEN
    IF position('b.staff_id = _staff_id' IN body) = 0 THEN
      RAISE EXCEPTION 'get_available_slots is not the version this script knows';
    END IF;
    EXECUTE replace(body, 'b.staff_id = _staff_id', 'b.staff_id = ANY (public.same_person(_staff_id))');
  END IF;
END $$;

-- 5. Requests to join go through the server. Nobody asks to join a salon they own or work in.
UPDATE public.staff_join_requests r SET status = 'rejected', reviewed_at = now()
FROM public.businesses b
WHERE b.id = r.business_id AND b.owner_id = r.user_id AND r.status = 'pending';
REVOKE INSERT, UPDATE ON public.staff_join_requests FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_join_request()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM businesses WHERE id = NEW.business_id AND owner_id = NEW.user_id) THEN
    RAISE EXCEPTION 'OWN_SALON';
  END IF;
  IF EXISTS (SELECT 1 FROM staff WHERE business_id = NEW.business_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'ALREADY_IN_TEAM';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_join_request() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS staff_join_requests_guard ON public.staff_join_requests;
CREATE TRIGGER staff_join_requests_guard BEFORE INSERT ON public.staff_join_requests
FOR EACH ROW EXECUTE FUNCTION public.guard_join_request();
