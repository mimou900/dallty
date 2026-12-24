-- 1. Most booked services first, on the salon and professional pages.
-- 2. A time is kept 10 minutes while the client finishes the booking.
-- 3. How many bookings one account, one device and one connection can make.
-- 4. No sign-up with a throwaway email address.
-- Can be run more than once.

-- ============================================================
-- 1. Most booked first. Only the order is public, never the numbers.
-- ============================================================
CREATE OR REPLACE FUNCTION public.popular_services(_business_id uuid)
RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(service_id ORDER BY booked DESC, service_id), '{}')
  FROM (
    SELECT b.service_id, count(*) AS booked
    FROM public.bookings b
    JOIN public.services s ON s.id = b.service_id AND s.is_active
    JOIN public.businesses z ON z.id = b.business_id AND z.is_active
    WHERE b.business_id = _business_id
      AND b.status IN ('pending', 'confirmed', 'completed')
      AND b.created_at > now() - interval '1 year'
    GROUP BY b.service_id
  ) counted
$$;
REVOKE ALL ON FUNCTION public.popular_services(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.popular_services(uuid) TO anon, authenticated, service_role;

-- ============================================================
-- 2. Ten minutes
-- ============================================================
ALTER TABLE public.countries ALTER COLUMN default_hold_minutes SET DEFAULT 10;
UPDATE public.countries SET default_hold_minutes = 10 WHERE default_hold_minutes = 15;

-- ============================================================
-- 3. Limits
-- ============================================================
-- Which device and connection an online booking came from. Scrambled by the server before they
-- get here, never readable by anyone signed in, and erased after 30 days. Bookings made by the
-- salon itself have no row, so they never count.
CREATE TABLE IF NOT EXISTS public.booking_devices (
  booking_id  uuid PRIMARY KEY REFERENCES public.bookings (id) ON DELETE CASCADE,
  device_hash text NOT NULL,
  ip_hash     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_devices_device_idx ON public.booking_devices (device_hash, created_at);
CREATE INDEX IF NOT EXISTS booking_devices_ip_idx ON public.booking_devices (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS booking_devices_created_idx ON public.booking_devices (created_at);
ALTER TABLE public.booking_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.booking_devices TO service_role;

-- The first limit that is reached, or null. A cancelled booking still counts for the hour and
-- the day; a time that was only held does not.
CREATE OR REPLACE FUNCTION public.booking_limit_reached(
  _customer_id uuid,
  _business_id uuid,
  _device_hash text,
  _ip_hash text,
  _except uuid DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  account_hour integer;
  account_day integer;
  device_hour integer;
  device_day integer;
  ip_hour integer;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.bookings
    WHERE customer_id = _customer_id
      AND business_id = _business_id
      AND status IN ('pending', 'confirmed')
      AND starts_at > now()
      AND id IS DISTINCT FROM _except
  ) THEN
    RETURN 'BOOKING_LIMIT_SALON';
  END IF;

  SELECT
    count(*) FILTER (WHERE b.customer_id = _customer_id AND d.created_at > now() - interval '1 hour'),
    count(*) FILTER (WHERE b.customer_id = _customer_id),
    count(*) FILTER (WHERE d.device_hash = _device_hash AND d.created_at > now() - interval '1 hour'),
    count(*) FILTER (WHERE d.device_hash = _device_hash),
    count(*) FILTER (WHERE d.ip_hash = _ip_hash AND d.created_at > now() - interval '1 hour')
  INTO account_hour, account_day, device_hour, device_day, ip_hour
  FROM public.booking_devices d
  JOIN public.bookings b ON b.id = d.booking_id
  WHERE d.created_at > now() - interval '1 day'
    AND b.status NOT IN ('held', 'expired')
    AND b.id IS DISTINCT FROM _except
    AND (b.customer_id = _customer_id OR d.device_hash = _device_hash OR d.ip_hash = _ip_hash);

  IF account_day >= 5 OR device_day >= 5 THEN
    RETURN 'BOOKING_LIMIT_DAY';
  END IF;
  -- Phones on one mobile network share an address, so a connection gets far more room.
  IF account_hour >= 2 OR device_hour >= 2 OR ip_hour >= 15 THEN
    RETURN 'BOOKING_LIMIT_HOUR';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.booking_limit_reached(uuid, uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_limit_reached(uuid, uuid, text, text, uuid) TO service_role;

-- The real check: when a held time becomes a booking, one at a time per account and device, so
-- two taps or two tabs at the same instant cannot both pass.
CREATE OR REPLACE FUNCTION public.enforce_booking_limits()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  origin public.booking_devices;
  reached text;
BEGIN
  IF NEW.customer_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO origin FROM public.booking_devices WHERE booking_id = NEW.id;
  PERFORM pg_advisory_xact_lock(hashtextextended('booking-account:' || NEW.customer_id, 0));
  IF origin.device_hash IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('booking-device:' || origin.device_hash, 0));
  END IF;
  reached := public.booking_limit_reached(
    NEW.customer_id, NEW.business_id, origin.device_hash, origin.ip_hash, NEW.id);
  IF reached IS NOT NULL THEN
    RAISE EXCEPTION '%', reached;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_booking_limits() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_enforce_limits ON public.bookings;
CREATE TRIGGER bookings_enforce_limits BEFORE UPDATE OF status ON public.bookings
FOR EACH ROW
WHEN (OLD.status = 'held' AND NEW.status IN ('pending', 'confirmed'))
EXECUTE FUNCTION public.enforce_booking_limits();

-- ============================================================
-- 4. Lasting email addresses only
-- ============================================================
-- A rule for the domain, or for the one above it (mail.example.com follows example.com), always
-- wins, so a mistake is fixed from the admin pages. After that, names that give themselves away.
CREATE OR REPLACE FUNCTION public.classify_email_domain(_email text)
RETURNS public.email_domain_category
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  dom text := lower(split_part(coalesce(_email, ''), '@', 2));
  up text := dom;
  found public.email_domain_category;
BEGIN
  IF dom = '' THEN
    RETURN 'unknown_domain';
  END IF;
  WHILE position('.' IN up) > 0 LOOP
    SELECT category INTO found FROM public.email_domain_rules WHERE domain = up AND active LIMIT 1;
    IF found IS NOT NULL THEN
      RETURN found;
    END IF;
    up := substr(up, position('.' IN up) + 1);
  END LOOP;
  IF dom ~ '(mohmal|te?mp-?e?-?mail|mail-?temp|temporary|[0-9]+-?min(ute)?s?-?(e?mail|inbox)|minute-?mail|yopmail|disposable|trash-?mail|throw-?away|guerr?illa-?mail|mailinator|fake-?(e?mail|inbox)|burner-?mail|drop-?mail|emailondeck|getnada|sharklasers|maildrop|mailnesia|moakt|spam-?(box|mail|gourmet))' THEN
    RETURN 'disposable_email';
  END IF;
  RETURN 'unknown_domain';
END;
$$;
REVOKE ALL ON FUNCTION public.classify_email_domain(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.classify_email_domain(text) TO service_role;

-- handle_new_user() used to refuse these, until 20260824000000 rewrote it without that check.
-- On its own trigger the check cannot be lost that way again, and changing the address of an
-- account is covered too.
CREATE OR REPLACE FUNCTION public.refuse_throwaway_email()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.classify_email_domain(NEW.email) IN ('disposable_email', 'blocked_domain') THEN
    RAISE EXCEPTION 'Please use a valid email address that you can keep access to.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.refuse_throwaway_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS refuse_throwaway_email_insert ON auth.users;
CREATE TRIGGER refuse_throwaway_email_insert BEFORE INSERT ON auth.users
FOR EACH ROW WHEN (NEW.email IS NOT NULL)
EXECUTE FUNCTION public.refuse_throwaway_email();
DROP TRIGGER IF EXISTS refuse_throwaway_email_change ON auth.users;
CREATE TRIGGER refuse_throwaway_email_change BEFORE UPDATE OF email ON auth.users
FOR EACH ROW WHEN (NEW.email IS NOT NULL AND NEW.email IS DISTINCT FROM OLD.email)
EXECUTE FUNCTION public.refuse_throwaway_email();
