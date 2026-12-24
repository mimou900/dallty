import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useBusinessGallery } from "@/features/business/use-business-gallery";
import type { BranchHoursRow } from "@/features/business/business-hours";
import { fetchBusiness } from "@/features/business/fetch-business";
import type { Business } from "@/features/business/fetch-business";

/**
 * The salon itself: its details, branches, opening hours and photos.
 */
export function useBusinessProfile(businessSlug: string, initialBusiness: Business | undefined) {
  const businessQuery = useQuery({
    queryKey: ["business", businessSlug],
    queryFn: () => fetchBusiness(businessSlug),
    initialData: initialBusiness,
    // A phone often loses its connection for a moment: keep the loading screen and ask again
    // before saying there is a problem. A shop that does not exist is an answer, not an error.
    retry: 3,
    retryDelay: (attempt) => Math.min(500 * 2 ** attempt, 4000),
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

  const gallery = useBusinessGallery(business?.id);

  return {
    business,
    branchId,
    gallery,
    activeBranch,
    businessQuery,
    branchHoursQuery,
    needsBranchChoice,
    selectedBranchId,
    branches,
    setSelectedBranchId,
  };
}

export type BusinessProfile = ReturnType<typeof useBusinessProfile>;
