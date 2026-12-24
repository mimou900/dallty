export const NAMESPACES = {
  common: { status: "active" },
  client: { status: "active" },
  auth: { status: "active" },
  validation: { status: "active" },
  errors: { status: "active" },
  marketplace: { status: "active" },
  landing: { status: "active" },
  booking: { status: "active" },
  desk: { status: "active" },
  business: { status: "active" },
  customer: { status: "active" },
  services: { status: "active" },
  staff: { status: "active" },
  reviews: { status: "active" },
  settings: { status: "active" },
  notifications: { status: "active" },
  reports: { status: "active" },
  payments: { status: "active" },
  platform: { status: "active" },

  emails: { status: "active" },
  metadata: { status: "reserved", plannedFor: "International SEO" },
} as const satisfies Record<string, { status: "active" | "reserved"; plannedFor?: string }>;

export type NamespaceName = keyof typeof NAMESPACES;

export type ActiveNamespace = {
  [K in NamespaceName]: (typeof NAMESPACES)[K]["status"] extends "active" ? K : never;
}[NamespaceName];

export const ACTIVE_NAMESPACES = (Object.keys(NAMESPACES) as NamespaceName[]).filter(
  // Emails are written by the server: their texts are never sent to the browser.
  (n) => NAMESPACES[n].status === "active" && n !== "emails",
) as ActiveNamespace[];
