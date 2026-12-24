import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { DEFAULT_SEARCH } from "@/features/search/search-params";
import { useTranslation } from "@/lib/i18n/hooks";

/** Shown instead of a blank page when a shop can't be loaded. */
export function BusinessProblem({
  reason,
  onRetry,
}: {
  reason: "error" | "gone";
  onRetry?: () => void;
}) {
  const { t: tc } = useTranslation("client");
  return (
    <main className="grid min-h-dvh place-items-center">
      <EmptyState
        prop="shop-closed"
        title={tc(
          reason === "gone" ? "this_shop_is_no_longer_available" : "we_couldnt_load_this_shop",
        )}
        subtitle={tc(reason === "gone" ? "the_link_may_be_out_of" : "check_your_connection")}
        action={
          <div className="flex flex-col gap-2">
            {onRetry && (
              <Button variant="lime" size="lg" onClick={onRetry}>
                {tc("try_again")}
              </Button>
            )}
            <Button asChild variant={onRetry ? "outline" : "lime"} size="lg">
              <Link to="/search" search={DEFAULT_SEARCH}>
                {tc("browse_shops")}
              </Link>
            </Button>
          </div>
        }
      />
    </main>
  );
}
