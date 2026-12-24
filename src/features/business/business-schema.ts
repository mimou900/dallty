import { z } from "zod";

import { passwordSchema, rulesFor } from "@/features/auth/password-policy";
import { isRealNumber } from "@/lib/phone";

/** Business accounts always use the privileged (strong) policy. */
export const PASSWORD_RULES = rulesFor("privileged");

export const strongPassword = passwordSchema("privileged");

export const phoneSchema = z
  .string()
  .trim()
  .refine(isRealNumber, "Use international format, e.g. +9715xxxxxxx");

export const BUSINESS_TYPES = [
  "Beauty salon",
  "Barbershop",
  "Nail studio",
  "Spa & wellness",
  "Skin clinic",
  "Makeup studio",
  "Hair studio",
  "Other",
] as const;

const TYPE_FOR_CATEGORY: Record<string, (typeof BUSINESS_TYPES)[number]> = {
  "Hair Salon": "Hair studio",
  Barbershop: "Barbershop",
  "Beauty Salon": "Beauty salon",
  "Nail Salon": "Nail studio",
  Spa: "Spa & wellness",
  Massage: "Spa & wellness",
  "Wellness Center": "Spa & wellness",
  "Makeup Studio": "Makeup studio",
  "Permanent Makeup": "Makeup studio",
  Skincare: "Skin clinic",
  "Laser Hair Removal": "Skin clinic",
};

/** Owners only choose what they do; the search filter needs the kind of place. */
export function businessTypeFor(category: string | undefined) {
  return (category && TYPE_FOR_CATEGORY[category]) || "Beauty salon";
}

export const PLANS = [
  {
    id: "starter" as const,
    name: "Starter",
    price: "Free",
    tagline: "For a single chair getting started",
    features: ["1 location", "Up to 3 staff", "Online bookings", "Basic dashboard"],
  },
  {
    id: "professional" as const,
    name: "Professional",
    price: "AED 199 / mo",
    tagline: "For growing salons with a full team",
    features: [
      "Up to 3 locations",
      "Unlimited staff",
      "Marketing & campaigns",
      "Advanced analytics",
      "Waitlist & auto-booking",
    ],
  },
  {
    id: "enterprise" as const,
    name: "Enterprise",
    price: "Talk to us",
    tagline: "Multi-branch groups and franchises",
    features: [
      "Unlimited locations",
      "Custom roles & permissions",
      "API access",
      "Dedicated success manager",
      "Priority support",
    ],
  },
];

export const hoursSchema = z
  .array(
    z.object({
      weekday: z.number().int().min(0).max(6),
      is_closed: z.boolean(),
      opens_at: z.string().max(8),
      closes_at: z.string().max(8),
    }),
  )
  .max(7);

export const businessDetailsSchema = z.object({
  name: z.string().trim().min(2, "Business name is required").max(120),
  businessType: z.string().trim().max(80).optional().default(""),
  categories: z
    .array(z.string().trim().min(2).max(60))
    .min(1, "Pick at least one category")
    .max(13),
  /** Asked in the form; without it the salon's types decide (features/business/audience.ts). */
  audience: z.enum(["women", "men", "both"]).optional(),
  description: z.string().trim().max(2000).optional().default(""),
  businessEmail: z.string().trim().email("Enter a valid business email").max(255),
  businessPhone: phoneSchema,
  website: z.string().trim().max(255).optional().default(""),
  instagram: z.string().trim().max(255).optional().default(""),
  facebook: z.string().trim().max(255).optional().default(""),
  tiktok: z.string().trim().max(255).optional().default(""),
  country: z.string().trim().min(2, "Country is required").max(80),
  countryCode: z.string().trim().length(2).default("DZ"),
  city: z.string().trim().min(2, "City is required").max(80),
  district: z.string().trim().max(80).optional().default(""),
  area: z.string().trim().max(80).optional().default(""),
  areaAr: z.string().trim().max(80).optional().default(""),
  address: z.string().trim().min(4, "Address is required").max(255),
  postalCode: z.string().trim().max(20).optional().default(""),
  mapsUrl: z.string().trim().max(500).optional().default(""),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  opensAt: z.string().regex(/^\d{2}:\d{2}$/),
  closesAt: z.string().regex(/^\d{2}:\d{2}$/),
  /** The week, day by day. `opensAt` and `closesAt` are the usual hours. */
  hours: hoursSchema.optional(),
  employeeCount: z.number().int().min(1).max(2000).optional().default(1),
  branchCount: z.number().int().min(1).max(500).optional().default(1),
  services: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
  // Signed storage URLs carry a long JWT token, so allow generous lengths.
  logoUrl: z.string().trim().max(4000).optional().default(""),
  coverUrl: z.string().trim().max(4000).optional().default(""),
  galleryUrls: z.array(z.string().trim().max(4000)).max(12).optional().default([]),
  plan: z.enum(["starter", "professional", "enterprise"]).optional().default("starter"),
});

export const businessRegistrationSchema = z.object({
  userId: z.string().uuid(),
  business: businessDetailsSchema,
});

export type BusinessDetails = z.infer<typeof businessDetailsSchema>;
export type BusinessRegistration = z.infer<typeof businessRegistrationSchema>;
