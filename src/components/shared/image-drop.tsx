import { useEffect, useRef, useState } from "react";
import { Camera, Crop, Undo } from "@/components/icons";
import { toast } from "sonner";

import { useTranslation } from "@/lib/i18n/hooks";
import { Star } from "@/components/shared/field-label";
import { PhotoEditor, type PhotoShape } from "@/components/shared/photo-editor";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * One photo: tap to choose, place it in its frame, tap again to change. The file stays in memory
 * so it can be uploaded when the form is saved.
 */
export function ImageDrop({
  label,
  required = false,
  file,
  onChange,
  currentUrl,
  shape = "square",
  className,
}: {
  label: string;
  required?: boolean;
  file: File | null;
  onChange: (file: File | null) => void;
  /** Already saved photo, shown until a new one is chosen. */
  currentUrl?: string | null;
  shape?: PhotoShape;
  className?: string;
}) {
  const { t } = useTranslation("desk");
  const { t: tc } = useTranslation("common");
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // The photo as it was chosen, so it can be placed again without losing its edges.
  const [chosen, setChosen] = useState<Blob | null>(null);
  const [editing, setEditing] = useState<Blob | null>(null);

  function pick(next: File | null | undefined) {
    if (!next) return;
    setChosen(next);
    setEditing(next);
  }

  async function adjust() {
    try {
      const original = file && chosen;
      setEditing(original || (await (await fetch(currentUrl!)).blob()));
    } catch {
      toast.error(t("photo_bad"));
    }
  }

  const shown = preview ?? currentUrl;

  return (
    <div>
      <span className="mb-2 block text-lg font-semibold">
        {label}
        {required && <Star />}
      </span>
      <div className={cn(shape !== "wide" && "flex items-center gap-4")}>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            "relative overflow-hidden rounded-3xl bg-secondary",
            shape === "wide" ? "aspect-[16/8]" : "size-36 shrink-0",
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
        </div>
        {shown && (
          <div
            className={cn("flex gap-2", shape === "wide" ? "mt-3 flex-wrap" : "flex-1 flex-col")}
          >
            <Button type="button" onClick={() => inputRef.current?.click()}>
              <Camera />
              {t("photo_change")}
            </Button>
            <Button type="button" variant="secondary" onClick={() => void adjust()}>
              <Crop />
              {tc("photo_adjust")}
            </Button>
            {file && (
              <Button type="button" variant="ghost" onClick={() => onChange(null)}>
                <Undo />
                {t("photo_undo")}
              </Button>
            )}
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label={label}
        className="hidden"
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <PhotoEditor
        photo={editing}
        shape={shape}
        onDone={onChange}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}
