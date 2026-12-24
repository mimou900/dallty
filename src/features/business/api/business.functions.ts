import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  businessRegistrationSchema,
  type BusinessRegistration,
} from "@/features/business/business-schema";
import { withAudience } from "@/features/business/audience";
import { resolveUniqueSlug } from "@/features/business/server/slug.server";
import { slugify } from "@/features/business/slug";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/**
 * Finishes a business registration: attaches the pending business record to
 * the signed-in owner. Ownership always comes from the verified session,
 * never from the request body. Refuses if the account already owns a business.
 */
export const registerBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: BusinessRegistration) => businessRegistrationSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const ownerId = context.userId;

    // Platform admins manage every business; they never own one themselves.
    const { data: isPlatformAdmin } = await context.supabase.rpc("is_platform_admin", {
      _user_id: ownerId,
    });
    if (isPlatformAdmin) {
      throw new Error("Platform admin accounts manage businesses — they cannot own one.");
    }

    const { data: found, error: userError } = await supabaseAdmin.auth.admin.getUserById(ownerId);
    if (userError || !found?.user) throw new Error("Account not found — sign up again.");

    const { data: existing } = await supabaseAdmin
      .from("businesses")
      .select("id")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (existing) throw new Error("This account already has a business.");

    // Project 13: trial length now comes from the chosen plan's own configured
    // trial_duration_days (Super-Admin-editable), not a hardcoded 14 days.
    const { resolvePlanTrialEndsAt } =
      await import("@/features/subscriptions/server/subscription.server");
    const b = data.business;
    const resolvedTrial = await resolvePlanTrialEndsAt(supabaseAdmin, b.plan);
    const trialEnds = resolvedTrial.trialEndsAt;

    const { data: countryRow } = await supabaseAdmin
      .from("countries")
      .select("iso_code, currency_code, timezone")
      .eq("iso_code", b.countryCode)
      .maybeSingle();
    const { data: fallbackCountry } = countryRow
      ? { data: countryRow }
      : await supabaseAdmin
          .from("countries")
          .select("iso_code, currency_code, timezone")
          .eq("iso_code", "DZ")
          .single();
    const resolvedCountry = countryRow ?? fallbackCountry!;

    const { value: rawSlug, usable } = slugify(b.name);
    const slugBase = usable
      ? rawSlug
      : `business-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
    const slug = await resolveUniqueSlug({
      supabase: supabaseAdmin,
      table: "businesses",
      redirectTable: "business_slug_redirects",
      redirectColumn: "old_slug",
      base: slugBase,
    });

    const { data: business, error } = await supabaseAdmin
      .from("businesses")
      .insert({
        owner_id: ownerId,
        slug,
        slug_source: "auto",
        name: b.name,
        description: b.description || null,
        business_type: b.businessType || b.categories[0],
        categories: b.categories,
        ...(b.audience ? { amenities: withAudience([], b.audience) } : {}),

        business_email: b.businessEmail,
        business_phone: b.businessPhone,
        website_url: b.website || null,
        instagram_url: b.instagram || null,
        facebook_url: b.facebook || null,
        tiktok_url: b.tiktok || null,
        country: b.country,
        country_code: resolvedCountry.iso_code,
        currency: resolvedCountry.currency_code,
        timezone: resolvedCountry.timezone,
        city: b.city,
        area: b.area || b.district || b.city,
        area_ar: b.areaAr || null,
        district: b.district || null,
        address: b.address,
        postal_code: b.postalCode || null,
        maps_url: b.mapsUrl || null,
        latitude: b.latitude ?? null,
        longitude: b.longitude ?? null,
        opens_at: b.opensAt,
        closes_at: b.closesAt,
        employee_count: b.employeeCount,
        branch_count: b.branchCount,
        logo_url: b.logoUrl || null,
        cover_url: b.coverUrl || null,
        image_url: b.coverUrl || null,
        plan: b.plan,
        trial_ends_at: trialEnds,
        terms_accepted_at: new Date().toISOString(),
        // Until the owner switches it on, they accept each request. Paid ones confirm themselves.
        booking_confirmation: "manual",
        instant_booking: false,
        status: "pending",
        is_active: true,
        phone: b.businessPhone,
      })
      .select("id")
      .single();
    if (error) throw new Error(sanitizeDbError(error));

    if (b.hours?.length) {
      const { saveOpeningHours } = await import("@/features/business/server/branch.server");
      // The salon exists by now: without its hours the owner can still set them in the settings.
      await saveOpeningHours(supabaseAdmin, business.id, b.hours).catch((failure: unknown) =>
        console.error("[businesses] opening hours not saved", business.id, failure),
      );
    }

    // Signing up only ever gives the "client" role, so owning a salon is what
    // opens the salon side.
    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: ownerId, role: "business_owner" }, { onConflict: "user_id,role" });
    if (roleError) throw new Error(sanitizeDbError(roleError));

    const { createSubscriptionForNewBusiness } =
      await import("@/features/subscriptions/server/subscription.server");
    await createSubscriptionForNewBusiness(supabaseAdmin, {
      businessId: business.id,
      planKey: resolvedTrial.planKey,
      trialDurationDays: resolvedTrial.trialDurationDays,
      trialEndsAt: resolvedTrial.trialEndsAt,
    });

    if (b.services.length) {
      await supabaseAdmin.from("services").insert(
        b.services.slice(0, 20).map((name) => ({
          business_id: business.id,
          name,
          category: "general",
          duration_minutes: 60,
          price: 0,
        })),
      );
    }

    if (b.galleryUrls.length) {
      await supabaseAdmin.from("business_gallery").insert(
        b.galleryUrls.slice(0, 12).map((url, index) => ({
          business_id: business.id,
          url,
          category: "interior",
          sort_order: index,
        })),
      );
    }

    const { notifyBusinessStatus } =
      await import("@/features/business/server/business-status-email.server");
    const { requestLang } = await import("@/features/notifications/email-templates/lang.server");
    await notifyBusinessStatus({
      to: b.businessEmail || found.user.email,
      businessName: b.name,
      lang: requestLang(),
      status: "pending",
      businessId: business.id,
    });

    return { businessId: business.id, trialEndsAt: trialEnds };
  });

/** After an owner sends their salon for approval. */
export const reportSalonSent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { data: own } = await supabaseAdmin
      .from("businesses")
      .select("id")
      .eq("id", data.businessId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!own) throw new Error("NOT_ALLOWED");
    await assertRateLimit(supabaseAdmin, `salon_sent:${data.businessId}`, 5, 60);
    const { tellTeamSalonWaiting } =
      await import("@/features/platform/server/salon-approval.server");
    await tellTeamSalonWaiting(supabaseAdmin, data.businessId);
    return { ok: true };
  });
