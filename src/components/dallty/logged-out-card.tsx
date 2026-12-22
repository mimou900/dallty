import { Link, type LinkProps } from "@tanstack/react-router";

import { EmptyState } from "@/components/dallty/empty-state";
import type { PropName } from "@/components/dallty/prop-image";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/hooks";

/**
 * Shown on pages that are personal-to-an-account (Bookings, Favorites) when
 * the visitor isn't signed in — instead of the `_authenticated` layout's
 * hard `beforeLoad` redirect to `/auth`, these two routes are intentionally
 * NOT nested under that layout (see their own route files) so an anonymous
 * visitor can land here directly and choose to sign in, rather than being
 * bounced before ever seeing the page they asked for.
 */
export function LoggedOutCard({
  prop,
  title,
  subtitle,
  nextPath,
}: {
  prop: PropName;
  title: string;
  subtitle: string;
  /** Where `/auth` sends them back to after signing in. */
  nextPath: LinkProps["to"];
}) {
  const { t } = useTranslation("common");
  return (
    <EmptyState
      prop={prop}
      title={title}
      subtitle={subtitle}
      action={
        <Button asChild variant="accent" size="lg">
          <Link to="/auth" search={{ next: nextPath }}>
            {t("sign_in")}
          </Link>
        </Button>
      }
    />
  );
}
