import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Camera, Check, Loader, Plus, X } from "@/components/icons";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { signedUrl, uploadTo } from "@/lib/storage";
import { PhotoEditor } from "@/components/shared/photo-editor";
import { importSocialPhoto } from "@/features/account/api/social-photo.functions";
import { useAutosave } from "@/lib/use-autosave";
import { SERVICE_CATEGORIES } from "@/features/desk/queries/services";
import { ClientShell } from "@/components/shared/client-shell";
import { AccountSecurity } from "@/features/account/components/account-security";
import { SignOutButton } from "@/features/account/components/sign-out-button";
import { BirthdayField } from "@/features/account/components/birthday-field";
import { PropImage, propForService } from "@/components/shared/prop-image";
import { Avatar } from "@/components/shared/tiles";
import { useCatalogLabels } from "@/features/business/catalog-labels";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

type ClientKey = NamespaceKeyMap["client"];
/** What is stored (always English) and how it reads. */
const HAIR_TYPES: [string, ClientKey][] = [
  ["Straight", "hair_straight"],
  ["Wavy", "hair_wavy"],
  ["Curly", "hair_curly"],
  ["Coily", "hair_coily"],
];
const SKIN_TYPES: [string, ClientKey][] = [
  ["Normal", "skin_normal"],
  ["Dry", "skin_dry"],
  ["Oily", "skin_oily"],
  ["Combination", "skin_combination"],
  ["Sensitive", "skin_sensitive"],
];
const GENDERS: [string, ClientKey][] = [
  ["Female", "gender_female"],
  ["Male", "gender_male"],
  ["Prefer not to say", "gender_private"],
];
// Common salon-relevant allergens shown as one-tap chips; a person can still add anything
// else by typing it — allergies stays the same free-text `profiles.allergies` column
// (comma-joined here), no schema change needed for the nicer chip UI.
const COMMON_ALLERGENS = ["Fragrance", "Latex", "Nickel", "Sulfates", "Parabens", "Essential oils"];
type AllergenKey = Extract<NamespaceKeyMap["client"], `allergen_${string}`>;
/** The saved value stays English; only the label is translated. */
const allergenKey = (a: string) => `allergen_${a.toLowerCase().replace(" ", "_")}` as AllergenKey;
const fieldInputClass = "field text-foreground";

const EMPTY = {
  full_name: "",
  hair_type: "",
  skin_type: "",
  allergies: "",
  beauty_notes: "",
  birthday: "",
  gender: "",
  favorite_categories: [] as string[],
};
type ProfileForm = typeof EMPTY;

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
      <p className="mb-2 font-semibold">{title}</p>
      {children}
    </div>
  );
}

/** One of a few answers, all visible. Tap the chosen one again to clear it. */
function Pick({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: [string, ClientKey][];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t: tc } = useTranslation("client");
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([stored, label]) => {
          const on = value === stored;
          return (
            <button
              key={stored}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? "" : stored)}
              className={`press flex min-h-12 items-center gap-1.5 rounded-2xl border-2 px-4 font-semibold ${
                on ? "border-primary bg-primary-surface" : "bg-card"
              }`}
            >
              {on && <Check aria-hidden className="size-4" weight="bold" />}
              {tc(label)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** One subject. */
function Card({
  title,
  help,
  children,
}: {
  title: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-5 rounded-3xl border bg-card p-5 sm:p-6">
      <div>
        <h2 className="text-h3">{title}</h2>
        {help && <p className="mt-1 text-muted-foreground">{help}</p>}
      </div>
      {children}
    </section>
  );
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
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [form, setForm] = useState(EMPTY);

  const {
    state: saved,
    queue,
    retry,
  } = useAutosave<Partial<ProfileForm>>(async (patch) => {
    const { error } = await supabase
      .from("profiles")
      .update(
        Object.fromEntries(
          Object.entries(patch)
            .map(([key, value]) => [key, typeof value === "string" ? value.trim() || null : value])
            // A name being retyped is empty for a moment: keep the last one until then.
            .filter(([key, value]) => key !== "full_name" || value),
        ),
      )
      .eq("id", user!.id);
    if (error) throw error;
    void queryClient.invalidateQueries({ queryKey: ["booking-profile"] });
  });
  /** Everything saves by itself, a moment after the last change. */
  const change = (patch: Partial<ProfileForm>) => {
    setForm((now) => ({ ...now, ...patch }));
    queue(patch);
  };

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

  // Filled in once: what is typed since then is newer than any answer from the server.
  const filled = useRef(false);
  useEffect(() => {
    if (!profile || filled.current) return;
    filled.current = true;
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
    // No photo yet: take the one from the Google account, if there is one.
    const photo = profile.avatar_url
      ? Promise.resolve(profile.avatar_url)
      : importSocialPhoto().then((r) => r.path);
    photo.then((path) => signedUrl("avatars", path)).then(setAvatarUrl, () => {});
  }, [profile]);

  async function saveAvatar(file: File) {
    const path = await uploadTo("avatars", user!.id, file);
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: path })
      .eq("id", user!.id);
    if (error) throw error;
    setAvatarUrl(await signedUrl("avatars", path));
    toast.success(tc("photo_updated"));
  }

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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        {/* Left column (desktop): identity, rewards. Stacks above everything on mobile. */}
        <div className="space-y-6 lg:sticky lg:top-24">
          <section className="rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6">
            <div className="flex items-start gap-4">
              <div className="relative shrink-0">
                <Avatar
                  name={form.full_name || user?.email || "?"}
                  photo={avatarUrl}
                  className="size-18 text-3xl"
                />
                <label className="press absolute -bottom-1 -end-1 grid size-9 cursor-pointer place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-elevation-low">
                  <Camera className="size-4" />
                  <span className="sr-only">{tc("upload_a_profile_photo")}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      setNewPhoto(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-h3 text-balance">
                  {completedCount === totalFields ? form.full_name : tc("complete_your_profile")}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {tc("of_details_completed", { v1: completedCount, v2: totalFields })}
                </p>
                <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-lime transition-[width] duration-500"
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
            onSubmit={(e) => e.preventDefault()}
            className="scroll-mt-24 space-y-5"
          >
            <div role="status" className="flex min-h-6 items-center gap-2 px-1 font-semibold">
              {saved === "failed" ? (
                <button type="button" onClick={retry} className="text-destructive underline">
                  {tc("not_saved")}
                </button>
              ) : (
                <>
                  {saved === "saving" ? (
                    <Loader aria-hidden className="size-4 animate-spin" />
                  ) : (
                    <Check aria-hidden className="size-4" weight="bold" />
                  )}
                  {tc(saved === "saving" ? "saving" : saved === "saved" ? "saved_now" : "autosave")}
                </>
              )}
            </div>
            <Card title={tc("personal_information")}>
              <label className="block">
                <span className="mb-2 block font-semibold">{tc("full_name")}</span>
                <input
                  value={form.full_name}
                  onChange={(e) => change({ full_name: e.target.value })}
                  maxLength={100}
                  autoComplete="name"
                  placeholder={tc("your_name")}
                  className={fieldInputClass}
                />
              </label>
              <BirthdayField value={form.birthday} onChange={(birthday) => change({ birthday })} />
              <Pick
                title={tc("gender")}
                options={GENDERS}
                value={form.gender}
                onChange={(gender) => change({ gender })}
              />
            </Card>

            <Card title={tc("for_salons")} help={tc("details_sub")}>
              <Pick
                title={tc("hair_type")}
                options={HAIR_TYPES}
                value={form.hair_type}
                onChange={(hair_type) => change({ hair_type })}
              />
              <Pick
                title={tc("skin_type")}
                options={SKIN_TYPES}
                value={form.skin_type}
                onChange={(skin_type) => change({ skin_type })}
              />

              <Field title={tc("allergies")}>
                <AllergiesField value={form.allergies} onChange={(v) => change({ allergies: v })} />
              </Field>

              <Field title={tc("beauty_notes")}>
                <textarea
                  value={form.beauty_notes}
                  onChange={(e) => change({ beauty_notes: e.target.value })}
                  maxLength={300}
                  rows={2}
                  placeholder={tc("anything_a_specialist_should_know_before")}
                  className={`${fieldInputClass} resize-none py-3`}
                />
              </Field>
            </Card>

            <Card title={tc("im_usually_looking_for")}>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {SERVICE_CATEGORIES.map((cat) => {
                  const on = form.favorite_categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        change({
                          favorite_categories: on
                            ? form.favorite_categories.filter((c) => c !== cat)
                            : [...form.favorite_categories, cat],
                        })
                      }
                      className={`press relative flex flex-col items-center gap-1 rounded-2xl border-2 p-2 text-center text-sm font-semibold leading-tight ${
                        on ? "border-primary bg-primary-surface" : "bg-card"
                      }`}
                    >
                      <PropImage name={propForService(cat)} className="size-14" />
                      <span className="text-balance">{serviceCategory(cat)}</span>
                      {on && (
                        <span className="absolute end-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
                          <Check aria-hidden className="size-3.5" weight="bold" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </Card>
          </form>

          <AccountSecurity />
          <SignOutButton />
        </div>
      </div>
      <PhotoEditor
        photo={newPhoto}
        shape="round"
        onDone={saveAvatar}
        onClose={() => setNewPhoto(null)}
      />
    </ClientShell>
  );
}
