import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, Image, Loader, Pencil, Star, Trash, X } from "@/components/icons";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PhotoViewer } from "@/features/business/components/photo-viewer";
import { useAuth } from "@/features/auth/use-auth";
import { signedUrl, uploadTo } from "@/lib/storage";
import { prepareImageForUpload } from "@/lib/image-upload";
import { useTranslation } from "@/lib/i18n/hooks";
import { useDateFormat } from "@/hooks/use-date-format";

type Review = {
  id: string;
  booking_id: string | null;
  customer_id: string;
  business_id: string;
  rating: number;
  body: string;
  photos: string[];
  owner_reply: string | null;
  owner_replied_at: string | null;
  is_hidden: boolean;
  created_at: string;
};

function Stars({
  value,
  onChange,
  size = "size-5",
}: {
  value: number;
  onChange?: (v: number) => void;
  size?: string;
}) {
  const { t: tc } = useTranslation("client");
  return (
    <div className="flex items-center gap-0.5" role={onChange ? "radiogroup" : undefined}>
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= value;
        const star = (
          <Star
            weight={filled ? "fill" : "regular"}
            className={`${size} ${filled ? "text-gold" : "text-muted-foreground"}`}
          />
        );
        if (!onChange) return <span key={n}>{star}</span>;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={tc("star", { v1: n, v2: n > 1 ? "s" : "" })}
            onClick={() => onChange(n)}
            className="press p-0.5"
          >
            {star}
          </button>
        );
      })}
    </div>
  );
}

function ReviewPhotos({ paths }: { paths: string[] }) {
  const { t: tc } = useTranslation("client");
  const [urls, setUrls] = useState<string[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all(paths.map((p) => signedUrl("review-photos", p))).then((list) => {
      if (!cancelled) setUrls(list.filter((u): u is string => Boolean(u)));
    });
    return () => {
      cancelled = true;
    };
  }, [paths]);

  if (!urls.length) return null;
  return (
    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {urls.map((url, i) => (
        <button
          key={url}
          type="button"
          onClick={() => setOpen(i)}
          aria-label={tc("open_photo", { v1: i + 1 })}
          className="size-24 shrink-0 overflow-hidden rounded-2xl"
        >
          <img src={url} alt="" loading="lazy" className="size-full object-cover" />
        </button>
      ))}
      <PhotoViewer
        photos={urls.map((src) => ({
          id: src,
          src,
          caption: tc("customer_photo_from_this_review"),
        }))}
        index={open}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

export function BusinessReviews({ businessId, isOwner }: { businessId: string; isOwner: boolean }) {
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [composing, setComposing] = useState(false);
  const [shown, setShown] = useState(4);

  const reviewsQuery = useQuery({
    queryKey: ["reviews", businessId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("*")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Review[];
    },
  });

  // A customer may review a booking they actually had at this business.
  const eligibleQuery = useQuery({
    queryKey: ["reviewable-bookings", businessId, user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("id, service_id, staff_id, starts_at, status")
        .eq("business_id", businessId)
        .eq("customer_id", user!.id)
        .in("status", ["completed", "confirmed"])
        .order("starts_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const reviews = reviewsQuery.data ?? [];
  const myReview = reviews.find((r) => r.customer_id === user?.id) ?? null;
  const eligibleBooking = eligibleQuery.data?.[0] ?? null;
  const canWrite = Boolean(user && eligibleBooking && !myReview);

  const average = reviews.length
    ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
    : 0;

  const breakdown = [5, 4, 3, 2, 1].map((n) => ({
    stars: n,
    count: reviews.filter((r) => r.rating === n).length,
  }));

  function resetForm() {
    setEditingId(null);
    setComposing(false);
    setRating(5);
    setBody("");
    setFiles([]);
  }

  const saveReview = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in to review");
      const uploaded = await Promise.all(
        files.map(async (f) => uploadTo("review-photos", user.id, await prepareImageForUpload(f))),
      );

      if (editingId) {
        const current = reviews.find((r) => r.id === editingId);
        const { error } = await supabase
          .from("reviews")
          .update({ rating, body: body.trim(), photos: [...(current?.photos ?? []), ...uploaded] })
          .eq("id", editingId);
        if (error) throw error;
        return;
      }

      if (!eligibleBooking) throw new Error("Only customers with a booking here can review");
      const { error } = await supabase.from("reviews").insert({
        booking_id: eligibleBooking.id,
        customer_id: user.id,
        business_id: businessId,
        staff_id: eligibleBooking.staff_id,
        service_id: eligibleBooking.service_id,
        rating,
        body: body.trim(),
        photos: uploaded,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reviews", businessId] });
      queryClient.invalidateQueries({ queryKey: ["business", businessId] });
      resetForm();
      toast.success(tc("thanks_for_your_review"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : tc("could_not_save")),
  });

  const deleteReview = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("reviews").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reviews", businessId] });
      queryClient.invalidateQueries({ queryKey: ["business", businessId] });
      toast.success(tc("review_deleted"));
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : tc("could_not_delete")),
  });

  const saveReply = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("reviews")
        .update({ owner_reply: replyText.trim(), owner_replied_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reviews", businessId] });
      setReplyFor(null);
      setReplyText("");
      toast.success(tc("reply_posted"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : tc("could_not_reply")),
  });

  const reportReview = useMutation({
    mutationFn: async (id: string) => {
      if (!user) throw new Error("Sign in to report a review");
      const { error } = await supabase
        .from("review_reports")
        .insert({ review_id: id, reporter_id: user.id, reason: "Reported from business page" });
      if (error) throw error;
    },
    onSuccess: () => toast.success(tc("thanks_our_team_will_take_a")),
    onError: (error) =>
      toast.error(
        error instanceof Error && error.message.includes("duplicate")
          ? tc("you_already_reported_this_review")
          : tc("could_not_report_this_review"),
      ),
  });

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border bg-card p-5">
        <div className="flex items-center gap-5">
          <div>
            <p className="text-4xl font-extrabold">{average ? average.toFixed(1) : "—"}</p>
            <Stars value={Math.round(average)} size="size-4" />
            <p className="mt-1 text-xs text-muted-foreground">
              {tc("review", { v1: reviews.length, v2: reviews.length === 1 ? "" : "s" })}
            </p>
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            {breakdown.map((row) => (
              <div key={row.stars} className="flex items-center gap-2">
                <span className="w-3 text-xs font-semibold text-muted-foreground">{row.stars}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
                  <span
                    className="block h-full rounded-full bg-gold"
                    style={{
                      width: reviews.length ? `${(row.count / reviews.length) * 100}%` : "0%",
                    }}
                  />
                </span>
                <span className="w-5 text-end text-xs text-muted-foreground">{row.count}</span>
              </div>
            ))}
          </div>
        </div>

        {canWrite && !composing && (
          <button
            type="button"
            onClick={() => setComposing(true)}
            className="press mt-4 min-h-11 w-full rounded-2xl bg-primary text-sm font-bold text-primary-foreground"
          >
            {tc("write_a_review")}
          </button>
        )}
        {!user && (
          <p className="mt-4 text-sm text-muted-foreground">{tc("sign_in_after_your_visit_to")}</p>
        )}
        {user && !eligibleBooking && !myReview && (
          <p className="mt-4 text-sm text-muted-foreground">
            {tc("reviews_open_up_once_youve_booked")}
          </p>
        )}
      </div>

      {(composing || editingId) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveReview.mutate();
          }}
          className="rounded-3xl border bg-card p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold">
              {editingId ? tc("edit_your_review") : tc("how_was_your_visit")}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              aria-label={tc("cancel")}
              className="press p-1"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-3">
            <Stars value={rating} onChange={setRating} size="size-7" />
          </div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder={tc("tell_others_about_the_service_the")}
            aria-label={tc("your_review")}
            className="field mt-3"
          />
          <label className="press mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border text-sm font-bold">
            <Image className="size-4" />
            {files.length
              ? tc("photo_selected", { v1: files.length, v2: files.length > 1 ? "s" : "" })
              : tc("add_photos")}
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))}
            />
          </label>
          <button
            type="submit"
            disabled={saveReview.isPending}
            className="press mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {saveReview.isPending && <Loader className="size-4 animate-spin" />}
            {editingId ? tc("save_changes") : tc("publish_review")}
          </button>
        </form>
      )}

      <div className="space-y-4">
        {reviews.slice(0, shown).map((review) => {
          const mine = review.customer_id === user?.id;
          return (
            <article key={review.id} className="rounded-3xl border bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Stars value={review.rating} size="size-4" />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {mine ? tc("your_review") : tc("verified_visit")} ·{" "}
                    {formatDate(new Date(review.created_at), "d MMM yyyy")}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {mine && (
                    <>
                      <button
                        type="button"
                        aria-label={tc("edit_review")}
                        onClick={() => {
                          setEditingId(review.id);
                          setComposing(false);
                          setRating(review.rating);
                          setBody(review.body);
                          setFiles([]);
                        }}
                        className="press grid size-9 place-items-center rounded-xl border border-border"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={tc("delete_review")}
                        onClick={() => deleteReview.mutate(review.id)}
                        className="press grid size-9 place-items-center rounded-xl border border-border"
                      >
                        <Trash className="size-4 text-destructive" />
                      </button>
                    </>
                  )}
                  {!mine && user && (
                    <button
                      type="button"
                      aria-label={tc("report_review")}
                      onClick={() => reportReview.mutate(review.id)}
                      className="press grid size-9 place-items-center rounded-xl border border-border"
                    >
                      <Flag className="size-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
              </div>

              {review.body && <p className="mt-3 text-pretty">{review.body}</p>}
              <ReviewPhotos paths={review.photos ?? []} />

              {review.owner_reply && (
                <div className="mt-4 rounded-2xl bg-muted p-4">
                  <p className="text-sm font-semibold text-foreground">
                    {tc("reply_from_the_business")}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed">{review.owner_reply}</p>
                </div>
              )}

              {isOwner && !review.owner_reply && (
                <div className="mt-4">
                  {replyFor === review.id ? (
                    <div className="space-y-2">
                      <textarea
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        rows={3}
                        maxLength={600}
                        aria-label={tc("your_reply")}
                        placeholder={tc("thank_your_guest_or_address_their")}
                        className="field"
                      />
                      <button
                        type="button"
                        onClick={() => saveReply.mutate(review.id)}
                        disabled={saveReply.isPending}
                        className="press min-h-10 w-full rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
                      >
                        {tc("post_reply")}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReplyFor(review.id)}
                      className="press min-h-10 w-full rounded-2xl border border-border text-sm font-bold"
                    >
                      {tc("reply_as_the_business")}
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {!reviews.length && !reviewsQuery.isLoading && (
          <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {tc("no_reviews_yet_be_the_first")}
          </p>
        )}
        {reviews.length > shown && (
          <Button variant="outline" className="w-full" onClick={() => setShown(reviews.length)}>
            {tc("show_all_count", { v1: reviews.length })}
          </Button>
        )}
      </div>
    </div>
  );
}
