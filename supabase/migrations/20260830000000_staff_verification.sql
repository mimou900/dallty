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
