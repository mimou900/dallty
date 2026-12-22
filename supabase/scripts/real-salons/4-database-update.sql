-- STEP 4. Run once, after step 3.
begin;
-- "Verified by Dallty" for professionals, with the same rule as salons: only the Dallty
-- team grants or removes it.
ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- staff is readable column by column (see 20260805213613); who verified stays private.
GRANT SELECT (is_verified, verified_at) ON public.staff TO anon, authenticated;

-- Owners write to staff directly from the browser, so the rule has to live here. Covers
-- INSERT too: a new row must not arrive already verified.
CREATE OR REPLACE FUNCTION public.guard_staff_verification()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_platform_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.is_verified OR NEW.verified_at IS NOT NULL OR NEW.verified_by IS NOT NULL THEN
      RAISE EXCEPTION 'Only the Dallty team can change verification';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.is_verified IS DISTINCT FROM OLD.is_verified
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.verified_by IS DISTINCT FROM OLD.verified_by THEN
    RAISE EXCEPTION 'Only the Dallty team can change verification';
  END IF;

  -- The badge vouches for one named person: it does not follow the row to another name.
  IF OLD.is_verified AND (
    NEW.full_name IS DISTINCT FROM OLD.full_name
    OR NEW.full_name_ar IS DISTINCT FROM OLD.full_name_ar
  ) THEN
    NEW.is_verified := false;
    NEW.verified_at := NULL;
    NEW.verified_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_staff_verification() FROM PUBLIC;

DROP TRIGGER IF EXISTS staff_guard_verification ON public.staff;
CREATE TRIGGER staff_guard_verification
BEFORE INSERT OR UPDATE ON public.staff
FOR EACH ROW EXECUTE FUNCTION public.guard_staff_verification();

-- "Send my salon for approval" always failed: get_marketplace_readiness() still called
-- get_business_availability_summary(uuid, integer), which
-- 20260818030000_branch_aware_availability_engine.sql dropped. It also looked for working hours
-- in staff_schedules, while the app saves them in staff_branch_schedules since
-- 20260818020000_branch_aware_schema_foundation.sql.
CREATE OR REPLACE FUNCTION public.get_marketplace_readiness(_salon_id uuid)
 RETURNS TABLE(profile_complete boolean, logo_uploaded boolean, location_set boolean, hours_set boolean, has_service boolean, has_specialist boolean, service_assigned boolean, working_hours_set boolean, future_availability boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT
    (b.name <> '' AND b.city <> '' AND COALESCE(b.business_phone, b.phone) IS NOT NULL
      AND b.business_email IS NOT NULL AND cardinality(b.categories) > 0),
    b.logo_url IS NOT NULL,
    (b.latitude IS NOT NULL AND b.longitude IS NOT NULL AND b.address IS NOT NULL),
    (b.opens_at IS NOT NULL AND b.closes_at IS NOT NULL),
    EXISTS (SELECT 1 FROM services sv WHERE sv.business_id = b.id AND sv.is_active),
    EXISTS (SELECT 1 FROM staff st WHERE st.business_id = b.id AND st.is_active),
    EXISTS (SELECT 1 FROM staff_services ss
            JOIN staff st ON st.id = ss.staff_id AND st.business_id = b.id AND st.is_active),
    EXISTS (SELECT 1 FROM staff_branch_schedules sc
            JOIN staff st ON st.id = sc.staff_id AND st.business_id = b.id AND st.is_active),
    EXISTS (SELECT 1
            FROM business_branches br
            CROSS JOIN LATERAL get_business_availability_summary(b.id, br.id, 14) g
            WHERE br.business_id = b.id AND br.status = 'active' AND g.open_slots > 0)
  FROM businesses b
  WHERE b.id = _salon_id
    AND (b.owner_id = auth.uid() OR is_platform_admin(auth.uid()));
$function$;

commit;
