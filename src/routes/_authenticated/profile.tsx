import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Camera, Loader2, Plus, Save, Star, Wallet, X } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { signedUrl, uploadTo } from "@/lib/storage";
import { prepareImageForUpload } from "@/lib/image-upload";
import { SERVICE_CATEGORIES } from "@/lib/admin";
import { ClientShell } from "@/components/dallty/client-shell";
import { AccountSecurity } from "@/components/dallty/account-security";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/dallty/select";
import { useCatalogLabels } from "@/lib/catalog-labels";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

const HAIR_TYPES = ["Straight", "Wavy", "Curly", "Coily"];
const SKIN_TYPES = ["Normal", "Dry", "Oily", "Combination", "Sensitive"];
const GENDERS = ["Female", "Male", "Prefer not to say"];
// Common salon-relevant allergens shown as one-tap chips; a person can still add anything
// else by typing it — allergies stays the same free-text `profiles.allergies` column
// (comma-joined here), no schema change needed for the nicer chip UI.
const COMMON_ALLERGENS = ["Fragrance", "Latex", "Nickel", "Sulfates", "Parabens", "Essential oils"];
type AllergenKey = Extract<NamespaceKeyMap["client"], `allergen_${string}`>;
/** The saved value stays English; only the label is translated. */
const allergenKey = (a: string) => `allergen_${a.toLowerCase().replace(" ", "_")}` as AllergenKey;
/** Radix Select can't take an empty-string item value, so "no selection" needs a sentinel. */
const UNSET = "__unset__";

const fieldInputClass = "field text-foreground";
const selectTriggerClass = "border border-border bg-card";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "Your beauty profile — Dallty" },
      {
        name: "description",
        content:
          "Keep your details, hair and skin type, allergies and language preferences up to date so every salon visit is tailored to you.",
      },
      { property: "og:title", content: "Your beauty profile — Dallty" },
      {
        property: "og:description",
        content: "Personalise your Dallty profile for tailored salon recommendations.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProfilePage,
});

function Field({ children, title }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-sm font-bold">{title}</p>
      {children}
    </div>
  );
}

/** Section eyebrow shared by Personal information and every AccountSecurity block, so the
 *  settings half of the page reads as one consistent list rather than mismatched cards. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="text-h3">{children}</h2>;
}

/** Multi-select chips over the existing free-text `allergies` column (comma-joined) — keeps
 *  the current data model (no migration) while presenting the "pick or type, then remove
 *  with ×" interaction the redesign calls for. */
function AllergiesField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const { t: tc } = useTranslation("client");
  const selected = useMemo(
    () =>
      value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [value],
  );
  const [draft, setDraft] = useState("");

  function commit(next: string[]) {
    onChange(next.join(", "));
  }

  function addCustom() {
    const v = draft.trim();
    if (!v) return;
    if (!selected.includes(v)) commit([...selected, v]);
    setDraft("");
  }

  return (
    <div>
      {selected.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-2">
          {selected.map((item) => (
            <span
              key={item}
              className="flex items-center gap-1.5 rounded-full border border-rose/25 bg-rose/15 ps-4 text-sm font-semibold text-rose-foreground"
            >
              {COMMON_ALLERGENS.includes(item) ? tc(allergenKey(item)) : item}
              <button
                type="button"
                onClick={() => commit(selected.filter((s) => s !== item))}
                aria-label={tc("remove", { v1: item })}
                className="grid size-11 place-items-center rounded-full hover:bg-rose/20"
              >
                <X className="size-4" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {COMMON_ALLERGENS.filter((a) => !selected.includes(a)).map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => commit([...selected, a])}
            className="flex min-h-11 items-center gap-1 rounded-full border bg-card px-4 text-sm font-semibold"
          >
            <Plus className="size-4" />
            {tc(allergenKey(a))}
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addCustom();
            }
          }}
          placeholder={tc("add_another_eg_a_specific_dye")}
          aria-label={tc("add_another_allergy")}
          maxLength={60}
          className={fieldInputClass}
        />
        <button
          type="button"
          onClick={addCustom}
          disabled={!draft.trim()}
          className="press shrink-0 rounded-2xl border border-border bg-card px-4 text-sm font-bold disabled:opacity-50"
        >
          {tc("add")}
        </button>
      </div>
    </div>
  );
}

function ProfilePage() {
  const { serviceCategory } = useCatalogLabels();
  const { t: tc } = useTranslation("client");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    hair_type: "",
    skin_type: "",
    allergies: "",
    beauty_notes: "",
    birthday: "",
    gender: "",
    favorite_categories: [] as string[],
  });

  const profileQuery = useQuery({
    queryKey: ["profile", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user!.id)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const profile = profileQuery.data;

  useEffect(() => {
    if (!profile) return;
    setForm({
      full_name: profile.full_name ?? "",
      hair_type: profile.hair_type ?? "",
      skin_type: profile.skin_type ?? "",
      allergies: profile.allergies ?? "",
      beauty_notes: profile.beauty_notes ?? "",
      birthday: profile.birthday ?? "",
      gender: profile.gender ?? "",
      favorite_categories: profile.favorite_categories ?? [],
    });
    signedUrl("avatars", profile.avatar_url).then(setAvatarUrl);
  }, [profile]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: form.full_name.trim(),
          hair_type: form.hair_type || null,
          skin_type: form.skin_type || null,
          allergies: form.allergies.trim() || null,
          beauty_notes: form.beauty_notes.trim() || null,
          birthday: form.birthday || null,
          gender: form.gender || null,
          favorite_categories: form.favorite_categories,
        })
        .eq("id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success(tc("profile_saved"));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : tc("could_not_save")),
  });

  async function handleAvatar(file: File) {
    if (!user) return;
    if (!file.type.startsWith("image/")) {
      toast.error(tc("please_choose_a_photo"));
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      toast.error(tc("that_photo_is_too_large_try"));
      return;
    }
    setUploading(true);
    try {
      const optimized = await prepareImageForUpload(file, { maxDimension: 1024 });
      const path = await uploadTo("avatars", user.id, optimized);
      const { error } = await supabase
        .from("profiles")
        .update({ avatar_url: path })
        .eq("id", user.id);
      if (error) throw error;
      setAvatarUrl(await signedUrl("avatars", path));
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success(tc("photo_updated"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tc("upload_failed"));
    } finally {
      setUploading(false);
    }
  }

  const initials = useMemo(
    () =>
      (form.full_name || user?.email || "?")
        .split(" ")
        .map((p) => p[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    [form.full_name, user?.email],
  );

  // "2 of 5 details completed" — the five core fields the redesign's profile-completion
  // card tracks. Beauty notes/allergies/favorite categories are real, saved fields too,
  // just not part of this headline fraction.
  const completionFields = [
    form.full_name,
    form.birthday,
    form.gender,
    form.hair_type,
    form.skin_type,
  ];
  const completedCount = completionFields.filter(Boolean).length;
  const totalFields = completionFields.length;
  const completionPct = Math.round((completedCount / totalFields) * 100);

  return (
    <ClientShell
      title={tc("your_profile")}
      subtitle={tc("keep_your_details_and_preferences_up")}
      width="max-w-5xl"
      surface="cream"
    >
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr] lg:items-start lg:gap-8">
        {/* Left column (desktop): identity, rewards. Stacks above everything on mobile. */}
        <div className="space-y-6 lg:sticky lg:top-24">
          <section className="rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6">
            <div className="flex items-start gap-4">
              <div className="relative shrink-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={tc("your_profile_photo")}
                    className="size-16 rounded-3xl object-cover sm:size-[4.5rem]"
                  />
                ) : (
                  <div className="grid size-16 place-items-center rounded-3xl bg-primary-surface text-lg font-extrabold text-foreground sm:size-[4.5rem]">
                    {initials}
                  </div>
                )}
                <label className="press absolute -bottom-1 -end-1 grid size-8 cursor-pointer place-items-center rounded-2xl bg-primary text-primary-foreground shadow-elevation-low">
                  {uploading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Camera className="size-3.5" />
                  )}
                  <span className="sr-only">{tc("upload_a_profile_photo")}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleAvatar(file);
                    }}
                  />
                </label>
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-h3 truncate">
                  {completedCount === totalFields
                    ? tc("your_profile")
                    : tc("complete_your_profile")}
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {tc("of_details_completed", { v1: completedCount, v2: totalFields })}
                </p>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-500"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
              </div>
            </div>

            {completedCount < totalFields && (
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("personal-info")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                className="press mt-4 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-primary-surface text-sm font-bold text-foreground"
              >
                {tc("complete_profile")}
                <ArrowRight className="size-4 rtl:rotate-180" />
              </button>
            )}
          </section>
        </div>

        {/* Right column (desktop): personal information and account settings. */}
        <div className="space-y-6">
          <form
            id="personal-info"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
            className="scroll-mt-24 space-y-5 rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6"
          >
            <SectionLabel>{tc("personal_information")}</SectionLabel>

            <Field title={tc("full_name")}>
              <input
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                maxLength={100}
                placeholder={tc("your_name")}
                className={fieldInputClass}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field title={tc("birthday")}>
                <div className="relative">
                  <input
                    type="date"
                    value={form.birthday}
                    onChange={(e) => setForm({ ...form, birthday: e.target.value })}
                    max={new Date().toISOString().slice(0, 10)}
                    className={fieldInputClass}
                  />
                </div>
              </Field>
              <Field title={tc("gender")}>
                <Select
                  value={form.gender || UNSET}
                  onValueChange={(v) => setForm({ ...form, gender: v === UNSET ? "" : v })}
                >
                  <SelectTrigger className={selectTriggerClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNSET}>{tc("not_set")}</SelectItem>
                    {GENDERS.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field title={tc("hair_type")}>
                <Select
                  value={form.hair_type || UNSET}
                  onValueChange={(v) => setForm({ ...form, hair_type: v === UNSET ? "" : v })}
                >
                  <SelectTrigger className={selectTriggerClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNSET}>{tc("not_set")}</SelectItem>
                    {HAIR_TYPES.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field title={tc("skin_type")}>
                <Select
                  value={form.skin_type || UNSET}
                  onValueChange={(v) => setForm({ ...form, skin_type: v === UNSET ? "" : v })}
                >
                  <SelectTrigger className={selectTriggerClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNSET}>{tc("not_set")}</SelectItem>
                    {SKIN_TYPES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <Field title={tc("allergies")}>
              <AllergiesField
                value={form.allergies}
                onChange={(v) => setForm({ ...form, allergies: v })}
              />
            </Field>

            <Field title={tc("beauty_notes")}>
              <textarea
                value={form.beauty_notes}
                onChange={(e) => setForm({ ...form, beauty_notes: e.target.value })}
                maxLength={300}
                rows={2}
                placeholder={tc("anything_a_specialist_should_know_before")}
                className={`${fieldInputClass} resize-none py-3`}
              />
            </Field>

            <Field title={tc("im_usually_looking_for")}>
              <div className="flex flex-wrap gap-2">
                {SERVICE_CATEGORIES.map((cat) => {
                  const active = form.favorite_categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          favorite_categories: active
                            ? form.favorite_categories.filter((c) => c !== cat)
                            : [...form.favorite_categories, cat],
                        })
                      }
                      className={`press min-h-11 rounded-full px-4 text-sm font-semibold ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-foreground"
                      }`}
                    >
                      {serviceCategory(cat)}
                    </button>
                  );
                })}
              </div>
            </Field>

            <button
              type="submit"
              disabled={save.isPending}
              className="press flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-60"
            >
              {save.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              {tc("save_profile")}
            </button>
          </form>

          <AccountSecurity />
        </div>
      </div>
    </ClientShell>
  );
}
