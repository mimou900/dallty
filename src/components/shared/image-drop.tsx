import { useEffect, useRef, useState } from "react";
import { Camera, Trash } from "@/components/icons";
import { toast } from "sonner";

import { useTranslation } from "@/lib/i18n/hooks";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { cn } from "@/lib/utils";

/**
 * One photo: tap to choose, tap again to change. The file stays in memory so
 * it can be uploaded when the form is saved.
 */
export function ImageDrop({
  label,
  file,
  onChange,
  currentUrl,
  aspect = "square",
  className,
}: {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  /** Already saved photo, shown until a new one is chosen. */
  currentUrl?: string | null;
  aspect?: "square" | "wide";
  className?: string;
}) {
  const { t } = useTranslation("desk");
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function pick(next: File | null | undefined) {
    if (!next) return;
    const small = await shrinkPhoto(next);
    if (small) onChange(small);
    else toast.error(t("photo_bad"));
  }

  const shown = preview ?? currentUrl;

  return (
    <div>
      <span className="mb-2 block text-lg font-semibold">{label}</span>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "relative overflow-hidden rounded-3xl bg-secondary",
          aspect === "wide" ? "aspect-[16/8]" : "size-36",
          className,
        )}
      >
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="press grid size-full place-items-center"
        >
          {shown ? (
            <img src={shown} alt={label} className="absolute inset-0 size-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-2 font-semibold">
              <Camera className="size-8" />
              {t("photo_add")}
            </span>
          )}
        </button>
        {file && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={t("remove")}
            className="press absolute bottom-2 end-2 grid size-11 place-items-center rounded-full bg-background text-destructive"
          >
            <Trash className="size-5" />
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label={label}
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
