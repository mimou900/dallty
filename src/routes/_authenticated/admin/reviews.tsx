import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/dallty/empty-state";
import { RatingLine } from "@/components/dallty/profile-kit";
import { Choices, DeskHeader, ListLoading, LoadFailed } from "@/components/desk/desk-ui";
import { Button } from "@/components/ui/button";
import { useDateFormat } from "@/hooks/use-date-format";
import { supabase } from "@/integrations/supabase/client";
import { useDesk } from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/reviews")({
  head: () => ({ meta: [{ title: "Reviews — Dallty" }] }),
  component: ReviewsPage,
});

type Show = "all" | "unanswered" | "hidden";
type Review = {
  id: string;
  rating: number;
  body: string;
  owner_reply: string | null;
  is_hidden: boolean;
  report_count: number;
  created_at: string;
};

function ReviewsPage() {
  const { t } = useTranslation("desk");
  const { business, isStaffOnly, staffId } = useDesk();
  const [show, setShow] = useState<Show>("all");
  const query = useQuery({
    queryKey: ["admin-reviews", business?.id, isStaffOnly ? staffId : null],
    enabled: Boolean(business) && (!isStaffOnly || Boolean(staffId)),
    queryFn: async () => {
      let q = supabase
        .from("reviews")
        .select("id, rating, body, owner_reply, is_hidden, report_count, created_at")
        .eq("business_id", business!.id);
      if (isStaffOnly) q = q.eq("staff_id", staffId!);
      const { data, error } = await q.order("created_at", { ascending: false });
      if (error) throw error;
      return data as Review[];
    },
  });
  const all = query.data ?? [];
  const visible = all.filter((r) => !r.is_hidden);
  const average = visible.reduce((sum, r) => sum + r.rating, 0) / (visible.length || 1);
  const rows = all.filter((r) =>
    show === "hidden" ? r.is_hidden : !r.is_hidden && (show === "all" || !r.owner_reply),
  );

  return (
    <>
      <DeskHeader
        title={t("nav_reviews")}
        subtitle={query.data && <RatingLine rating={average} count={visible.length} />}
      />
      {!isStaffOnly && all.length > 0 && (
        <Choices
          className="mb-5"
          label={t("nav_reviews")}
          value={show}
          onChange={setShow}
          options={(["all", "unanswered", "hidden"] as const).map((s) => ({
            value: s,
            label: t(`reviews_${s}`),
          }))}
        />
      )}
      {query.isError ? (
        <LoadFailed onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <ListLoading />
      ) : !rows.length ? (
        <EmptyState prop="celebrate" title={t("no_reviews")} subtitle={t("no_reviews_help")} />
      ) : (
        <ul className="max-w-3xl divide-y rounded-3xl border bg-card px-4">
          {rows.map((r) => (
            <ReviewItem key={r.id} review={r} canAnswer={!isStaffOnly} />
          ))}
        </ul>
      )}
    </>
  );
}

function ReviewItem({ review: r, canAnswer }: { review: Review; canAnswer: boolean }) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const queryClient = useQueryClient();
  const [writing, setWriting] = useState(false);
  const [reply, setReply] = useState(r.owner_reply ?? "");
  const save = useMutation({
    mutationFn: async (patch: { owner_reply: string } | { is_hidden: boolean }) => {
      const { error } = await supabase
        .from("reviews")
        .update(
          "owner_reply" in patch ? { ...patch, owner_replied_at: new Date().toISOString() } : patch,
        )
        .eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: (_, patch) => {
      setWriting(false);
      toast.success(
        "owner_reply" in patch
          ? t("reply_saved")
          : t(patch.is_hidden ? "review_hidden" : "review_shown"),
      );
      void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
    },
    onError: () => toast.error(t("err_generic")),
  });
  return (
    <li className="py-5">
      <div className="flex items-center justify-between gap-3">
        <span role="img" aria-label={t("stars", { n: r.rating })} className="flex gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              className={cn("size-5", n <= r.rating ? "fill-gold text-gold" : "text-border")}
            />
          ))}
        </span>
        <span className="text-sm text-muted-foreground">
          {fd(new Date(r.created_at), "d MMM yyyy")}
        </span>
      </div>
      {r.body && <p className="mt-2 whitespace-pre-line">{r.body}</p>}
      {r.report_count > 0 && <p className="mt-2 text-sm text-destructive">{t("reported")}</p>}
      {r.owner_reply && !writing && (
        <div className="mt-3 rounded-2xl bg-secondary p-4">
          <p className="text-sm font-semibold">{t("your_reply")}</p>
          <p className="mt-1 whitespace-pre-line">{r.owner_reply}</p>
        </div>
      )}
      {canAnswer &&
        (writing ? (
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (reply.trim()) save.mutate({ owner_reply: reply.trim() });
            }}
          >
            <textarea
              rows={3}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              aria-label={t("your_reply")}
              placeholder={t("reply_hint")}
              className="field"
            />
            <div className="flex gap-2">
              <Button type="submit" variant="lime" disabled={!reply.trim() || save.isPending}>
                {t("send_reply")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setWriting(false)}>
                {t("go_back")}
              </Button>
            </div>
          </form>
        ) : (
          <div className="-ms-3 mt-2 flex gap-1">
            <Button variant="ghost" className="px-3" onClick={() => setWriting(true)}>
              {t(r.owner_reply ? "edit_reply" : "reply")}
            </Button>
            <Button
              variant="ghost"
              className="px-3 text-muted-foreground"
              disabled={save.isPending}
              onClick={() => save.mutate({ is_hidden: !r.is_hidden })}
            >
              {t(r.is_hidden ? "show_review" : "hide_review")}
            </Button>
          </div>
        ))}
    </li>
  );
}
