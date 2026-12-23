import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "@/components/icons";
import { toast } from "sonner";

import { ListState, TextInput } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useMyStaffRecord } from "@/features/desk/queries/staff";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/reviews")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: ReviewsPage,
});

/** What clients say. The owner can thank them, or hide a bad-mannered one. */
function ReviewsPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const { isStaffOnly } = useMyStaffRecord();
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const [replying, setReplying] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const reviews = useQuery({
    queryKey: ["admin-reviews", ids],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("id, rating, body, owner_reply, is_hidden, created_at")
        .in("business_id", ids)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const rows = reviews.data ?? [];
  const visible = rows.filter((r) => !r.is_hidden);
  const average = visible.reduce((sum, r) => sum + r.rating, 0) / (visible.length || 1);

  async function save(
    id: string,
    values: { owner_reply?: string; owner_replied_at?: string; is_hidden?: boolean },
  ) {
    setBusy(true);
    const { error } = await supabase.from("reviews").update(values).eq("id", id);
    setBusy(false);
    if (error) return void toast.error(t("error"));
    toast.success(t("saved"));
    setReplying(null);
    void queryClient.invalidateQueries({ queryKey: ["admin-reviews"] });
  }

  if (!rows.length)
    return (
      <ListState
        query={{
          isLoading: businesses.isLoading || reviews.isLoading,
          isError: businesses.isError || reviews.isError,
          refetch: () => (businesses.isError ? businesses.refetch() : reviews.refetch()),
        }}
        empty={t("rev_empty")}
        prop="reviews"
      />
    );

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {visible.length > 0 && (
        <p className="flex items-center gap-3 rounded-3xl border bg-card p-5 text-4xl font-semibold">
          <Star weight="fill" className="size-9 text-gold" />
          {average.toFixed(1)}
          <span className="text-lg font-normal">{t("rev_count", { v1: visible.length })}</span>
        </p>
      )}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li
            key={r.id}
            className={cn("rounded-3xl border bg-card p-4", r.is_hidden && "bg-muted")}
          >
            <div className="flex items-center justify-between gap-3">
              <span role="img" aria-label={`${r.rating}/5`} className="flex gap-0.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    weight={n <= r.rating ? "fill" : "regular"}
                    className={cn("size-5", n <= r.rating ? "text-gold" : "opacity-40")}
                  />
                ))}
              </span>
              <span className="text-muted-foreground">
                {r.is_hidden ? t("svc_hidden") : show.shortDay(r.created_at)}
              </span>
            </div>
            {r.body && <p className="mt-2 text-lg">{r.body}</p>}
            {r.owner_reply && replying !== r.id && (
              <p className="mt-3 rounded-2xl bg-secondary p-3">
                <span className="block font-semibold">{t("rev_yours")}</span>
                {r.owner_reply}
              </p>
            )}
            {!isStaffOnly &&
              (replying === r.id ? (
                <div className="mt-3 space-y-3">
                  <TextInput label={t("rev_yours")} multiline value={text} onChange={setText} />
                  <Button
                    variant="default"
                    size="lg"
                    className="w-full"
                    disabled={busy || !text.trim()}
                    onClick={() =>
                      void save(r.id, {
                        owner_reply: text.trim(),
                        owner_replied_at: new Date().toISOString(),
                      })
                    }
                  >
                    {t("join_send")}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full"
                    onClick={() => setReplying(null)}
                  >
                    {t("back")}
                  </Button>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    variant={r.owner_reply ? "outline" : "lime"}
                    size="lg"
                    onClick={() => {
                      setReplying(r.id);
                      setText(r.owner_reply ?? "");
                    }}
                  >
                    {t(r.owner_reply ? "join_change" : "rev_reply")}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    onClick={() => void save(r.id, { is_hidden: !r.is_hidden })}
                  >
                    {t(r.is_hidden ? "rev_show" : "rev_hide")}
                  </Button>
                </div>
              ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
