import { useEffect } from "react";
import { createFileRoute, Outlet, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Loader } from "@/components/icons";

import { AdminShell } from "@/features/desk/components/admin-shell";
import { SimplePage } from "@/components/shared/simple-page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useMyStaffRecord } from "@/features/desk/queries/staff";
import { useTranslation } from "@/lib/i18n/hooks";

export const Route = createFileRoute("/_authenticated/admin")({
  component: AdminLayout,
});

/** Pages a specialist (staff without owner rights) may open. */
const STAFF_ALLOWED = [
  "/admin/my-appointments",
  "/admin/availability",
  "/admin/calendar",
  "/admin/reviews",
];

/** Owner-only pages a platform admin has no use for (they own no business). */
const OWNER_ONLY = ["/admin/marketplace"];

function AdminLayout() {
  const { t } = useTranslation("desk");
  const { hasRole, loading, rolesLoading } = useAuth();
  const isPlatformAdmin = hasRole("super_admin") || hasRole("admin");
  const { isStaffOnly, isLoading: staffLoading } = useMyStaffRecord();
  const managedBusinesses = useManagedBusinesses();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const allowed =
    hasRole("business_owner") ||
    hasRole("specialist") ||
    hasRole("admin") ||
    hasRole("super_admin");

  const blockedForStaff =
    isStaffOnly && !STAFF_ALLOWED.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const blockedForPlatform =
    isPlatformAdmin && (pathname === "/admin" || OWNER_ONLY.includes(pathname));

  // A business owner who hasn't created a business yet (stale bookmark, back
  // button) always resumes the creation wizard instead of an empty /admin.
  const blockedForUnownedOwner =
    hasRole("business_owner") &&
    !isPlatformAdmin &&
    !managedBusinesses.isLoading &&
    (managedBusinesses.data?.length ?? 0) === 0;

  useEffect(() => {
    if (loading || rolesLoading || staffLoading || managedBusinesses.isLoading) return;
    if (blockedForUnownedOwner) {
      navigate({ to: "/business/signup", replace: true });
      return;
    }
    if (blockedForPlatform) {
      navigate({ to: "/admin/platform/overview", replace: true });
      return;
    }
    if (blockedForStaff) {
      navigate({ to: "/admin/my-appointments", replace: true });
    }
  }, [
    blockedForUnownedOwner,
    blockedForPlatform,
    blockedForStaff,
    loading,
    rolesLoading,
    staffLoading,
    managedBusinesses.isLoading,
    navigate,
  ]);

  if (loading || rolesLoading) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Loader aria-hidden className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <SimplePage prop="shop">
        <h1 className="text-balance text-h1">{t("area_title")}</h1>
        <div className="mt-6 space-y-3">
          <Button variant="lime" size="lg" className="w-full" asChild>
            <Link to="/business/signup">{t("new_create")}</Link>
          </Button>
          <Button variant="outline" size="lg" className="w-full" asChild>
            <Link to="/staff/signup">{t("area_join")}</Link>
          </Button>
        </div>
      </SimplePage>
    );
  }

  return (
    <AdminShell>
      <Outlet />
    </AdminShell>
  );
}
