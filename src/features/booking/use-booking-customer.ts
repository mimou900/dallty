import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { type PhoneFieldValue } from "@/components/shared/phone-field";
import { guessCountryCode, isValidE164, splitE164, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";

/**
 * Who is booking, and what is still missing from their profile.
 */
export function useBookingCustomer() {
  const { user, loading: authLoading } = useAuth();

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

  // Asked right after signing in (see the gate before the steps); kept here only for an
  // older account whose name went missing in between.
  const [customerDraft, setCustomerDraft] = useState({ name: "" });

  // Once inline auth succeeds and the profile already has a name (e.g. from a Google
  // account), carry it into customerDraft so the name field doesn't ask again — but never
  // clobber something the customer already typed here themselves.
  useEffect(() => {
    if (!user || !profileQuery.isSuccess) return;
    const name = profileQuery.data?.full_name?.trim();
    if (name) setCustomerDraft((c) => (c.name ? c : { ...c, name }));
  }, [user, profileQuery.isSuccess, profileQuery.data]);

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

  return {
    identityLoading,
    identityComplete,
    needsPhone,
    phoneE164,
    needsInlineName,
    customerDraft,
    phone,
    profileQuery,
    phoneReady,
    nameReady,
    setCustomerDraft,
    setPhone,
  };
}

export type BookingCustomer = ReturnType<typeof useBookingCustomer>;
