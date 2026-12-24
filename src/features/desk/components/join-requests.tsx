import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Hourglass } from "@/components/icons";

import { cancelJoin } from "@/features/desk/api/staff-access.functions";
import type { useMyJoinRequests } from "@/features/desk/queries/staff";
import { Problem } from "@/features/desk/components/form-parts";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

type Requests = NonNullable<ReturnType<typeof useMyJoinRequests>["data"]>;

/** The salons a professional asked to join, and where each request stands. */
export function JoinRequests({ requests, className }: { requests: Requests; className?: string }) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: (requestId: string) => cancelJoin({ data: { requestId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["my-join-requests"] }),
  });
  return (
    <ul className={cn("space-y-3", className)}>
      {requests.map((r) => (
        <li
          key={r.id}
          className={cn(
            "flex items-center gap-3 rounded-3xl p-4",
            r.waiting ? "bg-wait text-wait-foreground" : "bg-secondary",
          )}
        >
          {r.waiting && <Hourglass aria-hidden className="size-6 shrink-0" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-semibold">{r.salon}</span>
            <span className="block">{t(r.waiting ? "join_wait_sub" : "join_said_no")}</span>
          </span>
          {r.waiting && (
            <button
              type="button"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(r.id)}
              className="min-h-11 shrink-0 px-1 font-semibold underline underline-offset-4"
            >
              {t("join_cancel")}
            </button>
          )}
        </li>
      ))}
      <Problem message={cancel.isError ? "error" : null} />
    </ul>
  );
}
