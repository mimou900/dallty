import { useEffect } from "react";
import { createFileRoute, Outlet, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Loader } from "@/components/icons";

import { WaitingDesk } from "@/features/desk/components/waiting-desk";
import { AdminShell } from "@/features/desk/components/admin-shell";
import { SimplePage } from "@/components/shared/simple-page";
import { Button } from "@/components/ui/button";
import { OtherAccountButton, SignedInAs } from "@/features/auth/components/signed-in-as";
import { chooseAccount } from "@/features/auth/chosen-account";
import { useAuth } from "@/features/auth/use-auth";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useMyJoinRequests, useMyPlaces } from "@/features/desk/queries/staff";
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
  "/admin/my-salons",
  "/admin/coupons",
];

/** Owner-only pages a platform admin has no use for (they own no business). */
const OWNER_ONLY = ["/admin/marketplace"];

function AdminLayout() {
  const { t } = useTranslation("desk");
  const { user, hasRole, loading, rolesLoading } = useAuth();
  const isPlatformAdmin = hasRole("super_admin") || hasRole("admin");
  const { isStaffOnly, isLoading: staffLoading } = useMyPlaces();
  const managedBusinesses = useManagedBusinesses();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const allowed =
    hasRole("business_owner") ||
    hasRole("specialist") ||
    hasRole("admin") ||
    hasRole("super_admin");

  // Asked to join a salon: they get their own side already, empty until the owner says yes.
  const asked = useMyJoinRequests(!loading && !rolesLoading && !allowed);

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

  if (loading || rolesLoading || (!allowed && asked.isLoading)) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Loader aria-hidden className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!allowed && asked.data?.some((r) => r.waiting))
    return (
      <AdminShell waiting>
        <WaitingDesk requests={asked.data} />
      </AdminShell>
    );

  if (!allowed) {
    // The account is shown right here, so opening or joining a salon does not ask about it again.
    const choose = () => user && chooseAccount(user.id);
    return (
      <SimplePage prop="shop" business>
        <h1 className="text-balance text-h1">{t("area_title")}</h1>
        <p className="mt-2 text-lg">{t("area_help")}</p>
        <div className="mt-6 space-y-3">
          {user && <SignedInAs user={user} />}
          <Button variant="lime" size="lg" className="w-full" asChild>
            <Link to="/business/signup" onClick={choose}>
              {t("new_create")}
            </Link>
          </Button>
          <Button variant="secondary" size="lg" className="w-full" asChild>
            <Link to="/staff/signup" onClick={choose}>
              {t("area_join")}
            </Link>
          </Button>
          <OtherAccountButton
            onSignedOut={() => void navigate({ to: "/business/login", replace: true })}
          />
        </div>
        <p className="mt-4 text-center">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            {t("client_side")}
          </Link>
        </p>
      </SimplePage>
    );
  }

  return (
    <AdminShell>
      <Outlet />
    </AdminShell>
  );
}
