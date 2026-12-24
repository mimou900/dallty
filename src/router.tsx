import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RouteSkeleton } from "@/components/shared/route-skeleton";

export const getRouter = () => {
  const queryClient = new QueryClient({
    // Without a connection a button says so, instead of turning until there is one.
    defaultOptions: { mutations: { networkMode: "always" } },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // Generic content-shaped skeleton for any route's loader (the root's i18n
    // preload, or a slow page loader) that takes a moment — delayed so a
    // fast, already-cached navigation never flashes it, held for a minimum
    // stretch once shown so it never flickers in and out. Every route,
    // including home, uses this same real skeleton.
    defaultPendingComponent: RouteSkeleton,
    defaultPendingMs: 150,
    defaultPendingMinMs: 400,
  });

  return router;
};
