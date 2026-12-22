import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery, useQueries, useQueryClient, useMutation } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { z } from "zod";
import {
  Apple,
  ArrowLeft,
  BadgeCheck,
  BellRing,
  CalendarDays,
  Check,
  Clock,
  CreditCard,
  Loader2,
  Share2,
  ShieldAlert,
  Smartphone,
  Star,
  TriangleAlert,
  Wallet,
  Wifi,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { formatMoney, formatInTimezone } from "@/lib/countries";
import { savePendingBooking, readPendingBooking, clearPendingBooking } from "@/lib/pending-booking";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { EmptyState } from "@/components/dallty/empty-state";
import { DEFAULT_SEARCH } from "@/lib/search-params";
import { BottomNav } from "@/components/dallty/bottom-nav";
import { LanguageSwitcher } from "@/components/dallty/language-switcher";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { FavoriteButton } from "@/components/dallty/favorite-button";
import { BusinessReviews } from "@/components/dallty/business-reviews";
import { BusinessProfileHero } from "@/components/dallty/business-profile-hero";
import { BusinessProfileNav } from "@/components/dallty/business-profile-nav";
import { BusinessDescription } from "@/components/dallty/business-description";
import { BusinessServices } from "@/components/dallty/business-services";
import { BusinessTeam } from "@/components/dallty/business-team";
import { BusinessPortfolio } from "@/components/dallty/business-portfolio";
import { BusinessOtherInfo } from "@/components/dallty/business-about";
import type { BranchHoursRow } from "@/lib/business-hours";
import { StaffDetailDrawer } from "@/components/dallty/staff-detail-drawer";
import { BusinessPageSkeleton } from "@/components/dallty/skeletons";
import {
  AvailabilityCalendar,
  type DayAvailability,
} from "@/components/dallty/availability-calendar";
import { PhoneField, type PhoneFieldValue } from "@/components/dallty/phone-field";
import { guessCountryCode, isValidE164, splitE164, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry, useCategories } from "@/lib/reference-data";
import { useLocale } from "@/lib/i18n";
import {
  getBusinessPublicStaff,
  getBusinessAvailabilityOverview,
  getStaffDayAvailability,
  getAvailableSlots,
  checkPromoCode,
} from "@/lib/business-detail.functions";
import {
  createBookingHold,
  confirmBookingHold,
  cancelBookingHold,
} from "@/lib/booking-engine.functions";
import { useDateFormat } from "@/hooks/use-date-format";

export const Route = createFileRoute("/business/$businessSlug")({
  beforeLoad: async ({ params }) => {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data: live } = await supabase
      .from("businesses")
      .select("id")
      .eq("slug", params.businessSlug)
      .maybeSingle();
    if (live) return;

    const { data: retired } = await supabase
      .from("business_slug_redirects")
      .select("business_id")
      .eq("old_slug", params.businessSlug)
      .maybeSingle();
    if (!retired) return; // Let the component's own 404 handling take over.

    const { data: current } = await supabase
      .from("businesses")
      .select("slug")
      .eq("id", retired.business_id)
      .maybeSingle();
    if (!current) return;

    await supabase.rpc("bump_slug_redirect_hit", { _old_slug: params.businessSlug });

    const { redirect } = await import("@tanstack/react-router");
    throw redirect({
      to: "/business/$businessSlug",
      params: { businessSlug: current.slug },
      statusCode: 301,
    });
  },
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    book?: boolean;
    tab?: "overview" | "book" | "reviews";
    service?: string;
    staff?: string;
  } => ({
    book: search.book === true || search.book === "true" ? true : undefined,
    tab:
      search.tab === "overview" || search.tab === "book" || search.tab === "reviews"
        ? search.tab
        : undefined,
    // "Book again" from a past appointment (see bookings.tsx) — pre-selects the same
    // service/specialist, never trusted further than that: the normal Service/Specialist
    // steps still just highlight whichever of these matches a real, currently-bookable
    // option, so a stale or deleted id from an old booking silently falls back to no
    // selection instead of ever being sent straight to the server.
    service: typeof search.service === "string" ? search.service : undefined,
    staff: typeof search.staff === "string" ? search.staff : undefined,
  }),
  errorComponent: () => <BusinessProblem reason="error" />,
  notFoundComponent: () => <BusinessProblem reason="gone" />,
  head: () => ({
    meta: [
      { title: "Shop details & booking — Dallty" },
      {
        name: "description",
        content:
          "See services, prices, opening hours and location for this shop, then book your appointment with live availability.",
      },
      { property: "og:title", content: "Shop details & booking — Dallty" },
      {
        property: "og:description",
        content: "Services, prices, hours, location and instant booking on Dallty.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BookingFlow,
});

const STEP_KEYS = [
  "step_service",
  "step_specialist",
  "step_date",
  "step_time",
  "step_info",
  "step_payment",
  "step_confirm",
] as const;

/**
 * Maps the server's machine-readable booking error codes (booking-engine.functions.ts
 * BOOKING_ERROR_CODES) to a localized, customer-facing message (en/fr/ar via booking.json's
 * "hold" namespace). Never shows a raw error, RPC name, or Postgres detail to the customer —
 * an unrecognized code (including a bare network failure) falls back to a generic message
 * rather than leaking internals.
 */
/**
 * Pulls a clean BOOKING_ERROR_CODES string out of a rejected mutation. The server throws
 * plain `new Error("HOLD_EXPIRED")`-style codes, but depending on how the response crossed
 * the server-fn RPC boundary, `error.message` sometimes arrives as a JSON-stringified
 * payload (`{"message":"HOLD_EXPIRED",...}`) instead of the bare code — when that happened,
 * the raw JSON blob never matched any switch case, silently fell through to the
 * "NETWORK_ERROR" default below, and showed "check your internet" for what was actually a
 * real, specific booking error (expired hold, unavailable slot, etc.) with the customer
 * still fully connected. Unwrap one layer of JSON before giving up.
 */
function extractBookingErrorCode(error: unknown): string {
  // A real fetch-layer failure — the request never reached the server at all — is the one
  // case "check your internet" is actually true for.
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) {
    return "NETWORK_ERROR";
  }
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as { message?: unknown };
      if (typeof parsed.message === "string" && parsed.message) return parsed.message;
    } catch {
      /* not JSON — use the raw string as-is */
    }
  }
  return trimmed || "UNKNOWN_ERROR";
}

function bookingErrorMessage(
  code: string,
  tb: (key: NamespaceKeyMap["booking"]) => string,
): string {
  switch (code) {
    case "SLOT_UNAVAILABLE":
      return tb("hold.error_slot_unavailable");
    case "HOLD_EXPIRED":
      return tb("hold.error_hold_expired");
    case "BOOKING_NOT_FOUND":
      return tb("hold.error_booking_not_found");
    case "UNAUTHORIZED_BOOKING":
      return tb("hold.error_unauthorized");
    case "BOOKING_ALREADY_CONFIRMED":
      return tb("hold.error_already_confirmed");
    case "SPECIALIST_UNAVAILABLE":
      return tb("hold.error_specialist_unavailable");
    case "NO_ELIGIBLE_SPECIALIST":
      return tb("hold.error_no_eligible_specialist");
    case "BUSINESS_CLOSED":
      return tb("hold.error_business_closed");
    case "BOOKING_HORIZON_EXCEEDED":
      return tb("hold.error_horizon_exceeded");
    case "MINIMUM_NOTICE_REQUIRED":
      return tb("hold.error_minimum_notice");
    case "BOOKING_LIMIT_REACHED":
      return tb("hold.error_limit_reached");
    case "INVALID_BOOKING_CONTEXT":
      return tb("hold.error_invalid_context");
    case "CUSTOMER_ACCOUNT_REQUIRED":
      return tb("hold.error_customer_account_required");
    case "NETWORK_ERROR":
      return tb("hold.error_network");
    default:
      return tb("hold.error_generic");
  }
}

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "book", label: "Book" },
  { id: "reviews", label: "Reviews" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** Shown instead of a blank page when a shop can't be loaded. */
function BusinessProblem({ reason }: { reason: "error" | "gone" }) {
  const { t: tc } = useTranslation("client");
  return (
    <main className="grid min-h-dvh place-items-center">
      <EmptyState
        prop="shop"
        title={tc(
          reason === "gone" ? "this_shop_is_no_longer_available" : "we_couldnt_load_this_shop",
        )}
        subtitle={tc("the_link_may_be_out_of")}
        action={
          <Button asChild size="lg">
            <Link to="/search" search={DEFAULT_SEARCH}>
              {tc("browse_shops")}
            </Link>
          </Button>
        }
      />
    </main>
  );
}

function BookingFlow() {
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const steps = STEP_KEYS.map((key) => tc(key));
  const { businessSlug } = Route.useParams();
  const navigate = useNavigate();
  const router = useRouter();
  // Whether this page has app history behind it in this tab, i.e. the customer clicked
  // here from somewhere in Dallty rather than opening a shared link directly. A direct
  // link gets a quieter, shareable-looking header (no language switcher/rating pill) —
  // there's no "back into the app" for it to lead back to anyway.
  const cameFromApp = router.history.canGoBack();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const { data: categories } = useCategories();
  const { lang } = useLocale();
  const { t } = useTranslation("common");
  const { t: tb } = useTranslation("booking");

  const {
    book: bookIntent,
    tab: tabParam,
    service: rebookServiceId,
    staff: rebookStaffId,
  } = Route.useSearch();
  // Tab lives in the URL so deep links, refreshes and the back button all work.
  const tab: TabId = tabParam ?? (bookIntent ? "book" : "overview");
  const setTab = (id: TabId) =>
    navigate({
      to: "/business/$businessSlug",
      params: { businessSlug },
      search: (prev) => ({ ...prev, tab: id }),
    });
  const [step, setStep] = useState(0);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [day, setDay] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [slot, setSlot] = useState<string | null>(null);
  // How far ahead the date picker's "next 30 days" paging has moved past today. Reset
  // whenever the specialist/service changes so a new selection starts back at today
  // instead of stranding the customer on a page from an unrelated availability window.
  const [dayWindowOffset, setDayWindowOffset] = useState(0);
  useEffect(() => {
    setDayWindowOffset(0);
  }, [staffId, serviceId]);
  // Set when the customer left to sign in with a slot already chosen.
  const [autoConfirm, setAutoConfirm] = useState(false);
  const restored = useRef(false);
  // Team-member full-profile drawer, opened from the Overview tab's "Team" section.
  const [staffDrawerId, setStaffDrawerId] = useState<string | null>(null);

  // Coming back from sign-in, OR just recovering from a plain refresh/dropped connection
  // while already signed in: pick the booking up as close as possible to where it was left,
  // never a dead restart from Service.
  useEffect(() => {
    if (authLoading || restored.current) return;
    restored.current = true;
    const pending = readPendingBooking(businessSlug);
    if (!pending) {
      if (rebookServiceId) {
        setServiceId(rebookServiceId);
        if (rebookStaffId) setStaffId(rebookStaffId);
        setTab("book");
        setStep(rebookStaffId ? 2 : 1);
      }
      return;
    }
    if (pending.serviceId) setServiceId(pending.serviceId);
    if (pending.staffId) setStaffId(pending.staffId);
    if (pending.day) setDay(pending.day);
    if (pending.slot) setSlot(pending.slot);
    setTab("book");
    const canAutoConfirm = Boolean(pending.autoConfirm && pending.slot && user);
    if (canAutoConfirm) {
      // Left signed out with a slot already chosen and ready to go — resume and confirm
      // automatically, the same "finish what I started before the sign-in detour" promise
      // this mechanism has always made. Keep the intent stored until the booking actually
      // lands, so a refresh during confirmation resumes instead of losing the slot.
      setStep(4);
      setAutoConfirm(true);
      toast.info(tc("signed_in_confirming_your_booking"));
    } else if (user) {
      // Already signed in — this is a plain refresh/reconnect, not a sign-in detour. Never
      // silently confirm on their behalf; just land as close as possible to where they were.
      // Anything past "Your Info" needs a real hold, which any refresh always loses along with
      // all other component state — step 4 recreates one automatically (see the
      // auto-create-hold effect near createHold's declaration) and the identityComplete effect
      // advances straight back to Payment the moment it lands, so this is at most one extra
      // beat on the way back, never a dead end.
      setStep(Math.min(pending.step, 4));
      clearPendingBooking();
    } else {
      // Signed out, not a resume-and-confirm — land on the actual step they'd reached, never
      // jump ahead of a selection they hadn't made yet (e.g. no specialist chosen shouldn't
      // skip straight to Time). Capped at 4: past that needs a signed-in session either way,
      // which is exactly what step 4 itself asks for.
      setStep(Math.min(pending.step, 4));
      clearPendingBooking();
      toast.info(tc("picked_up_where_you_left_off"));
    }
  }, [businessSlug, authLoading, user, rebookServiceId, rebookStaffId]);

  function stashBooking() {
    savePendingBooking({
      businessId: businessSlug,
      serviceId,
      staffId,
      day,
      slot,
      step,
      // Only meaningful for the signed-out -> OAuth round trip ("I'd already decided, confirm
      // automatically once I'm back") — never set while already signed in, where the same
      // mechanism now also runs just to survive a plain refresh; auto-confirming someone's
      // booking behind their back because their connection blipped would be a real regression.
      autoConfirm: Boolean(!user && slot && serviceId && staffId && step >= 4),
    });
  }

  // Keep the choice mirrored to storage continuously — both signed out (so signing in from
  // anywhere comes back to this exact slot) and signed in (so an accidental refresh or a
  // dropped connection mid-flow doesn't throw away service/specialist/date/slot progress).
  useEffect(() => {
    if (authLoading || !restored.current) return;
    if (!serviceId && !staffId && !slot) return;
    stashBooking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading, businessSlug, serviceId, staffId, day, slot, step]);

  const businessQuery = useQuery({
    queryKey: ["business", businessSlug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select(
          "id, owner_id, name, name_ar, description, description_ar, area, area_ar, city, image_url, rating, review_count, price_range, distance_km, opens_at, closes_at, instant_booking, is_active, created_at, amenities, languages, awards, certifications, brands, cancellation_policy, cancellation_policy_ar, house_rules, house_rules_ar, owner_story, owner_story_ar, faq, video_tour_url, instagram_url, tiktok_url, address, status, business_type, categories, website_url, facebook_url, country, district, postal_code, maps_url, employee_count, branch_count, logo_url, cover_url, is_listed, is_verified, country_code, currency, timezone, require_deposit, deposit_percent",
        )
        .eq("slug", businessSlug)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    // A missing shop should show its own screen straight away, not spin.
    retry: 1,
    staleTime: 60_000,
  });

  const business = businessQuery.data;

  // Every booking must resolve to a specific branch, chosen explicitly by the customer when a
  // business has more than one (Business -> Branch -> Services -> ...). A single-branch
  // business — every real business today — skips the branch screen entirely.
  const branchesQuery = useQuery({
    queryKey: ["branches", business?.id],
    enabled: Boolean(business?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("business_branches")
        .select("id, name, is_main, city, address, latitude, longitude")
        .eq("business_id", business!.id)
        .eq("status", "active")
        .order("is_main", { ascending: false });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });

  const branches = useMemo(() => branchesQuery.data ?? [], [branchesQuery.data]);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const needsBranchChoice = branches.length > 1;

  // Auto-skip: a single-branch business never shows the branch step at all.
  useEffect(() => {
    if (needsBranchChoice || !branches.length || selectedBranchId) return;
    setSelectedBranchId(branches[0].id);
  }, [needsBranchChoice, branches, selectedBranchId]);

  const branchId = needsBranchChoice ? (selectedBranchId ?? undefined) : branches[0]?.id;
  const activeBranch = branches.find((b) => b.id === branchId);

  // Real per-day hours for the Business Profile page's Opening Hours section AND the hero's
  // "Open until…" summary line — one query, shared by both (business-hours-location.tsx /
  // business-profile-hero.tsx), not two independent fetches of the same table.
  const branchHoursQuery = useQuery({
    queryKey: ["branch-hours", branchId],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("branch_hours")
        .select("weekday, opens_at, closes_at")
        .eq("branch_id", branchId!);
      if (error) throw error;
      return data as BranchHoursRow[];
    },
  });
  const branchHours = branchHoursQuery.data ?? [];

  function startBooking() {
    setStep(0);
    setTab("book");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const servicesQuery = useQuery({
    queryKey: ["services", business?.id],
    enabled: Boolean(business?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("*")
        .eq("business_id", business!.id)
        .eq("is_active", true)
        .order("price");
      if (error) throw error;
      return data;
    },
  });

  const prices = (servicesQuery.data ?? []).map((x) => Number(x.discount_price ?? x.price));
  const fromPrice = prices.length > 0 ? Math.min(...prices) : null;

  const staffQuery = useQuery({
    queryKey: ["staff", business?.id],
    enabled: Boolean(business?.id),
    queryFn: async () => getBusinessPublicStaff({ data: { businessId: business!.id } }),
  });

  /**
   * Open-slot counts for every specialist ↔ service pair over the next two
   * weeks, so we can show what's really bookable instead of an empty time step.
   */
  const availabilityQuery = useQuery({
    queryKey: ["availability-summary", business?.id, branchId],
    enabled: Boolean(business?.id && branchId),
    queryFn: async () =>
      getBusinessAvailabilityOverview({
        data: { businessId: business!.id, branchId: branchId!, days: 14 },
      }),
  });

  const availability = availabilityQuery.data ?? [];

  /** Availability of one specialist for one service. */
  const pairInfo = (staff: string, service: string | null) =>
    service
      ? availability.find((a) => a.staff_id === staff && a.service_id === service)
      : undefined;

  /** Bookability of a service across every specialist who performs it. */
  const serviceInfo = (service: string) => {
    const rows = availability.filter((a) => a.service_id === service);
    return {
      specialists: rows.length,
      withHours: rows.filter((r) => r.has_schedule).length,
      openSlots: rows.reduce((sum, r) => sum + Number(r.open_slots ?? 0), 0),
    };
  };

  /** Only specialists who actually perform the chosen service.
   * Memoized: this feeds useQueries below, which needs a referentially
   * stable array or it treats every render as a brand-new query set. */
  const eligibleStaff = useMemo(
    () =>
      (staffQuery.data ?? []).filter(
        (m) => !serviceId || (m.service_ids ?? []).includes(serviceId),
      ),
    [staffQuery.data, serviceId],
  );

  /** Average rating per specialist, for the specialist cards. */
  const staffRatingQuery = useQuery({
    queryKey: ["staff-ratings", business?.id],
    enabled: Boolean(business?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("staff_id, rating")
        .eq("business_id", business!.id)
        .eq("is_hidden", false)
        .not("staff_id", "is", null);
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });

  const staffRatings = useMemo(() => {
    const acc = new Map<string, { avg: number; count: number }>();
    for (const r of staffRatingQuery.data ?? []) {
      if (!r.staff_id) continue;
      const prev = acc.get(r.staff_id) ?? { avg: 0, count: 0 };
      const count = prev.count + 1;
      acc.set(r.staff_id, { avg: (prev.avg * prev.count + Number(r.rating)) / count, count });
    }
    return acc;
  }, [staffRatingQuery.data]);

  /** First open day per eligible specialist for the chosen service.
   * The `queries` array passed to useQueries must be referentially stable
   * across renders that don't actually change the input — otherwise the
   * observer treats it as a new query set every render, which (confirmed
   * live: a real, pre-existing bug this project surfaced for the first time
   * once a real business had real services/staff/availability to render
   * against) causes a continuous request loop, not just a wasted re-render. */
  const nextAvailableQueriesConfig = useMemo(
    () =>
      eligibleStaff.map((m) => ({
        queryKey: ["day-availability", m.id, serviceId, branchId],
        enabled: Boolean(serviceId && branchId),
        queryFn: async () =>
          (await getStaffDayAvailability({
            data: { staffId: m.id, branchId: branchId!, serviceId: serviceId!, days: 14 },
          })) as DayAvailability[],
      })),
    [eligibleStaff, serviceId, branchId],
  );
  const nextAvailableQueries = useQueries({ queries: nextAvailableQueriesConfig });

  const nextAvailableByStaff = useMemo(() => {
    const map = new Map<string, string>();
    eligibleStaff.forEach((m, i) => {
      const rows = nextAvailableQueries[i]?.data ?? [];
      const first = rows.find((d) => d.status === "open" || d.status === "limited");
      if (first) map.set(m.id, first.day);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextAvailableQueries.map((q) => q.dataUpdatedAt).join(","), eligibleStaff.length]);

  /** Selecting a service normally resets the specialist too (a service picked from scratch
   * has no specialist context yet) — EXCEPT when a specialist was already chosen coming in
   * (booking from that specialist's own profile drawer) and still actually performs this
   * service: staying on that specialist is exactly what "Book with [name]" promised, so
   * re-asking "choose a specialist" here would contradict the button the customer just
   * pressed. Either way, day/time and any held slot are stale for a new selection and get
   * cleared. */
  function selectService(id: string) {
    resetHold();
    setServiceId(id);
    const staffStillEligible =
      staffId &&
      (staffQuery.data ?? []).some((m) => m.id === staffId && (m.service_ids ?? []).includes(id));
    setSlot(null);
    if (staffStillEligible) {
      setStep(2);
    } else {
      setStaffId(null);
      setStep(1);
    }
  }

  /** Selecting a specialist resets the time, then advances to the date step. */
  function selectStaff(id: string) {
    resetHold();
    setStaffId(id);
    setSlot(null);
    setStep(2);
  }

  const slotsQuery = useQuery({
    queryKey: ["slots", staffId, serviceId, day, branchId],
    enabled: Boolean(staffId && serviceId && branchId && step >= 3),
    queryFn: async () =>
      getAvailableSlots({
        data: { staffId: staffId!, branchId: branchId!, serviceId: serviceId!, day },
      }),
  });

  /**
   * Day-by-day status for the chosen specialist ↔ service, so the calendar can
   * show open / limited / fully booked / closed before a date is tapped.
   * Refetches instantly whenever the specialist or service changes.
   */
  const dayAvailabilityQuery = useQuery({
    queryKey: ["day-availability", staffId, serviceId, branchId, dayWindowOffset],
    enabled: Boolean(staffId && serviceId && branchId),
    queryFn: async () =>
      (await getStaffDayAvailability({
        data: {
          staffId: staffId!,
          branchId: branchId!,
          serviceId: serviceId!,
          days: dayWindowOffset + 30,
        },
      })) as DayAvailability[],
  });

  const dayStatuses = dayAvailabilityQuery.data ?? [];
  const selectedDayInfo = dayStatuses.find((d) => d.day === day);
  const dayBookable =
    !staffId ||
    !serviceId ||
    dayAvailabilityQuery.isLoading ||
    !selectedDayInfo ||
    selectedDayInfo.status === "open" ||
    selectedDayInfo.status === "limited";

  // Land the customer on the first bookable date instead of a dead day — only on the
  // initial load for this staff/service pair, never after a manual "next 30 days" page
  // (dayWindowOffset > 0), which would otherwise silently yank them back to page one.
  useEffect(() => {
    if (dayWindowOffset > 0 || !dayStatuses.length) return;
    const current = dayStatuses.find((d) => d.day === day);
    if (current && (current.status === "open" || current.status === "limited")) return;
    const first = dayStatuses.find((d) => d.status === "open" || d.status === "limited");
    if (first && first.day !== day) {
      setDay(first.day);
      setSlot(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayAvailabilityQuery.data]);

  // Real-time availability: any booking change for this business refreshes open slots.
  useEffect(() => {
    if (!business?.id) return;
    const channel = supabase
      .channel(`bookings-${business.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bookings",
          filter: `business_id=eq.${business.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["slots"] });
          queryClient.invalidateQueries({ queryKey: ["availability-summary"] });
          queryClient.invalidateQueries({ queryKey: ["day-availability"] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [business?.id, queryClient]);

  // Keep a lightweight "recently viewed" trail for signed-in customers.
  useEffect(() => {
    if (!user || !business?.id) return;
    supabase
      .from("recently_viewed")
      .upsert(
        { user_id: user.id, business_id: business.id, viewed_at: new Date().toISOString() },
        { onConflict: "user_id,business_id" },
      )
      .then(() => undefined);
  }, [user, business?.id]);

  const service = servicesQuery.data?.find((s) => s.id === serviceId) ?? null;
  const staffMember = staffQuery.data?.find((s) => s.id === staffId) ?? null;

  // A reachable phone number is required to confirm — Google sign-ups often
  // arrive without one, so we collect it inline on the confirmation step.
  const profileQuery = useQuery({
    queryKey: ["booking-profile", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, phone, country_code")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const savedPhone = profileQuery.data?.phone ?? null;
  const [phone, setPhone] = useState<PhoneFieldValue>({
    countryCode: guessCountryCode(),
    national: "",
  });
  const phoneSeeded = useRef(false);

  useEffect(() => {
    if (phoneSeeded.current || !profileQuery.isSuccess) return;
    phoneSeeded.current = true;
    const raw = profileQuery.data?.phone;
    if (raw) {
      setPhone(splitE164(raw));
    } else if (profileQuery.data?.country_code) {
      setPhone({ countryCode: guessCountryCode(profileQuery.data.country_code), national: "" });
    }
  }, [profileQuery.isSuccess, profileQuery.data]);

  const phoneE164 = toE164(
    (getCountryByCode(phone.countryCode) ?? getDefaultCountry()).calling_code,
    phone.national,
  );
  // Every booking is a customer account now -- no guest checkout. `name` is collected once
  // authenticated (step 4, if the profile doesn't already have one); `phone` is the number
  // typed pre-auth to receive the inline sign-in SMS OTP -- a *different* phone concern than
  // the top-level `phone` state above, which is the post-auth "profile is missing a phone"
  // case and is what actually gets saved once signed in.
  const [customerDraft, setCustomerDraft] = useState<{ name: string; phone: PhoneFieldValue }>({
    name: "",
    phone: { countryCode: guessCountryCode(), national: "" },
  });
  const customerDraftPhoneE164 = toE164(
    (getCountryByCode(customerDraft.phone.countryCode) ?? getDefaultCountry()).calling_code,
    customerDraft.phone.national,
  );

  // Inline phone-first authentication for step 4 — every booking requires a signed-in
  // customer account, so a time slot picked while signed out advances straight here instead
  // of creating any hold; the hold itself is only ever created afterward, once `user` exists
  // (see the auto-create-hold effect below), always through the same authenticated path a
  // returning customer uses. Reuses `customerDraft.phone` as the number to verify.
  // Full sign-in, not just phone — mirrors the standalone /auth "choose" step's hierarchy
  // (phone primary, email secondary, Google/Apple below a divider) so a customer isn't
  // limited to a number they can't receive SMS on. Email OTP and OAuth both land back on
  // this exact page: OAuth via `redirectTo`, and the booking selections survive the round
  // trip via the pre-existing pending-booking stash/restore effects above (`stashBooking`).
  const [inlineAuthMethod, setInlineAuthMethod] = useState<"phone" | "email">("phone");
  const [inlineAuthOtp, setInlineAuthOtp] = useState("");
  const [inlineAuthOtpSent, setInlineAuthOtpSent] = useState(false);
  const [inlineAuthEmail, setInlineAuthEmail] = useState("");
  const [inlineAuthEmailOtpSent, setInlineAuthEmailOtpSent] = useState(false);
  const [inlineAuthBusy, setInlineAuthBusy] = useState(false);

  async function sendInlineAuthOtp() {
    if (!isValidE164(customerDraftPhoneE164)) {
      toast.error(tc("enter_a_valid_phone_number"));
      return;
    }
    setInlineAuthBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({ phone: customerDraftPhoneE164 });
      if (error) throw error;
      setInlineAuthOtpSent(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("couldnt_send_the_code_try_again"));
    } finally {
      setInlineAuthBusy(false);
    }
  }

  async function verifyInlineAuthOtp() {
    if (inlineAuthOtp.trim().length < 4) {
      toast.error(tc("enter_the_code_we_sent_you"));
      return;
    }
    setInlineAuthBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: customerDraftPhoneE164,
        token: inlineAuthOtp.trim(),
        type: "sms",
      });
      if (error) throw error;
      // `user` updates via the app-wide auth listener once the session lands; nothing else to
      // do here — the step-4 render below reacts to it automatically.
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("that_code_didnt_work_try_again"));
    } finally {
      setInlineAuthBusy(false);
    }
  }

  async function sendInlineAuthEmailOtp() {
    const parsed = z.string().trim().email().safeParse(inlineAuthEmail);
    if (!parsed.success) {
      toast.error(tc("enter_a_valid_email_address"));
      return;
    }
    setInlineAuthBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: parsed.data,
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
      setInlineAuthEmailOtpSent(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("couldnt_send_the_code_try_again"));
    } finally {
      setInlineAuthBusy(false);
    }
  }

  async function verifyInlineAuthEmailOtp() {
    if (inlineAuthOtp.trim().length < 4) {
      toast.error(tc("enter_the_code_we_sent_you"));
      return;
    }
    setInlineAuthBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: inlineAuthEmail.trim(),
        token: inlineAuthOtp.trim(),
        type: "email",
      });
      if (error) throw error;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("that_code_didnt_work_try_again"));
    } finally {
      setInlineAuthBusy(false);
    }
  }

  async function inlineOAuth(provider: "google" | "apple") {
    setInlineAuthBusy(true);
    try {
      stashBooking();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: window.location.href },
      });
      if (error) {
        toast.error(tc("signin_failed", { v1: provider === "google" ? "Google" : "Apple" }));
        setInlineAuthBusy(false);
      }
      // On success the browser navigates away immediately — no need to reset busy here.
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("signin_failed_try_again"));
      setInlineAuthBusy(false);
    }
  }

  // Once inline auth succeeds and the profile already has a name (e.g. from a Google
  // account), carry it into customerDraft so the name field doesn't ask again — but never
  // clobber something the customer already typed here themselves.
  useEffect(() => {
    if (!user || !profileQuery.isSuccess) return;
    const name = profileQuery.data?.full_name?.trim();
    if (name) setCustomerDraft((c) => (c.name ? c : { ...c, name }));
  }, [user, profileQuery.isSuccess, profileQuery.data]);

  // Briefly holds the just-confirmed booking's reference before the full-screen success
  // takeover (every booking is a signed-in customer now, so that takeover always fires).
  const [bookingResult, setBookingResult] = useState<{ id: string; reference: string } | null>(
    null,
  );

  // Optional coupon, applied only on the confirmation step.
  const basePrice = service ? Number(service.discount_price ?? service.price) : 0;
  const [coupon, setCoupon] = useState("");
  const [promo, setPromo] = useState<{
    id: string;
    code: string;
    discount: number;
    final: number;
  } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const applyCoupon = useMutation({
    mutationFn: async () => {
      const code = coupon.trim();
      if (!code) throw new Error("Enter a coupon code");
      const row = await checkPromoCode({
        data: { businessId: business!.id, code, amount: basePrice },
      });
      if (!row || !row.valid || !row.promotion_id) {
        const reason =
          row?.reason === "expired"
            ? "This coupon has expired."
            : row?.reason === "used_up"
              ? "This coupon has reached its limit."
              : row?.reason === "min_amount"
                ? "This coupon needs a higher order total."
                : "That coupon code isn't valid.";
        throw new Error(reason);
      }
      return {
        id: row.promotion_id,
        code: code.toUpperCase(),
        discount: Number(row.discount),
        final: Number(row.final_price),
      };
    },
    onSuccess: (value) => {
      setPromo(value);
      setCouponError(null);
      toast.success(tc("coupon_applied"));
    },
    onError: (error) => {
      setPromo(null);
      setCouponError(error instanceof Error ? error.message : tc("coupon_check_failed"));
    },
  });

  // A changed service invalidates any applied discount.
  useEffect(() => {
    setPromo(null);
    setCouponError(null);
  }, [serviceId]);

  // ============================================================
  // Booking state machine (Project 10): IDLE -> HOLDING -> HELD -> CONFIRMING -> SUCCESS,
  // with HOLD_EXPIRED / SLOT_UNAVAILABLE / ERROR side exits. The browser never decides
  // availability, price, or booking status — every transition here reflects a server
  // response, never an optimistic local guess.
  // ============================================================
  type BookingPhase =
    | "idle"
    | "holding"
    | "held"
    | "confirming"
    | "success"
    | "hold_expired"
    | "slot_unavailable"
    | "account_blocked"
    | "error";
  type HoldState = {
    holdId: string;
    reference: string;
    staffId: string;
    expiresAt: string;
    totalPrice: number;
    currency: string;
  };

  const [bookingPhase, setBookingPhase] = useState<BookingPhase>("idle");
  const [hold, setHold] = useState<HoldState | null>(null);
  const [bookingErrorCode, setBookingErrorCode] = useState<string | null>(null);

  // Every hold is now created through the same authenticated path (createBookingHold) --
  // there's no more guest-owned hold, so a still-missing phone/name always feeds `phone`/
  // `customerDraft.name` and always gets saved onto `profiles` at confirm time.
  const needsPhone = Boolean(user) && profileQuery.isSuccess && !isValidE164(savedPhone ?? "");
  const phoneReady = !needsPhone || isValidE164(phoneE164);
  // The profile's own full_name, never customerDraft.name -- checking the input's own live
  // value here made the field hide itself the instant the customer typed anything into it
  // (this same flag also gates whether the input renders at all, so "needed" flipping false
  // the moment it had content made it vanish mid-keystroke).
  const needsInlineName =
    Boolean(user) && profileQuery.isSuccess && !profileQuery.data?.full_name?.trim();
  const nameReady = !needsInlineName || Boolean(customerDraft.name.trim());

  // Step 4 ("Customer Information") is skipped entirely once we already know
  // who's booking — an authenticated user with a phone on file. Every place
  // that sets `step` to 4 (time-slot pick, the sign-in-detour restore, the
  // autoConfirm effect, a manual progress-pill click) keeps working
  // unmodified; this just bounces past it the instant nothing is missing.
  const identityLoading = authLoading || (Boolean(user) && profileQuery.isLoading);
  const identityComplete =
    Boolean(user) && profileQuery.isSuccess && !needsPhone && !needsInlineName;
  useEffect(() => {
    if (step !== 4 || identityLoading) return;
    if (identityComplete) setStep(5);
  }, [step, identityLoading, identityComplete]);
  // Generated once per hold, reused across every confirm retry for that hold so a flaky
  // connection or a double-tap can never create two bookings (withIdempotency, server-side).
  const idempotencyKeyRef = useRef<string | null>(null);

  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (bookingPhase !== "held" && bookingPhase !== "confirming") return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [bookingPhase]);
  // Purely cosmetic — the server re-checks hold_expires_at itself at confirm time regardless.
  const holdSecondsLeft = hold
    ? Math.max(0, Math.floor((new Date(hold.expiresAt).getTime() - nowTick) / 1000))
    : 0;
  useEffect(() => {
    if (bookingPhase === "held" && hold && holdSecondsLeft <= 0) setBookingPhase("hold_expired");
  }, [bookingPhase, hold, holdSecondsLeft]);

  // Best-effort release if the customer navigates away entirely (closes the tab, goes back to
  // search) while still holding a slot — not required for correctness (the hold expires on its
  // own regardless), just frees the slot for other customers sooner.
  const holdRef = useRef<HoldState | null>(null);
  const bookingPhaseRef = useRef(bookingPhase);
  useEffect(() => {
    holdRef.current = hold;
  }, [hold]);
  useEffect(() => {
    bookingPhaseRef.current = bookingPhase;
  }, [bookingPhase]);
  useEffect(() => {
    return () => {
      if (holdRef.current && bookingPhaseRef.current !== "success") releaseHold(holdRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warn before losing real progress -- reaching the Time step means a slot was actually
  // picked (or is about to be), which is the point real work starts being at risk. Nothing to
  // lose before that (still just browsing services/specialists/dates), and nothing to lose
  // after a successful confirmation either. `enableBeforeUnload` also wires up the browser's
  // own (unstylable, but real) confirmation for an actual tab close or refresh -- this custom
  // modal only covers in-app navigation (clicking Home, Search, the back button, etc.).
  const hasBookingProgress = tab === "book" && step >= 3 && bookingPhase !== "success";
  const exitBlocker = useBlocker({
    shouldBlockFn: () => hasBookingProgress,
    enableBeforeUnload: hasBookingProgress,
    withResolver: true,
  });

  /** Best-effort — frees the slot for other customers a little sooner. The hold's own expiry
   * is what actually guarantees release, so a lost request here is never a correctness issue. */
  function releaseHold(target: HoldState | null) {
    if (!target) return;
    cancelBookingHold({ data: { holdId: target.holdId } }).catch(() => {});
  }

  function resetHold() {
    releaseHold(hold);
    setHold(null);
    setBookingPhase("idle");
    setBookingErrorCode(null);
    idempotencyKeyRef.current = null;
  }

  const createHold = useMutation({
    mutationFn: async (params: { staffId: string | null; startsAt: string }) => {
      if (!service || !branchId) throw new Error("INVALID_BOOKING_CONTEXT");
      const payload = {
        businessId: business!.id,
        branchId,
        serviceIds: [service.id],
        staffId: params.staffId,
        startsAt: params.startsAt,
      };
      return await createBookingHold({ data: payload });
    },
    onMutate: () => {
      setBookingPhase("holding");
      setBookingErrorCode(null);
    },
    onSuccess: (result) => {
      setHold(result as HoldState);
      idempotencyKeyRef.current = crypto.randomUUID();
      setBookingPhase("held");
      // "Any specialist" resolves to a real one server-side — reflect that choice back.
      if (result.staffId !== staffId) setStaffId(result.staffId);
      setStep(4);
    },
    onError: (error) => {
      const code = extractBookingErrorCode(error);
      setBookingErrorCode(code);
      setBookingPhase(
        code === "SLOT_UNAVAILABLE"
          ? "slot_unavailable"
          : code === "CUSTOMER_ACCOUNT_REQUIRED"
            ? "account_blocked"
            : "error",
      );
      queryClient.invalidateQueries({ queryKey: ["slots"] });
      if (code !== "SLOT_UNAVAILABLE" && code !== "CUSTOMER_ACCOUNT_REQUIRED") {
        toast.error(bookingErrorMessage(code, tb));
      }
    },
  });

  // A time slot picked while signed out (see the Time step's onClick above) advances straight
  // to step 4 without creating a hold. The moment inline sign-in succeeds and `user` lands,
  // create the hold now, through the same authenticated path a returning customer uses — then
  // let the normal step-by-step flow continue (profile completion, payment, explicit confirm)
  // rather than skipping ahead. Distinct from the `autoConfirm` effect below, which is only
  // for the OAuth-redirect-and-fully-resume case and deliberately also auto-confirms.
  useEffect(() => {
    if (autoConfirm) return;
    if (!user || !service || !slot || hold) return;
    if (bookingPhase !== "idle" || createHold.isPending) return;
    createHold.mutate({ staffId, startsAt: slot });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, service, staffId, slot, hold, bookingPhase, autoConfirm]);

  const confirmBooking = useMutation({
    mutationFn: async () => {
      if (!hold) throw new Error("BOOKING_NOT_FOUND");
      if (!idempotencyKeyRef.current) idempotencyKeyRef.current = crypto.randomUUID();
      const couponCode = promo ? coupon.trim() : undefined;
      if (needsPhone && !isValidE164(phoneE164)) {
        throw new Error("Add a valid phone number to confirm");
      }
      if (needsInlineName && !customerDraft.name.trim()) {
        throw new Error("Add your name to confirm");
      }
      if (needsPhone || needsInlineName) {
        const profileUpdates: { phone?: string; country_code?: string; full_name?: string } = {};
        if (needsPhone) {
          profileUpdates.phone = phoneE164;
          profileUpdates.country_code = phone.countryCode;
        }
        if (needsInlineName) profileUpdates.full_name = customerDraft.name.trim();
        const { error: profileError } = await supabase
          .from("profiles")
          .update(profileUpdates)
          .eq("id", user!.id);
        if (profileError) throw profileError;
      }
      return await confirmBookingHold({
        data: {
          holdId: hold.holdId,
          idempotencyKey: idempotencyKeyRef.current,
          customerPhone: needsPhone ? phoneE164 : undefined,
          couponCode,
        },
      });
    },
    onMutate: () => {
      setBookingPhase("confirming");
      setBookingErrorCode(null);
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["slots"] });
      queryClient.invalidateQueries({ queryKey: ["availability-summary"] });
      queryClient.invalidateQueries({ queryKey: ["day-availability"] });
      clearPendingBooking();
      setAutoConfirm(false);
      setBookingPhase("success");
      setBookingResult({ id: data.id, reference: data.reference });
      // Full-screen success takeover (below) shows briefly, then redirects to /bookings
      // itself — see the timed-redirect effect near the mutation's declaration.
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["booking-profile"] });
    },
    onError: (error) => {
      const code = extractBookingErrorCode(error);
      setBookingErrorCode(code);
      setAutoConfirm(false);
      if (code === "HOLD_EXPIRED") {
        setBookingPhase("hold_expired");
        setHold(null);
        clearPendingBooking();
        return;
      }
      if (code === "BOOKING_ALREADY_CONFIRMED") {
        // A duplicate submission landed after the first one already went through (e.g. a
        // retried request racing its own earlier success) — this IS the success case.
        setBookingPhase("success");
        return;
      }
      if (code === "CUSTOMER_ACCOUNT_REQUIRED") {
        setBookingPhase("account_blocked");
        return;
      }
      setBookingPhase("error");
      toast.error(bookingErrorMessage(code, tb));
    },
  });

  // Full-screen success takeover, signed-in customers only (guests get the inline success
  // card below instead — there's no /bookings to send them to, it's auth-guarded). Shows
  // briefly then redirects on its own; the booking itself is already fully committed by the
  // time this fires, so the delay is pure UX, never something correctness depends on.
  useEffect(() => {
    if (bookingPhase !== "success" || !user) return;
    const id = setTimeout(() => navigate({ to: "/bookings" }), 2400);
    return () => clearTimeout(id);
  }, [bookingPhase, user, navigate]);

  // Finish the booking the customer started before the sign-in detour: create the hold now
  // that they're authenticated, then confirm it, same two-step flow as a live customer.
  useEffect(() => {
    if (!autoConfirm || !user || !service || !slot) return;
    if (!profileQuery.isSuccess) return;
    if (needsPhone) {
      setAutoConfirm(false);
      clearPendingBooking();
      setStep(4);
      toast.info(tc("add_your_phone_number_to_finish"));
      return;
    }
    if (bookingPhase === "idle" && !createHold.isPending) {
      createHold.mutate({ staffId, startsAt: slot });
      return;
    }
    if (bookingPhase === "held" && !confirmBooking.isPending && !confirmBooking.isSuccess) {
      setAutoConfirm(false);
      confirmBooking.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoConfirm, user, service, staffId, slot, needsPhone, profileQuery.isSuccess, bookingPhase]);

  const waitlistQuery = useQuery({
    queryKey: ["waitlist", user?.id, staffId, serviceId, day],
    enabled: Boolean(user && staffId && serviceId && step >= 3),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("waitlist_entries")
        .select("*")
        .eq("customer_id", user!.id)
        .eq("staff_id", staffId!)
        .eq("service_id", serviceId!)
        .eq("day", day)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const waitlistEntry = waitlistQuery.data ?? null;

  const [autoBook, setAutoBook] = useState(true);
  const [requireConfirmation, setRequireConfirmation] = useState(true);

  const joinWaitlist = useMutation({
    mutationFn: async () => {
      if (!user || !serviceId || !staffId) throw new Error("Pick a service and specialist first");
      if (!branchId) throw new Error("Pick a service and specialist first");
      const { error } = await supabase.from("waitlist_entries").insert({
        customer_id: user.id,
        business_id: business!.id,
        branch_id: branchId,
        service_id: serviceId,
        staff_id: staffId,
        day,
        auto_book: autoBook,
        require_confirmation: requireConfirmation,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["waitlist"] });
      toast.success(
        autoBook
          ? requireConfirmation
            ? tc("youre_on_the_waitlist_well_hold")
            : tc("youre_on_the_waitlist_a_freed")
          : tc("youre_on_the_waitlist_well_alert"),
      );
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : tc("could_not_join_the_waitlist")),
  });

  const canContinue = [
    Boolean(serviceId),
    Boolean(staffId),
    Boolean(day) && dayBookable,
    // The time step advances automatically once its hold succeeds (createHold.onSuccess) —
    // "held" here just guards the sticky-footer Continue button from double-advancing while
    // the hold request for the just-tapped slot is still in flight or already failed.
    Boolean(slot) && bookingPhase === "held",
    // Signed out: the inline-auth UI has its own send/verify buttons, not this footer, so
    // there's nothing for Continue to gate here until `user` exists.
    Boolean(user) && phoneReady && nameReady,
    // Payment: "Pay at salon" needs no selection today (see the Payment step's own comment) --
    // just needs the hold to still be valid, same guard the Confirm step's own button already
    // has, so an expired hold can't be clicked past here either.
    bookingPhase === "held",
    true,
  ][step];

  function next() {
    if (step < 6) setStep(step + 1);
  }

  // Prices and times always follow the business's own country settings.
  const currency = business?.currency ?? "AED";
  const businessTz = business?.timezone ?? undefined;

  // Never leave a blank page: a missing or failed shop gets its own screen.
  if (businessQuery.isError) {
    return <BusinessProblem reason="error" />;
  }
  if (businessQuery.isSuccess && !business) {
    return <BusinessProblem reason="gone" />;
  }

  return (
    <div className="relative min-h-dvh pb-nav-safe md:pb-12">
      <StaffDetailDrawer
        staffId={staffDrawerId}
        serviceIds={(staffQuery.data ?? []).find((s) => s.id === staffDrawerId)?.service_ids ?? []}
        services={(servicesQuery.data ?? []) as never}
        currency={business?.currency ?? "DZD"}
        location={business ? `${business.area}, ${business.city}` : ""}
        onClose={() => setStaffDrawerId(null)}
        onBook={(serviceId) => {
          setStaffId(staffDrawerId);
          setServiceId(serviceId);
          setSlot(null);
          setStep(serviceId ? 2 : 0);
          setStaffDrawerId(null);
          setTab("book");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
      <AlertDialog
        open={exitBlocker.status === "blocked"}
        onOpenChange={(open) => !open && exitBlocker.reset?.()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tc("leave_without_finishing")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tc("your_appointment_isnt_confirmed_yet_if")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => exitBlocker.proceed?.()}>
              {tc("leave")}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => exitBlocker.reset?.()}>
              {tc("continue_booking")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {bookingPhase === "success" && user && (
        <div className="fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-background px-6">
          <div className="text-center">
            <div className="mx-auto grid size-20 place-items-center rounded-full bg-lime text-lime-foreground">
              <Check className="size-10" />
            </div>
            <h1 className="mt-6 text-h2">{tc("booking_confirmed")}</h1>
            {service && (
              <p className="mt-2 text-sm text-muted-foreground">
                {service.name}
                {staffMember ? tc("with_2", { v1: staffMember.full_name }) : ""}
              </p>
            )}
            {slot && (
              <p className="mt-1 text-sm font-semibold text-muted-foreground">
                {formatInTimezone(
                  slot,
                  businessTz,
                  {
                    weekday: "long",
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  },
                  lang,
                )}
              </p>
            )}
            {bookingResult && (
              <p className="mt-3 font-mono text-xs font-bold text-muted-foreground">
                {bookingResult.reference}
              </p>
            )}
          </div>
        </div>
      )}

      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
        <div
          className={`glass-chrome mx-auto flex items-center gap-2 rounded-4xl p-1.5 ${
            tab === "book" ? "max-w-3xl" : "max-w-7xl"
          }`}
        >
          <button
            type="button"
            onClick={() =>
              router.history.canGoBack() ? router.history.back() : navigate({ to: "/" })
            }
            aria-label={tc("back")}
            className="grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary"
          >
            <ArrowLeft className="size-5 rtl:rotate-180" />
          </button>
          <p className="flex min-w-0 items-center gap-1.5 truncate font-semibold">
            <span className="truncate">{business?.name ?? tc("loading")}</span>
            {business?.is_verified ? (
              <BadgeCheck
                className="size-4 shrink-0 text-primary"
                aria-label={tc("verified_by_dallty")}
              />
            ) : null}
          </p>

          {business && (
            <button
              type="button"
              onClick={async () => {
                const url = window.location.href;
                if (navigator.share) {
                  try {
                    await navigator.share({ title: business.name, url });
                  } catch {
                    /* customer cancelled the share sheet — not an error */
                  }
                  return;
                }
                try {
                  await navigator.clipboard.writeText(url);
                  toast.success(tc("link_copied"));
                } catch {
                  toast.error(tc("couldnt_copy_the_link"));
                }
              }}
              aria-label={tc("share_this_shop")}
              className="ms-auto grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary"
            >
              <Share2 className="size-4" />
            </button>
          )}
          {business && user && (
            <FavoriteButton kind="business" targetId={business.id} label={business.name} />
          )}
          {cameFromApp && <LanguageSwitcher variant="icon" />}
        </div>
      </header>

      {/* Deliberately NOT inside the sticky header above — scrolls away with the page like
          any other content instead of staying pinned under the floating back/name/share bar. */}
      {tab !== "book" && (
        <BusinessProfileNav
          activeTab={tab === "reviews" ? "reviews" : "overview"}
          onOpenReviews={() => setTab("reviews")}
        />
      )}

      <main className={`mx-auto px-4 sm:px-6 ${tab === "book" ? "max-w-3xl" : "max-w-7xl"}`}>
        {businessQuery.isLoading && (
          <div className="mt-6" aria-busy="true">
            <BusinessPageSkeleton />
          </div>
        )}
        {tab === "overview" && business && (
          <>
            <BusinessProfileHero
              business={business as never}
              categories={categories ?? []}
              lang={lang}
              todayHours={branchHours}
            />
            <div className="mt-6 grid items-start gap-10 pb-40 md:pb-16 lg:grid-cols-[minmax(0,1fr)_21rem]">
              <div className="min-w-0 space-y-10">
                <BusinessDescription description={business.description} />
                <BusinessServices
                  services={(servicesQuery.data ?? []) as never}
                  priceRange={business.price_range}
                  currency={business.currency}
                  onBook={(id) => {
                    setServiceId(id);
                    setStaffId(null);
                    setSlot(null);
                    setStep(1);
                    setTab("book");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
                <BusinessTeam
                  staff={(staffQuery.data ?? []) as never}
                  onOpenStaff={setStaffDrawerId}
                />
                <BusinessPortfolio businessId={business.id} />
                <BusinessOtherInfo
                  business={business as never}
                  hours={branchHours}
                  branchLat={activeBranch?.latitude}
                  branchLng={activeBranch?.longitude}
                />
              </div>
              {(servicesQuery.data?.length ?? 0) > 0 && (
                <aside className="sticky top-24 hidden rounded-4xl border bg-card p-6 lg:block">
                  <p className="text-h3">{business.name}</p>
                  {fromPrice != null && (
                    <p className="mt-1 text-muted-foreground">
                      {tc("from", { v1: formatMoney(fromPrice, business.currency, lang) })}
                    </p>
                  )}
                  <Button variant="lime" size="lg" className="mt-5 w-full" onClick={startBooking}>
                    {tc("book_now")}
                  </Button>
                  <p className="mt-4 text-pretty text-sm text-muted-foreground">
                    {tc("choose_a_service_a_specialist_and")}
                  </p>
                </aside>
              )}
            </div>
          </>
        )}
        {tab === "reviews" && business && (
          <BusinessReviews businessId={business.id} isOwner={business.owner_id === user?.id} />
        )}

        {tab === "book" && needsBranchChoice && !selectedBranchId && (
          <section className="mt-7 animate-fade-up">
            <h2 className="text-h2">{tc("choose_a_location")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {tc("has_locations_pick_the_one_that", {
                v1: business?.name ?? "",
                v2: branches.length,
              })}
            </p>
            <div className="mt-4 grid gap-3">
              {branches.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBranchId(b.id)}
                  className="press flex items-center justify-between gap-4 rounded-3xl glass p-5 text-start transition-colors"
                >
                  <span>
                    <span className="block text-sm font-bold">
                      {b.name}
                      {b.is_main && (
                        <span className="ms-2 rounded-full bg-secondary px-2 py-0.5 text-[0.65rem] font-semibold text-secondary-foreground">
                          Main
                        </span>
                      )}
                    </span>
                    {(b.city || b.address) && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {[b.address, b.city].filter(Boolean).join(", ")}
                      </span>
                    )}
                  </span>
                  <ArrowLeft className="size-4 rotate-180 text-muted-foreground rtl:rotate-0" />
                </button>
              ))}
            </div>
          </section>
        )}

        {tab === "book" && (branchId || !needsBranchChoice) && (
          <>
            <nav aria-label={tc("booking_steps")} className="mt-6">
              <p className="mb-2 font-semibold sm:hidden" aria-live="polite">
                {step + 1}/{steps.length} · {steps[step]}
              </p>
              <ol className="grid grid-cols-7 gap-1.5">
                {steps.map((label, i) => (
                  <li key={label}>
                    <button
                      type="button"
                      disabled={i > step}
                      onClick={() => setStep(i)}
                      aria-current={i === step ? "step" : undefined}
                      aria-label={label}
                      className="flex min-h-11 w-full flex-col items-center justify-center gap-2 disabled:cursor-default sm:justify-start"
                    >
                      <span
                        className={`block h-1.5 w-full rounded-full transition-colors ${
                          i <= step ? "bg-primary" : "bg-border"
                        }`}
                      />
                      <span
                        className={`hidden text-sm sm:block ${
                          i === step ? "font-semibold" : "text-muted-foreground"
                        }`}
                      >
                        {label}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>

            {/* Step 1 — service */}
            {step === 0 && (
              <section className="mt-7 animate-fade-up">
                <h2 className="text-h2">{tc("choose_your_service")}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {tc("pick_one_service_well_show_the")}
                </p>
                <div className="mt-4 grid gap-3">
                  {servicesQuery.data?.map((s) => {
                    const info = serviceInfo(s.id);
                    const loadingAvailability = availabilityQuery.isLoading;
                    const bookable = loadingAvailability || info.openSlots > 0;
                    const reason =
                      info.specialists === 0
                        ? "Currently unavailable"
                        : info.withHours === 0
                          ? "No working hours set"
                          : "Fully booked";
                    const selected = serviceId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={!bookable}
                        onClick={() => selectService(s.id)}
                        aria-pressed={selected}
                        className={`press flex items-center justify-between gap-4 rounded-3xl p-5 text-start transition-colors ${
                          selected ? "bg-primary text-primary-foreground" : "glass"
                        } ${bookable ? "" : "cursor-not-allowed opacity-60"}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-base font-bold">{s.name}</span>
                          <span
                            className={`block text-sm ${selected ? "opacity-80" : "text-muted-foreground"}`}
                          >
                            {tc("min", {
                              v1: s.duration_minutes,
                              v2:
                                bookable && !loadingAvailability
                                  ? ` · ${info.openSlots} slots open`
                                  : "",
                            })}
                          </span>
                          {s.description ? (
                            <span
                              className={`mt-1 block line-clamp-2 text-xs ${selected ? "opacity-80" : "text-muted-foreground"}`}
                            >
                              {s.description}
                            </span>
                          ) : null}
                          {!bookable && (
                            <span className="mt-1 inline-block rounded-xl bg-gold/20 px-2 py-0.5 text-xs font-bold">
                              {reason}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-lg font-extrabold">
                          {formatMoney(s.discount_price ?? s.price, currency, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Step 2 — specialist */}
            {step === 1 && (
              <section className="mt-7 animate-fade-up">
                <h2 className="text-h2">{tc("choose_your_specialist")}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {service
                    ? tc("specialists_who_perform", { v1: service.name })
                    : tc("pick_a_service_first")}
                </p>

                {eligibleStaff.length === 0 ? (
                  <div className="mt-5 space-y-4 rounded-3xl glass p-6 text-center">
                    <p className="text-sm text-muted-foreground">
                      {tc("no_specialists_are_currently_available_for")}
                    </p>
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="press min-h-12 rounded-2xl bg-primary px-6 text-sm font-bold text-primary-foreground"
                    >
                      {tc("choose_another_service")}
                    </button>
                  </div>
                ) : (
                  <>
                    {eligibleStaff.length === 1 && (
                      <p className="mt-3 rounded-2xl bg-primary/10 px-4 py-2.5 text-sm font-semibold text-primary">
                        {tc("is_the_only_specialist_for_this", { v1: eligibleStaff[0].full_name })}
                      </p>
                    )}
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {eligibleStaff.map((m) => {
                        const info = pairInfo(m.id, serviceId);
                        const open = Number(info?.open_slots ?? 0);
                        const free = availabilityQuery.isLoading || open > 0;
                        const chip = availabilityQuery.isLoading
                          ? "Checking…"
                          : open > 0
                            ? `${open} slots open`
                            : info?.has_schedule
                              ? "Fully booked"
                              : "No hours set";
                        const selected = staffId === m.id;
                        const rating = staffRatings.get(m.id);
                        const nextDay = nextAvailableByStaff.get(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={!free}
                            onClick={() => selectStaff(m.id)}
                            aria-pressed={selected}
                            className={`press flex items-start gap-3 rounded-3xl p-4 text-start transition-colors ${
                              selected ? "bg-primary text-primary-foreground" : "glass"
                            } ${free ? "" : "cursor-not-allowed opacity-60"}`}
                          >
                            {m.avatar_url ? (
                              <img
                                src={m.avatar_url}
                                alt={m.full_name}
                                width={56}
                                height={56}
                                loading="lazy"
                                className="size-14 shrink-0 rounded-2xl object-cover"
                              />
                            ) : (
                              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-secondary text-lg font-extrabold text-secondary-foreground">
                                {m.full_name.slice(0, 1)}
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-base font-bold">
                                {m.full_name}
                              </span>
                              <span
                                className={`block truncate text-sm ${selected ? "opacity-80" : "text-muted-foreground"}`}
                              >
                                {m.title}
                              </span>
                              <span className="mt-1 flex flex-wrap items-center gap-2">
                                {rating ? (
                                  <span className="flex items-center gap-1 text-xs font-bold">
                                    <Star className="size-3.5 fill-gold text-gold" />
                                    {rating.avg.toFixed(1)} ({rating.count})
                                  </span>
                                ) : null}
                                <span
                                  className={`inline-block rounded-xl px-2 py-0.5 text-xs font-bold ${
                                    selected
                                      ? "bg-primary-foreground/20 text-primary-foreground"
                                      : open > 0
                                        ? "bg-primary/15 text-primary"
                                        : "bg-gold/20 text-foreground"
                                  }`}
                                >
                                  {chip}
                                </span>
                              </span>
                              {nextDay ? (
                                <span
                                  className={`mt-1 block text-xs font-semibold ${selected ? "opacity-80" : "text-muted-foreground"}`}
                                >
                                  {tc("next_available", {
                                    v1: formatDate(new Date(`${nextDay}T00:00:00`), "EEE d MMM"),
                                  })}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            )}

            {/* Step 3 — date */}
            {step === 2 && (
              <section className="mt-7 animate-fade-up">
                <h2 className="text-h2">{tc("pick_a_date")}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {staffMember ? tc("with_3", { v1: staffMember.full_name }) : tc("choose_a_day")}
                </p>
                <div className="mt-4">
                  <AvailabilityCalendar
                    days={30}
                    windowOffset={dayWindowOffset}
                    onPrevWindow={() => setDayWindowOffset((o) => Math.max(0, o - 30))}
                    onNextWindow={() => setDayWindowOffset((o) => o + 30)}
                    data={dayStatuses}
                    loading={dayAvailabilityQuery.isLoading}
                    ready={Boolean(staffId && serviceId)}
                    value={day}
                    onSelect={(value) => {
                      resetHold();
                      setDay(value);
                      setSlot(null);
                      setStep(3);
                    }}
                  />
                </div>
              </section>
            )}

            {/* Step 4 — time */}
            {step === 3 && (
              <section className="mt-7 animate-fade-up">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <h2 className="text-h2">{tc("pick_a_time")}</h2>
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full glass-soft px-3 py-1.5 text-xs font-semibold">
                    <Wifi className="size-3.5 text-primary" />
                    {tc("live_availability")}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {tc("with_4", {
                    v1: formatDate(new Date(day), "EEEE d MMMM"),
                    v2: staffMember?.full_name ?? "",
                  })}
                </p>

                {slotsQuery.isLoading ? (
                  <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="h-12 animate-pulse rounded-2xl bg-muted" />
                    ))}
                  </div>
                ) : (slotsQuery.data?.filter((s) => s.available).length ?? 0) === 0 ? (
                  <div className="mt-6 space-y-4 rounded-3xl glass p-6">
                    <p className="text-sm text-muted-foreground">
                      {tc("no_times_left_on_this_day")}
                    </p>
                    {waitlistEntry ? (
                      <p className="flex items-center gap-2 text-sm font-bold text-primary">
                        <BellRing className="size-4" />
                        {tc("youre_on_the_waitlist_for_this")}
                      </p>
                    ) : user ? (
                      <>
                        <label className="flex cursor-pointer items-center gap-3 rounded-2xl glass-soft px-4 py-3">
                          <span className="min-w-0">
                            <span className="block text-sm font-bold">
                              {tc("book_it_for_me_automatically")}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {tc("the_first_freed_slot_on_this")}
                            </span>
                          </span>
                          <input
                            type="checkbox"
                            className="ms-auto size-5 accent-[hsl(var(--primary))]"
                            checked={autoBook}
                            onChange={(e) => setAutoBook(e.target.checked)}
                          />
                        </label>
                        {autoBook && (
                          <label className="flex cursor-pointer items-center gap-3 rounded-2xl glass-soft px-4 py-3">
                            <span className="min-w-0">
                              <span className="block text-sm font-bold">
                                {tc("ask_me_to_confirm_first")}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {tc("we_hold_the_slot_as_pending")}
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              className="ms-auto size-5 accent-[hsl(var(--primary))]"
                              checked={requireConfirmation}
                              onChange={(e) => setRequireConfirmation(e.target.checked)}
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          disabled={joinWaitlist.isPending}
                          onClick={() => joinWaitlist.mutate()}
                          className="press flex min-h-12 items-center gap-2 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
                        >
                          {joinWaitlist.isPending ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <BellRing className="size-4" />
                          )}
                          {tc("join_the_waitlist")}
                        </button>
                      </>
                    ) : (
                      <Link
                        to="/auth"
                        onClick={stashBooking}
                        search={{ next: `/business/${businessSlug}` }}
                        className="press inline-flex min-h-12 items-center rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
                      >
                        {tc("sign_in_to_join_the_waitlist")}
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {bookingPhase === "slot_unavailable" && (
                      <p className="col-span-full rounded-2xl bg-destructive/10 px-4 py-2.5 text-sm font-semibold text-destructive">
                        {bookingErrorMessage("SLOT_UNAVAILABLE", tb)}
                      </p>
                    )}
                    {bookingPhase === "account_blocked" && (
                      <div className="col-span-full space-y-3 rounded-2xl bg-destructive/10 px-4 py-3.5 text-center">
                        <p className="text-sm font-semibold text-destructive">
                          {bookingErrorMessage("CUSTOMER_ACCOUNT_REQUIRED", tb)}
                        </p>
                        <button
                          type="button"
                          onClick={async () => {
                            await supabase.auth.signOut();
                            setBookingErrorCode(null);
                            setBookingPhase("idle");
                          }}
                          className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
                        >
                          {tb("hold.sign_out_continue_as_customer")}
                        </button>
                      </div>
                    )}
                    {slotsQuery.data?.map((s) => {
                      const active = slot === s.slot;
                      const pickingThis = active && createHold.isPending;
                      return (
                        <button
                          key={s.slot}
                          type="button"
                          disabled={!s.available || createHold.isPending}
                          onClick={() => {
                            resetHold();
                            setSlot(s.slot);
                            // Every booking needs a signed-in customer account -- if the
                            // visitor isn't authenticated yet, go straight to the inline
                            // sign-in step instead of creating a hold. The hold is created
                            // automatically the moment `user` lands (see the effect near
                            // createHold's declaration), through the same authenticated path
                            // a returning customer uses.
                            if (user) {
                              createHold.mutate({ staffId, startsAt: s.slot });
                            } else {
                              setStep(4);
                            }
                          }}
                          aria-pressed={active}
                          aria-busy={pickingThis}
                          className={`flex min-h-12 items-center justify-center gap-1.5 rounded-2xl text-sm font-bold transition-colors ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : s.available
                                ? "glass"
                                : "bg-muted text-muted-foreground line-through"
                          } ${createHold.isPending && !pickingThis ? "opacity-50" : ""}`}
                        >
                          {pickingThis && <Loader2 className="size-3.5 animate-spin" />}
                          {formatInTimezone(
                            s.slot,
                            businessTz,
                            { hour: "2-digit", minute: "2-digit", hour12: false },
                            lang,
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Step 5 — customer information */}
            {step === 4 && (
              <section className="mt-7 animate-fade-up">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div>
                    <h2 className="text-h2">
                      {user ? tc("your_information") : tc("continue_to_book")}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {user
                        ? tc("just_need_a_bit_more_to")
                        : tc("sign_in_to_confirm_this_appointment")}
                    </p>
                  </div>
                  <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
                </div>

                {bookingPhase === "hold_expired" && (
                  <div className="mt-5 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
                    <p className="text-sm font-semibold text-destructive">
                      {bookingErrorMessage("HOLD_EXPIRED", tb)}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        resetHold();
                        setSlot(null);
                        setStep(3);
                      }}
                      className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
                    >
                      {tb("hold.pick_new_time")}
                    </button>
                  </div>
                )}

                {bookingPhase === "hold_expired" ? null : identityLoading ? (
                  <div className="mt-5 h-32 animate-pulse rounded-3xl bg-muted" />
                ) : user ? (
                  (needsPhone || needsInlineName) && (
                    <div className="mt-5 space-y-4 rounded-3xl glass p-6">
                      {needsInlineName && (
                        <div>
                          <label
                            htmlFor="customer-name"
                            className="mb-1.5 block text-sm font-semibold"
                          >
                            {tc("full_name")}
                            <span className="text-destructive"> *</span>
                          </label>
                          <input
                            id="customer-name"
                            value={customerDraft.name}
                            onChange={(e) =>
                              setCustomerDraft((c) => ({ ...c, name: e.target.value }))
                            }
                            autoComplete="name"
                            className="field"
                          />
                        </div>
                      )}
                      {needsPhone && (
                        <PhoneField
                          id="booking-phone"
                          value={phone}
                          onChange={setPhone}
                          label={tc("phone_number")}
                          required
                        />
                      )}
                    </div>
                  )
                ) : (
                  // Full sign-in inline — same hierarchy as the standalone /auth page's
                  // "choose" step (phone primary, email secondary, Google/Apple below a
                  // divider), but embedded directly in the booking flow. No redirect for
                  // phone/email OTP; Google/Apple necessarily bounce through the provider,
                  // but return to this exact page (stashBooking + pending-booking restore).
                  <div className="mt-5 space-y-4 rounded-3xl glass p-6">
                    {inlineAuthMethod === "phone" ? (
                      <>
                        <PhoneField
                          id="auth-phone"
                          value={customerDraft.phone}
                          onChange={(next) => setCustomerDraft((c) => ({ ...c, phone: next }))}
                          label={tc("phone_number")}
                          required
                          disabled={inlineAuthOtpSent || inlineAuthBusy}
                        />
                        {inlineAuthOtpSent && (
                          <div>
                            <label
                              htmlFor="booking-auth-otp"
                              className="mb-1.5 block text-sm font-semibold"
                            >
                              {tc("verification_code")}
                            </label>
                            <input
                              id="booking-auth-otp"
                              inputMode="numeric"
                              maxLength={10}
                              value={inlineAuthOtp}
                              onChange={(e) => setInlineAuthOtp(e.target.value)}
                              autoComplete="one-time-code"
                              className="field tracking-[0.4em]"
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={inlineAuthBusy}
                          onClick={inlineAuthOtpSent ? verifyInlineAuthOtp : sendInlineAuthOtp}
                          className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-60"
                        >
                          {inlineAuthBusy && <Loader2 className="size-4 animate-spin" />}
                          {inlineAuthOtpSent ? tc("verify_and_continue") : tc("continue")}
                        </button>
                        {inlineAuthOtpSent && (
                          <button
                            type="button"
                            onClick={() => {
                              setInlineAuthOtpSent(false);
                              setInlineAuthOtp("");
                            }}
                            className="w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
                          >
                            {tc("use_a_different_number")}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <div>
                          <label
                            htmlFor="booking-auth-email"
                            className="mb-1.5 block text-sm font-semibold"
                          >
                            {tc("email_address")}
                          </label>
                          <input
                            id="booking-auth-email"
                            type="email"
                            value={inlineAuthEmail}
                            onChange={(e) => setInlineAuthEmail(e.target.value)}
                            autoComplete="email"
                            disabled={inlineAuthEmailOtpSent || inlineAuthBusy}
                            className="field"
                          />
                        </div>
                        {inlineAuthEmailOtpSent && (
                          <div>
                            <label
                              htmlFor="booking-auth-email-otp"
                              className="mb-1.5 block text-sm font-semibold"
                            >
                              {tc("verification_code")}
                            </label>
                            <input
                              id="booking-auth-email-otp"
                              inputMode="numeric"
                              maxLength={10}
                              value={inlineAuthOtp}
                              onChange={(e) => setInlineAuthOtp(e.target.value)}
                              autoComplete="one-time-code"
                              className="field tracking-[0.4em]"
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={inlineAuthBusy}
                          onClick={
                            inlineAuthEmailOtpSent
                              ? verifyInlineAuthEmailOtp
                              : sendInlineAuthEmailOtp
                          }
                          className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-60"
                        >
                          {inlineAuthBusy && <Loader2 className="size-4 animate-spin" />}
                          {inlineAuthEmailOtpSent ? tc("verify_and_continue") : tc("continue")}
                        </button>
                        {inlineAuthEmailOtpSent && (
                          <button
                            type="button"
                            onClick={() => {
                              setInlineAuthEmailOtpSent(false);
                              setInlineAuthOtp("");
                            }}
                            className="w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
                          >
                            {tc("use_a_different_email")}
                          </button>
                        )}
                      </>
                    )}

                    {!inlineAuthOtpSent && !inlineAuthEmailOtpSent && (
                      <>
                        <p className="text-center text-sm">
                          <button
                            type="button"
                            onClick={() =>
                              setInlineAuthMethod(inlineAuthMethod === "phone" ? "email" : "phone")
                            }
                            className="font-semibold text-muted-foreground underline underline-offset-4"
                          >
                            {inlineAuthMethod === "phone"
                              ? tc("continue_with_email")
                              : tc("continue_with_phone")}
                          </button>
                        </p>

                        <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground">
                          <span className="h-px flex-1 bg-border" />
                          {tc("or")}
                          <span className="h-px flex-1 bg-border" />
                        </div>

                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => inlineOAuth("google")}
                            disabled={inlineAuthBusy}
                            className="press flex min-h-12 w-full items-center gap-3 rounded-2xl glass-soft px-4 text-base font-semibold disabled:opacity-60"
                          >
                            <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
                              <path
                                fill="#FFC107"
                                d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
                              />
                              <path
                                fill="#FF3D00"
                                d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
                              />
                              <path
                                fill="#4CAF50"
                                d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
                              />
                              <path
                                fill="#1976D2"
                                d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
                              />
                            </svg>
                            {tc("continue_with_google")}
                          </button>
                          <button
                            type="button"
                            onClick={() => inlineOAuth("apple")}
                            disabled={inlineAuthBusy}
                            className="press flex min-h-12 w-full items-center gap-3 rounded-2xl glass-soft px-4 text-base font-semibold disabled:opacity-60"
                          >
                            <Apple className="size-4 shrink-0" />
                            {tc("continue_with_apple")}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* Step 6 — payment method. "Pay at salon" is the only option that actually
                collects anything today; no online payment gateway is wired up yet (see
                DALLTY_FINANCIAL_ARCHITECTURE.md). A business's deposit setting, if any, is
                shown as information only — the amount actually due is always resolved
                server-side at confirm time, never trusted from here. */}
            {step === 5 && (
              <section className="mt-7 animate-fade-up">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div>
                    <h2 className="text-h2">{tc("payment")}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {tc("how_youll_pay_for_this_appointment")}
                    </p>
                  </div>
                  <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
                </div>

                {bookingPhase === "hold_expired" && (
                  <div className="mt-5 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
                    <p className="text-sm font-semibold text-destructive">
                      {bookingErrorMessage("HOLD_EXPIRED", tb)}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        resetHold();
                        setSlot(null);
                        setStep(3);
                      }}
                      className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
                    >
                      {tb("hold.pick_new_time")}
                    </button>
                  </div>
                )}

                <div
                  className={`mt-5 rounded-3xl glass p-6 ${bookingPhase === "hold_expired" ? "hidden" : ""}`}
                >
                  <p className="text-sm font-bold text-muted-foreground">{tc("payment_method")}</p>
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-(image:--gradient-lime) p-4 shadow-(--shadow-glow-lime)">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-lime-foreground/15 text-lime-foreground">
                        <Wallet className="size-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-lime-foreground">
                          {tc("pay_at_salon")}
                        </p>
                        <p className="text-xs font-semibold text-lime-foreground/80">
                          {tc("nothing_to_pay_right_now")}
                        </p>
                      </div>
                    </div>
                    <div className="grid size-7 shrink-0 place-items-center rounded-full bg-lime-foreground text-lime">
                      <Check className="size-4" strokeWidth={3} />
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-4">
                    <span className="text-sm font-semibold text-muted-foreground">
                      {tc("total_due_at_salon")}
                    </span>
                    <span className="text-lg font-extrabold">
                      {formatMoney(promo ? promo.final : basePrice, currency, lang)}
                    </span>
                  </div>

                  {business?.require_deposit && Number(business.deposit_percent) > 0 && (
                    <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-gold/10 p-3.5">
                      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-gold" />
                      <p className="text-xs font-semibold text-foreground/80">
                        {tc("this_shop_requires_a_deposit_about", {
                          v1: business.deposit_percent,
                          v2: formatMoney(
                            ((promo ? promo.final : basePrice) * Number(business.deposit_percent)) /
                              100,
                            currency,
                            lang,
                          ),
                        })}
                      </p>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Step 7 — booking confirmation */}
            {step === 6 && (
              <section className="mt-7 animate-fade-up">
                {!bookingResult ? (
                  <>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                      <h2 className="text-h2">{tc("confirm_your_booking")}</h2>
                      <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
                    </div>
                    {bookingPhase === "hold_expired" && (
                      <div className="mt-4 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
                        <p className="text-sm font-semibold text-destructive">
                          {bookingErrorMessage("HOLD_EXPIRED", tb)}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            resetHold();
                            setSlot(null);
                            setStep(3);
                          }}
                          className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
                        >
                          {tb("hold.pick_new_time")}
                        </button>
                      </div>
                    )}
                    {bookingPhase === "error" && (
                      <div className="mt-4 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
                        <p className="text-sm font-semibold text-destructive">
                          {bookingErrorMessage(bookingErrorCode ?? "", tb)}
                        </p>
                        <button
                          type="button"
                          onClick={() => confirmBooking.mutate()}
                          className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
                        >
                          {tb("hold.try_again")}
                        </button>
                      </div>
                    )}
                    {bookingPhase === "account_blocked" && (
                      <div className="mt-4 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
                        <p className="text-sm font-semibold text-destructive">
                          {bookingErrorMessage("CUSTOMER_ACCOUNT_REQUIRED", tb)}
                        </p>
                        <button
                          type="button"
                          onClick={async () => {
                            await supabase.auth.signOut();
                            // The existing hold was created under the now-signed-out
                            // (privileged) identity, so it can't be confirmed as-is --
                            // release it and send the customer back to pick a fresh slot,
                            // which will correctly ask them to sign in with a real customer
                            // account this time.
                            resetHold();
                            setBookingErrorCode(null);
                            setStep(3);
                          }}
                          className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
                        >
                          {tb("hold.sign_out_continue_as_customer")}
                        </button>
                      </div>
                    )}
                    <div className="mt-5 space-y-3 rounded-3xl glass p-6">
                      <Row label={tc("business")} value={business?.name ?? ""} />
                      <Row
                        label={tc("service")}
                        value={service ? `${service.name} · ${service.duration_minutes} min` : ""}
                      />
                      <Row label={tc("specialist")} value={staffMember?.full_name ?? ""} />
                      <Row
                        label={tc("when")}
                        value={
                          slot
                            ? formatInTimezone(
                                slot,
                                businessTz,
                                {
                                  weekday: "long",
                                  day: "numeric",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  hour12: false,
                                },
                                lang,
                              )
                            : ""
                        }
                        icon={<CalendarDays className="size-4" />}
                      />
                      <div className="mt-4 space-y-2 border-t border-border pt-4">
                        {promo && (
                          <>
                            <div className="flex items-center justify-between text-sm font-semibold text-muted-foreground">
                              <span>{tc("original_price")}</span>
                              <span>{formatMoney(basePrice, currency, lang)}</span>
                            </div>
                            <div className="flex items-center justify-between text-sm font-bold text-primary">
                              <span>{tc("discount_2", { v1: promo.code })}</span>
                              <span>-{formatMoney(promo.discount, currency, lang)}</span>
                            </div>
                          </>
                        )}
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-muted-foreground">
                            {promo ? tc("final_price") : tc("total")}
                          </span>
                          <span className="text-h2">
                            {formatMoney(promo ? promo.final : basePrice, currency, lang)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 rounded-3xl glass-soft p-4">
                      <label htmlFor="coupon" className="text-sm font-bold">
                        {tc("coupon_code")}{" "}
                        <span className="font-semibold text-muted-foreground">
                          {tc("optional")}
                        </span>
                      </label>
                      <div className="mt-2 flex gap-2">
                        <input
                          id="coupon"
                          value={coupon}
                          onChange={(e) => {
                            setCoupon(e.target.value);
                            setPromo(null);
                            setCouponError(null);
                          }}
                          placeholder={tc("enter_code")}
                          autoComplete="off"
                          className="field min-w-0 flex-1 font-semibold uppercase"
                        />
                        <button
                          type="button"
                          disabled={!coupon.trim() || applyCoupon.isPending}
                          onClick={() => applyCoupon.mutate()}
                          className="press min-h-12 shrink-0 rounded-2xl bg-secondary px-5 text-sm font-bold disabled:opacity-50"
                        >
                          {applyCoupon.isPending
                            ? tc("checking")
                            : promo
                              ? tc("applied")
                              : tc("apply")}
                        </button>
                      </div>
                      {couponError && (
                        <p className="mt-2 text-xs font-semibold text-destructive">{couponError}</p>
                      )}
                      {promo && (
                        <p className="mt-2 text-xs font-semibold text-primary">
                          {tc("applied_you_save", {
                            v1: promo.code,
                            v2: formatMoney(promo.discount, currency, lang),
                          })}
                        </p>
                      )}
                    </div>
                  </>
                ) : null}
              </section>
            )}
          </>
        )}
      </main>

      {/* Sticky action bar — hidden once the full-screen success takeover fires */}
      {tab === "book" && !bookingResult && (branchId || !needsBranchChoice) && (
        <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-3xl glass p-3">
            {step > 0 && step < 4 && (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="min-h-12 shrink-0 rounded-2xl glass-soft px-5 text-sm font-semibold"
              >
                {tc("back")}
              </button>
            )}
            {step < 6 ? (
              <button
                type="button"
                disabled={!canContinue}
                onClick={next}
                className="press min-h-12 flex-1 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-50"
              >
                {tc("continue")}
              </button>
            ) : (
              <button
                type="button"
                disabled={
                  confirmBooking.isPending || bookingPhase !== "held" || !phoneReady || !nameReady
                }
                onClick={() => confirmBooking.mutate()}
                className="press flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-60"
              >
                {confirmBooking.isPending ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <Check className="size-5" />
                )}
                {tc("confirm_booking")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Phones and tablets: the one main action, always in reach above the nav. */}
      {tab === "overview" && business && (servicesQuery.data?.length ?? 0) > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-40 px-3 md:bottom-4 lg:hidden">
          <Button
            variant="lime"
            size="lg"
            className="pointer-events-auto mx-auto flex w-full max-w-md rounded-full shadow-elevation-medium"
            onClick={startBooking}
          >
            {tc("book_now")}
          </Button>
        </div>
      )}

      {tab !== "book" && (
        <BottomNav
          tabs={[
            t("nav.home"),
            t("nav.search"),
            t("nav.bookings"),
            t("nav.favorites"),
            t("nav.profile"),
          ]}
        />
      )}
    </div>
  );
}

/**
 * Visible countdown of the server-issued hold's remaining time. Purely informational — the
 * server re-checks hold_expires_at itself at confirm time regardless of what this shows, so a
 * clock skew or a paused tab never lets a customer confirm past the real deadline.
 */
function HoldCountdown({
  phase,
  secondsLeft,
  tb,
}: {
  phase:
    | "idle"
    | "holding"
    | "held"
    | "confirming"
    | "success"
    | "hold_expired"
    | "slot_unavailable"
    | "account_blocked"
    | "error";
  secondsLeft: number;
  tb: (key: NamespaceKeyMap["booking"], vars?: Record<string, string | number>) => string;
}) {
  if (phase !== "held" && phase !== "confirming") return null;
  const urgent = secondsLeft <= 60;
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold tabular-nums ${
        urgent ? "bg-destructive/15 text-destructive" : "glass-soft"
      }`}
      role="timer"
      aria-live="polite"
    >
      <Clock className="size-3.5" />
      {tb("hold.countdown", { mm, ss })}
    </span>
  );
}

function Row({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        {icon ?? <Clock className="size-4" />}
        {label}
      </span>
      <span className="text-end text-sm font-bold">{value}</span>
    </div>
  );
}
