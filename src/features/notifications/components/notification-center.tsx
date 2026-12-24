import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import {
  Bell,
  BellRing,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  CircleCheck,
  CircleX,
  Clock,
  Loader,
  CalendarPlus,
  type Icon,
} from "@/components/icons";
import { toast } from "sonner";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmptyState } from "@/components/shared/empty-state";
import { FullPage } from "@/components/ui/full-page";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { dateFnsLocaleFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

type NotificationRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
  deep_link: string | null;
};

type Tone = "primary" | "gold" | "destructive" | "lime" | "muted";

const TONE_CLASSES: Record<Tone, string> = {
  primary: "bg-primary-surface text-foreground",
  gold: "bg-gold/15 text-gold",
  destructive: "bg-destructive/10 text-destructive",
  lime: "bg-lime/30 text-foreground",
  muted: "bg-muted text-muted-foreground",
};

/** Icon + tone per notification `kind` (see notify_booking_audience() and friends in the
 * Postgres triggers) — falls back to a plain bell for anything not mapped, so a future kind
 * never renders broken. */
const KIND_VISUALS: Record<string, { icon: Icon; tone: Tone }> = {
  booking_created: { icon: CalendarCheck, tone: "primary" },
  booking_confirmed: { icon: CalendarCheck, tone: "primary" },
  booking_completed: { icon: CircleCheck, tone: "primary" },
  booking_cancelled: { icon: CalendarX, tone: "destructive" },
  booking_no_show: { icon: CircleX, tone: "destructive" },
  booking_rescheduled: { icon: CalendarClock, tone: "gold" },
  booking_reminder: { icon: BellRing, tone: "gold" },
  booking_pending_confirmation: { icon: Clock, tone: "gold" },
  waitlist_pending_confirmation: { icon: Clock, tone: "gold" },
  waitlist_auto_booked: { icon: CalendarCheck, tone: "primary" },
  waitlist_slot_open: { icon: CalendarPlus, tone: "lime" },
  staff_request_approved: { icon: CircleCheck, tone: "primary" },
  staff_request_rejected: { icon: CircleX, tone: "destructive" },
  staff_request_new: { icon: Clock, tone: "gold" },
  staff_services_changed: { icon: Bell, tone: "muted" },
};

/** These only carry a name. What happened is said in the reader's language. */
const TEAM_TEXT = {
  staff_request_approved: "team_approved",
  staff_request_rejected: "team_rejected",
  staff_request_new: "team_new",
  staff_services_changed: "team_services",
} as const;
const teamText = (kind: string) => TEAM_TEXT[kind as keyof typeof TEAM_TEXT] ?? null;

function visualFor(kind: string) {
  return KIND_VISUALS[kind] ?? { icon: Bell, tone: "muted" as Tone };
}

/** Bell + panel: bottom sheet on mobile, popover on desktop. */
export function NotificationCenter({
  className = "",
  variant = "default",
}: {
  className?: string;
  variant?: "default" | "glass";
}) {
  const { user } = useAuth();
  const { lang } = useLocale();
  const { t } = useTranslation("notifications");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const notificationsQuery = useQuery({
    queryKey: ["notifications", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, kind, title, body, read_at, created_at, deep_link")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data as NotificationRow[];
    },
  });

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel("notification-center")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const row = payload.new as NotificationRow;
          queryClient.invalidateQueries({ queryKey: ["notifications"] });
          queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
          queryClient.invalidateQueries({ queryKey: ["my-waitlist"] });
          const text = teamText(row.kind);
          toast(row.title, { description: text ? t(text) : row.body });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, queryClient]);

  const items = notificationsQuery.data ?? [];
  const unread = items.filter((n) => !n.read_at).length;

  async function markAllRead() {
    const ids = items.filter((n) => !n.read_at).map((n) => n.id);
    if (ids.length === 0) return;
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .in("id", ids);
    if (error) {
      toast.error(error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  /** Deep links are a convenience, never authorization (brief §57) — navigating here is
   * exactly the same as the user typing the URL themselves; the destination route's own
   * server-side/RLS check is what actually gates access to the booking. */
  async function openNotification(n: NotificationRow) {
    if (!n.read_at) {
      await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", n.id);
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
    if (n.deep_link) {
      setOpen(false);
      void navigate({ to: n.deep_link });
    }
  }

  const phone = useBreakpoint() === "mobile";

  if (!user) return null;

  // Opening the list marks everything as read, so there is no separate button for it.
  const trigger = (
    <button
      type="button"
      onClick={() => {
        void markAllRead();
        if (phone) setOpen(true);
      }}
      aria-label={unread > 0 ? `${t("title")}: ${unread} ${t("unread")}` : t("title")}
      className={`press relative grid shrink-0 place-items-center rounded-2xl text-foreground ${
        variant === "glass" ? "size-11 glass-soft" : "size-11 border border-border bg-card"
      } ${className}`}
    >
      <Bell className="size-[1.05rem]" />
      {unread > 0 && (
        <span className="absolute -end-1 -top-1 grid min-w-5 place-items-center rounded-full bg-[#e0162b] px-1 text-xs font-bold leading-5 text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </button>
  );

  const list = (
    <div className="space-y-1.5 overflow-y-auto overscroll-contain">
      {notificationsQuery.isLoading ? (
        <p className="flex items-center gap-2 px-3 py-8 text-sm text-muted-foreground">
          <Loader className="size-4 animate-spin" /> {t("loading")}
        </p>
      ) : items.length === 0 ? (
        <EmptyState prop="no-alerts" title={t("empty")} />
      ) : (
        items.map((n) => {
          const { icon: Icon, tone } = visualFor(n.kind);
          const text = teamText(n.kind);
          return (
            <article
              key={n.id}
              role={n.deep_link ? "button" : undefined}
              tabIndex={n.deep_link ? 0 : undefined}
              onClick={() => openNotification(n)}
              onKeyDown={(e) => {
                if (n.deep_link && (e.key === "Enter" || e.key === " ")) openNotification(n);
              }}
              className={`relative rounded-2xl border px-3 py-3 ${n.deep_link ? "cursor-pointer" : ""} ${
                n.read_at ? "border-border/60 bg-card/40" : "border-[#0095f6]/30 bg-[#0095f6]/8"
              }`}
            >
              {!n.read_at && (
                <span className="absolute start-1.5 top-1.5 size-1.5 rounded-full bg-[#0095f6]" />
              )}
              <div className="flex items-start gap-3">
                <div
                  className={`grid size-9 shrink-0 place-items-center rounded-full ${TONE_CLASSES[tone]}`}
                >
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold leading-snug">{n.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {text ? t(text) : n.body}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(n.created_at), {
                      addSuffix: true,
                      locale: dateFnsLocaleFor(lang),
                    })}
                  </p>
                </div>
              </div>
            </article>
          );
        })
      )}
    </div>
  );

  // Salon pages open everything as a page; the client side keeps its sheets.
  if (phone && variant === "default") {
    return (
      <>
        {trigger}
        <FullPage open={open} onOpenChange={setOpen} title={t("title")} className="pb-6">
          {list}
        </FullPage>
      </>
    );
  }
  if (phone) {
    return (
      <>
        {trigger}
        <ResponsiveSheet open={open} onOpenChange={setOpen} title={t("title")} tall>
          {list}
        </ResponsiveSheet>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-3">
        <p className="text-h3 px-1 pb-2">{t("title")}</p>
        <div className="max-h-96 overflow-y-auto">{list}</div>
      </PopoverContent>
    </Popover>
  );
}
