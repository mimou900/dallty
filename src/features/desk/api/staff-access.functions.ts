import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/** Owner view: login state of each team member + pending join requests. */
export const listStaffAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertManagesSalon } = await import("@/features/desk/server/staff-access.server");
    await assertManagesSalon(context, data.businessId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: staff }, { data: requests }] = await Promise.all([
      supabaseAdmin
        .from("staff")
        .select("id, full_name, email, phone, user_id, invited_at, invite_accepted_at")
        .eq("business_id", data.businessId),
      supabaseAdmin
        .from("staff_join_requests")
        .select("id, user_id, full_name, title, phone, message, status, created_at")
        .eq("business_id", data.businessId)
        .eq("status", "pending")
        .neq("user_id", context.userId)
        .order("created_at", { ascending: false }),
    ]);

    const emails = new Map<string, string>();
    await Promise.all(
      (requests ?? []).map(async (r) => {
        const { data: u } = await supabaseAdmin.auth.admin.getUserById(r.user_id);
        if (u?.user?.email) emails.set(r.user_id, u.user.email);
      }),
    );

    return {
      accounts: (staff ?? []).map((s) => ({
        staffId: s.id,
        email: s.email ?? null,
        phone: s.phone ?? null,
        hasLogin: Boolean(s.user_id),
        invitedAt: s.invited_at ?? null,
        acceptedAt: s.invite_accepted_at ?? null,
      })),
      requests: (requests ?? []).map((r) => ({
        id: r.id,
        userId: r.user_id,
        email: emails.get(r.user_id) ?? null,
        fullName: r.full_name,
        title: r.title,
        phone: r.phone ?? null,
        message: r.message ?? null,
        createdAt: r.created_at,
      })),
    };
  });

/** Creates the login for a team member and emails them a password-setup link. */
export const inviteStaffMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        staffId: z.string().uuid(),
        email: z.string().email(),
        origin: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertManagesSalon, ensureStaffAuthUser, passwordLink, safeOrigin } =
      await import("@/features/desk/server/staff-access.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/features/notifications/email-templates/send-email");
    const { requestLang } = await import("@/features/notifications/email-templates/lang.server");

    const { data: member, error } = await supabaseAdmin
      .from("staff")
      .select("id, business_id, full_name, user_id")
      .eq("id", data.staffId)
      .single();
    if (error) throw new Error(sanitizeDbError(error));
    await assertManagesSalon(context, member.business_id, { identity: true });

    const { data: business } = await supabaseAdmin
      .from("businesses")
      .select("name")
      .eq("id", member.business_id)
      .single();

    const email = data.email.trim().toLowerCase();
    const { userId } = await ensureStaffAuthUser(supabaseAdmin, email, member.full_name);
    // An owner's account opens the owner's side: it cannot be someone's place in a team as well.
    const { data: owned, error: ownedError } = await supabaseAdmin
      .from("businesses")
      .select("id")
      .eq("owner_id", userId)
      .limit(1);
    if (ownedError) throw new Error(sanitizeDbError(ownedError));
    if (owned.length) throw new Error("OWNER_ACCOUNT");

    await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: "specialist" }, { onConflict: "user_id,role" });

    const { error: linkError } = await supabaseAdmin
      .from("staff")
      .update({
        email,
        user_id: userId,
        invited_at: new Date().toISOString(),
        // Another account has not agreed to anything yet (see `acceptPlace`).
        ...(member.user_id !== userId && { invite_accepted_at: null }),
      })
      .eq("id", member.id);
    if (linkError) throw new Error(sanitizeDbError(linkError));

    const url = await passwordLink(supabaseAdmin, email, safeOrigin(data.origin));
    const result = await sendEmail(
      email,
      {
        key: "staff_invite",
        lang: requestLang(),
        vars: { business: business?.name ?? "Dallty" },
        ctaUrl: url,
      },
      `staff-invite-${member.id}-${Date.now()}`,
    );

    return { sent: result.sent, email };
  });

/** Sends an existing team member a fresh password recovery link. */
export const sendStaffPasswordLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ staffId: z.string().uuid(), origin: z.string().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertManagesSalon, passwordLink, safeOrigin } =
      await import("@/features/desk/server/staff-access.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendEmail } = await import("@/features/notifications/email-templates/send-email");
    const { requestLang } = await import("@/features/notifications/email-templates/lang.server");

    const { data: member, error } = await supabaseAdmin
      .from("staff")
      .select("id, business_id, full_name, email, user_id")
      .eq("id", data.staffId)
      .single();
    if (error) throw new Error(sanitizeDbError(error));
    await assertManagesSalon(context, member.business_id, { identity: true });
    if (!member.email) throw new Error("Add a login email for this team member first");

    const { data: business } = await supabaseAdmin
      .from("businesses")
      .select("name")
      .eq("id", member.business_id)
      .single();

    const url = await passwordLink(supabaseAdmin, member.email, safeOrigin(data.origin));
    const result = await sendEmail(
      member.email,
      {
        key: "staff_reset",
        lang: requestLang(),
        vars: { business: business?.name ?? "Dallty" },
        ctaUrl: url,
      },
      `staff-recovery-${member.id}-${Date.now()}`,
    );
    return { sent: result.sent, email: member.email };
  });

/** Owner approves or rejects a specialist's request to join the team. */
export const reviewStaffRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ requestId: z.string().uuid(), approve: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertManagesSalon } = await import("@/features/desk/server/staff-access.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: request, error } = await supabaseAdmin
      .from("staff_join_requests")
      .select("id, user_id, business_id, full_name, title, status")
      .eq("id", data.requestId)
      .single();
    if (error) throw new Error(sanitizeDbError(error));
    await assertManagesSalon(context, request.business_id);
    if (request.user_id === context.userId) throw new Error("OWN_SALON");
    // Taken before anything else happens, so two taps cannot add the person twice.
    const { data: taken, error: takeError } = await supabaseAdmin
      .from("staff_join_requests")
      .update({
        status: data.approve ? "approved" : "rejected",
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", request.id)
      .eq("status", "pending")
      .select("id");
    if (takeError) throw new Error(sanitizeDbError(takeError));
    if (!taken.length) throw new Error("That request was already reviewed");

    const { data: business } = await supabaseAdmin
      .from("businesses")
      .select("name")
      .eq("id", request.business_id)
      .single();

    let staffId: string | null = null;

    if (data.approve) {
      const { data: existing } = await supabaseAdmin
        .from("staff")
        .select("id")
        .eq("business_id", request.business_id)
        .eq("user_id", request.user_id)
        .maybeSingle();

      if (existing) {
        staffId = existing.id;
      } else {
        const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(request.user_id);
        const { data: created, error: createError } = await supabaseAdmin
          .from("staff")
          .insert({
            business_id: request.business_id,
            user_id: request.user_id,
            full_name: request.full_name,
            title: request.title,
            email: authUser?.user?.email ?? null,
            is_active: true,
            invite_accepted_at: new Date().toISOString(),
          })
          .select("id")
          .single();
        if (createError) {
          await supabaseAdmin
            .from("staff_join_requests")
            .update({ status: "pending", reviewed_by: null, reviewed_at: null })
            .eq("id", request.id);
          throw new Error(sanitizeDbError(createError));
        }
        staffId = created.id;
      }

      await supabaseAdmin
        .from("user_roles")
        .upsert({ user_id: request.user_id, role: "specialist" }, { onConflict: "user_id,role" });
    }

    const { error: updateError } = await supabaseAdmin
      .from("staff_join_requests")
      .update({ staff_id: staffId })
      .eq("id", request.id);
    if (updateError) throw new Error(sanitizeDbError(updateError));

    await supabaseAdmin.from("notifications").insert({
      user_id: request.user_id,
      kind: data.approve ? "staff_request_approved" : "staff_request_rejected",
      // The rest is said in the reader's own language, from the kind.
      title: business?.name ?? "",
      body: "",
      deep_link: data.approve ? "/admin/my-salons" : null,
    });

    return { ok: true, staffId };
  });

/** Asks a salon for a place in its team. Nothing opens until its owner says yes. */
export const askToJoin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({ businessId: z.string().uuid(), title: z.string().trim().min(1).max(60) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    await assertRateLimit(supabaseAdmin, `join_salon:${context.userId}`, 10, 60);

    const [salon, owned, member, person] = await Promise.all([
      supabaseAdmin
        .from("businesses")
        .select("id, owner_id")
        .eq("id", data.businessId)
        .eq("status", "approved")
        .maybeSingle(),
      supabaseAdmin.from("businesses").select("id").eq("owner_id", context.userId).limit(1),
      supabaseAdmin
        .from("staff")
        .select("id")
        .eq("business_id", data.businessId)
        .eq("user_id", context.userId)
        .limit(1),
      supabaseAdmin.from("profiles").select("full_name, phone").eq("id", context.userId).single(),
    ]);
    for (const { error } of [salon, owned, member, person])
      if (error) throw new Error(sanitizeDbError(error));
    if (owned.data?.length) throw new Error("OWNER_ACCOUNT");
    if (member.data?.length) throw new Error("ALREADY_IN_TEAM");
    // Nobody could answer at a salon that has not joined Dallty yet.
    if (!salon.data?.owner_id) throw new Error("SALON_NOT_JOINED");

    const { error } = await supabaseAdmin.from("staff_join_requests").insert({
      user_id: context.userId,
      business_id: data.businessId,
      full_name: person.data?.full_name?.trim() || "—",
      phone: person.data?.phone ?? null,
      title: data.title,
    });
    // Asked already: the first request is still waiting.
    if (error?.code === "23505") return { ok: true };
    if (error) throw new Error(sanitizeDbError(error));
    await supabaseAdmin.from("notifications").insert({
      user_id: salon.data.owner_id,
      kind: "staff_request_new",
      title: person.data?.full_name ?? "",
      body: "",
      deep_link: "/admin/staff",
    });
    return { ok: true };
  });

/** Takes back a request nobody has answered yet. */
export const cancelJoin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ requestId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("staff_join_requests")
      .delete()
      .eq("id", data.requestId)
      .eq("user_id", context.userId)
      .eq("status", "pending");
    if (error) throw new Error(sanitizeDbError(error));
    return { ok: true };
  });

const placeInput = z.object({
  staffId: z.string().uuid(),
  services: z
    .array(
      z.object({
        serviceId: z.string().uuid(),
        price: z.number().int().min(1).max(1_000_000).nullable(),
      }),
    )
    .min(1)
    .max(200),
});

/**
 * A professional says they do work in a salon that added them. Until then that salon's
 * appointments never touch their calendar in another one: anyone can type someone's email.
 */
export const acceptPlace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ staffId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: accepted, error } = await supabaseAdmin
      .from("staff")
      .update({ invite_accepted_at: new Date().toISOString() })
      .eq("id", data.staffId)
      .eq("user_id", context.userId)
      .eq("is_active", true)
      .select("id");
    if (error) throw new Error(sanitizeDbError(error));
    if (!accepted.length) throw new Error("NOT_AUTHORIZED");
    return { ok: true };
  });

/** What a professional does in one of their salons, and at what price. Other salons keep theirs. */
export const saveMyServices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => placeInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: place, error } = await supabaseAdmin
      .from("staff")
      .select("id, business_id, full_name, businesses(owner_id)")
      .eq("id", data.staffId)
      .eq("user_id", context.userId)
      .eq("is_active", true)
      .maybeSingle();
    if (error) throw new Error(sanitizeDbError(error));
    if (!place) throw new Error("NOT_AUTHORIZED");

    const wanted = new Map(data.services.map((s) => [s.serviceId, s.price]));
    const [offered, before] = await Promise.all([
      supabaseAdmin.from("services").select("id").eq("business_id", place.business_id),
      supabaseAdmin
        .from("staff_services")
        .select("id, service_id, custom_price")
        .eq("staff_id", place.id)
        .is("branch_id", null),
    ]);
    if (offered.error) throw new Error(sanitizeDbError(offered.error));
    if (before.error) throw new Error(sanitizeDbError(before.error));
    const known = new Set(offered.data.map((s) => s.id));
    if ([...wanted.keys()].some((id) => !known.has(id))) throw new Error("SERVICE_UNAVAILABLE");

    // Only what changed is written, so their own durations stay as the salon set them.
    const had = new Map(before.data.map((row) => [row.service_id, row]));
    const added = [...wanted].filter(([id]) => !had.has(id));
    const gone = before.data.filter((row) => !wanted.has(row.service_id));
    const priced = before.data.filter((row) => {
      const price = wanted.get(row.service_id);
      return price !== undefined && price !== (row.custom_price && Number(row.custom_price));
    });
    if (!added.length && !gone.length && !priced.length) return { ok: true };
    const results = await Promise.all([
      added.length
        ? supabaseAdmin.from("staff_services").insert(
            added.map(([id, price]) => ({
              staff_id: place.id,
              service_id: id,
              custom_price: price,
            })),
          )
        : null,
      gone.length
        ? supabaseAdmin
            .from("staff_services")
            .delete()
            .in(
              "id",
              gone.map((row) => row.id),
            )
        : null,
      ...priced.map((row) =>
        supabaseAdmin
          .from("staff_services")
          .update({ custom_price: wanted.get(row.service_id) ?? null })
          .eq("id", row.id),
      ),
    ]);
    const failed = results.find((r) => r?.error);
    if (failed?.error) throw new Error(sanitizeDbError(failed.error));
    if (place.businesses?.owner_id)
      await supabaseAdmin.from("notifications").insert({
        user_id: place.businesses.owner_id,
        kind: "staff_services_changed",
        title: place.full_name,
        body: "",
        deep_link: "/admin/staff",
      });
    return { ok: true };
  });
