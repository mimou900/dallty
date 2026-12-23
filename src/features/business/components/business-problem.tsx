import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { DEFAULT_SEARCH } from "@/features/search/search-params";
import { useTranslation } from "@/lib/i18n/hooks";

/** Shown instead of a blank page when a shop can't be loaded. */
export function BusinessProblem({ reason }: { reason: "error" | "gone" }) {
  const { t: tc } = useTranslation("client");
  return (
    <main className="grid min-h-dvh place-items-center">
      <EmptyState
        prop="shop-closed"
        title={tc(
          reason === "gone" ? "this_shop_is_no_longer_available" : "we_couldnt_load_this_shop",
        )}
        subtitle={tc("the_link_may_be_out_of")}
        action={
          <Button asChild variant="lime" size="lg">
            <Link to="/search" search={DEFAULT_SEARCH}>
              {tc("browse_shops")}
            </Link>
          </Button>
        }
      />
    </main>
  );
}
