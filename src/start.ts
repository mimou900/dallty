import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { confirmIdentityWhenAsked } from "@/features/auth/identity";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  // The Supabase auth email hook authenticates itself (Standard Webhooks
  // signature, verified inside the route) and must pass through untouched —
  // it needs to return its own JSON error shape, not the HTML error page.
  if (new URL(request.url).pathname === "/auth/email-hook") {
    return next();
  }
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(request), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  functionMiddleware: [confirmIdentityWhenAsked, attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware],
}));
