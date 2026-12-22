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
