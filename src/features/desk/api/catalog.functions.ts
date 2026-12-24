import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const uuid = z.string().uuid();
const link = z.string().trim().max(2000);

const serviceInput = z.object({
  businessId: uuid,
  /** Made by the page, so sending the same new service twice never adds it twice. */
  id: uuid,
  service: z.object({
    name: z.string().trim().min(1).max(120),
    category: z.string().trim().min(1).max(60),
    description: z.string().trim().max(4000).nullable(),
    duration_minutes: z.number().int().min(5).max(999),
    price: z.number().min(0).max(100_000_000),
    discount_price: z.number().min(0).max(100_000_000).nullable(),
    is_active: z.boolean(),
    image_url: link.nullable(),
    deposit: z.number().min(0).max(100_000_000).nullable(),
    processing_minutes: z.number().int().min(0).max(999),
    cleanup_minutes: z.number().int().min(0).max(999),
    tag: z.string().trim().max(60).nullable(),
  }),
  /** Everyone who does it. */
  staffIds: z.array(uuid).max(500),
});

/** A service and who does it, in one go: it is all saved, or the owner is told what was not. */
export const saveService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => serviceInput.parse(input))
  .handler(async ({ data, context }) => {
    const { assertCanManageBusiness } =
      await import("@/features/business/server/business-crm.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { writeService } = await import("@/features/desk/server/catalog.server");
    await assertCanManageBusiness(context, data.businessId);
    return writeService(supabaseAdmin, data);
  });

/** A professional adds a service they do in this salon. The owner can change or hide it. */
export const addMyService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => serviceInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { writeMyService } = await import("@/features/desk/server/catalog.server");
    return writeMyService(supabaseAdmin, context.userId, data);
  });

const personInput = z.object({
  businessId: uuid,
  id: uuid,
  person: z.object({
    full_name: z.string().trim().min(1).max(120),
    title: z.string().trim().max(60),
    avatar_url: link.nullable(),
    is_active: z.boolean(),
    /** Left out while the page does not know them: then they stay as they are. */
    email: z.string().trim().max(160).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    bio: z.string().trim().max(4000).nullable(),
    experience_years: z.number().int().min(0).max(80).nullable(),
    languages: z.array(z.string().trim().max(60)).max(20),
    certificates: z.array(z.string().trim().max(120)).max(40),
    portfolio: z.array(link).max(60),
    social_links: z.record(z.string().max(30), z.string().trim().max(300)),
  }),
  services: z
    .array(
      z.object({
        serviceId: uuid,
        customPrice: z.number().min(0).max(100_000_000).nullable(),
        customDuration: z.number().int().min(1).max(999).nullable(),
      }),
    )
    .max(500),
});

/** Someone in the team and what they do, in one go. */
export const savePerson = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => personInput.parse(input))
  .handler(async ({ data, context }) => {
    const { assertCanManageBusiness } =
      await import("@/features/business/server/business-crm.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { writePerson } = await import("@/features/desk/server/catalog.server");
    await assertCanManageBusiness(context, data.businessId);
    return writePerson(supabaseAdmin, data);
  });

/** Shows or hides a service, or lets a person be booked or not. */
export const setBookable = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        businessId: uuid,
        what: z.enum(["services", "staff"]),
        id: uuid,
        on: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertCanManageBusiness } =
      await import("@/features/business/server/business-crm.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { writeBookable } = await import("@/features/desk/server/catalog.server");
    await assertCanManageBusiness(context, data.businessId);
    await writeBookable(supabaseAdmin, data);
    return { ok: true };
  });

export type ServiceToSave = z.infer<typeof serviceInput>;
export type PersonToSave = z.infer<typeof personInput>;
