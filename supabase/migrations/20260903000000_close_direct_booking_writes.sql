-- The app only creates bookings through server functions, which check that the customer, branch
-- and specialist belong to the salon. These rules close the direct database route around them.

-- 1. Nobody signed in inserts a booking directly. Server functions (service_role) still do.
DROP POLICY IF EXISTS "Staff and owners create bookings for their business" ON public.bookings;
REVOKE INSERT ON public.bookings FROM anon, authenticated;

-- 2. Nobody signed in moves a booking to another customer or another salon.
CREATE OR REPLACE FUNCTION public.guard_bookings_identity()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (NEW.customer_id IS DISTINCT FROM OLD.customer_id
          OR NEW.business_id IS DISTINCT FROM OLD.business_id)
  THEN
    RAISE EXCEPTION 'The customer and the business of a booking cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_bookings_identity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_guard_identity ON public.bookings;
CREATE TRIGGER bookings_guard_identity BEFORE UPDATE OF customer_id, business_id ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_bookings_identity();

-- 3. A team member is only linked to branches and services of their own salon.
CREATE OR REPLACE FUNCTION public.guard_staff_link()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  staff_business uuid;
  target_business uuid;
BEGIN
  SELECT business_id INTO staff_business FROM public.staff WHERE id = NEW.staff_id;
  IF TG_TABLE_NAME = 'staff_branches' THEN
    SELECT business_id INTO target_business FROM public.business_branches WHERE id = NEW.branch_id;
  ELSE
    SELECT business_id INTO target_business FROM public.services WHERE id = NEW.service_id;
  END IF;
  IF staff_business IS DISTINCT FROM target_business THEN
    RAISE EXCEPTION 'This team member belongs to another business';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_staff_link() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS staff_branches_guard_link ON public.staff_branches;
CREATE TRIGGER staff_branches_guard_link BEFORE INSERT OR UPDATE ON public.staff_branches
  FOR EACH ROW EXECUTE FUNCTION public.guard_staff_link();
DROP TRIGGER IF EXISTS staff_services_guard_link ON public.staff_services;
CREATE TRIGGER staff_services_guard_link BEFORE INSERT OR UPDATE ON public.staff_services
  FOR EACH ROW EXECUTE FUNCTION public.guard_staff_link();
