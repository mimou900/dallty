import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader } from "@/components/icons";
import { toast } from "sonner";
import { Problem, TextInput } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { invalidateCatalogue } from "@/features/desk/queries/services";
import { updateBusinessSlug } from "@/features/business/api/business-slug.functions";
import { useTranslation } from "@/lib/i18n/hooks";
import { validateSlugFormat } from "@/features/business/slug";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

type DeskKey = NamespaceKeyMap["desk"];

/** The salon's address on the internet. The old link keeps working. */
export function SalonLink({ businessId, slug }: { businessId: string; slug: string }) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const [value, setValue] = useState(slug);
  const [problem, setProblem] = useState<DeskKey | null>(null);
  const save = useMutation({
    mutationFn: () =>
      updateBusinessSlug({ data: { businessId, newSlug: value, redirectType: "owner_rename" } }),
    onSuccess: () => {
      toast.success(t("saved"));
      void queryClient.invalidateQueries({ queryKey: ["business-settings", businessId] });
      invalidateCatalogue(queryClient);
    },
    // Taken, or changed too often.
    onError: () => setProblem("set_link_refused"),
  });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const ok = validateSlugFormat(value).valid;
        setProblem(ok ? null : "set_link_bad");
        if (ok) save.mutate();
      }}
    >
      <p dir="ltr" className="break-all rounded-2xl bg-secondary p-4 text-lg">
        dallty.com/business/<strong>{value}</strong>
      </p>
      <TextInput
        label={t("set_link_name")}
        dir="ltr"
        maxLength={60}
        value={value}
        onChange={(next) => setValue(next.toLowerCase().replace(/\s+/g, "-"))}
      />
      <Problem message={problem} />
      <Button
        type="submit"
        variant="lime"
        size="lg"
        className="w-full"
        disabled={save.isPending || value === slug}
      >
        {save.isPending && <Loader className="animate-spin" />}
        {t("save")}
      </Button>
    </form>
  );
}
