import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Loader, Minus, Plus, Restart } from "@/components/icons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { useTranslation } from "@/lib/i18n/hooks";
import {
  type Crop,
  drawCrop,
  keepInFrame,
  MAX_ZOOM,
  START_CROP,
  wholeZoom,
} from "@/lib/photo-crop";
import { cn } from "@/lib/utils";

export type PhotoShape = "round" | "square" | "wide";

const SHAPES: Record<PhotoShape, { aspect: number; width: number }> = {
  round: { aspect: 1, width: 800 },
  square: { aspect: 1, width: 800 },
  wide: { aspect: 2, width: 1600 },
};
/** Enough to zoom into, and small enough for an old phone's memory. */
const WORK_SIDE = 2600;

async function open(photo: Blob) {
  const bitmap = await createImageBitmap(photo);
  const scale = Math.min(1, WORK_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/**
 * Move, zoom and turn a photo inside its frame, as on Instagram: a finger to move, two to zoom,
 * the wheel or the bar on a computer. What is in the frame is what gets saved, as a new picture,
 * so nothing hidden in the original file (a location, for example) ever leaves the phone.
 */
export function PhotoEditor({
  photo,
  shape,
  onDone,
  onClose,
}: {
  /** The chosen file, or null when closed. */
  photo: Blob | null;
  shape: PhotoShape;
  onDone: (file: File) => void | Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation("common");
  return (
    <FullPage
      open={Boolean(photo)}
      onOpenChange={(next) => !next && onClose()}
      title={t("photo_adjust")}
    >
      {photo && <Editor photo={photo} shape={shape} onDone={onDone} onClose={onClose} />}
    </FullPage>
  );
}

function Editor({
  photo,
  shape,
  onDone,
  onClose,
}: {
  photo: Blob;
  shape: PhotoShape;
  onDone: (file: File) => void | Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation("common");
  const { aspect, width } = SHAPES[shape];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [crop, setCrop] = useState<Crop>(START_CROP);
  const [busy, setBusy] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    let gone = false;
    open(photo).then(
      (canvas) => !gone && setImage(canvas),
      () => {
        if (gone) return;
        toast.error(t("photo_unreadable"));
        close.current();
      },
    );
    return () => {
      gone = true;
    };
  }, [photo, t]);

  useEffect(() => {
    if (image && canvasRef.current) drawCrop(canvasRef.current, image, aspect, crop);
  }, [image, aspect, crop]);

  const change = useCallback(
    (next: (now: Crop) => Partial<Crop>) =>
      setCrop((now) => (image ? keepInFrame(image, aspect, { ...now, ...next(now) }) : now)),
    [image, aspect],
  );

  // Fingers on the photo: one moves it, two also zoom it.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const middle = () => {
    const all = [...fingers.current.values()];
    const x = all.reduce((sum, p) => sum + p.x, 0) / all.length;
    const y = all.reduce((sum, p) => sum + p.y, 0) / all.length;
    return { x, y, spread: Math.hypot(all[0].x - x, all[0].y - y) };
  };
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!fingers.current.has(e.pointerId)) return;
    const before = middle();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = middle();
    const unit = e.currentTarget.clientWidth;
    change((now) => ({
      x: now.x + (after.x - before.x) / unit,
      y: now.y + (after.y - before.y) / unit,
      zoom: before.spread > 0 ? (now.zoom * after.spread) / before.spread : now.zoom,
    }));
  }
  const lift = (e: React.PointerEvent) => void fingers.current.delete(e.pointerId);

  // React listens to the wheel passively, which would also scroll the page.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      change((now) => ({ zoom: now.zoom * Math.exp(-e.deltaY / 500) }));
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => canvas.removeEventListener("wheel", wheel);
  }, [change]);

  const STEP = 0.03;
  const KEYS: Record<string, (now: Crop) => Partial<Crop>> = {
    ArrowLeft: (now) => ({ x: now.x - STEP }),
    ArrowRight: (now) => ({ x: now.x + STEP }),
    ArrowUp: (now) => ({ y: now.y - STEP }),
    ArrowDown: (now) => ({ y: now.y + STEP }),
  };

  async function done() {
    if (!image) return;
    setBusy(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = width / aspect;
      drawCrop(canvas, image, aspect, crop);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/webp", 0.88));
      if (!blob) throw new Error("no blob");
      // A browser that cannot write WebP gives PNG.
      const name = `photo.${blob.type.split("/")[1]}`;
      await onDone(new File([blob], name, { type: blob.type }));
      onClose();
    } catch {
      toast.error(t("photo_not_saved"));
      setBusy(false);
    }
  }

  const min = image ? wholeZoom(image, aspect, crop.turns) : 1;
  const zoomBy = (factor: number) => change((now) => ({ zoom: now.zoom * factor }));
  const round = "press grid size-12 shrink-0 place-items-center rounded-full bg-secondary";

  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 pb-6">
        <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-secondary">
          <canvas
            ref={canvasRef}
            width={width}
            height={width / aspect}
            tabIndex={0}
            role="img"
            aria-label={t("photo_move")}
            className="block w-full cursor-grab touch-none active:cursor-grabbing"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }}
            onPointerMove={move}
            onPointerUp={lift}
            onPointerCancel={lift}
            onKeyDown={(e) => {
              if (!KEYS[e.key]) return;
              e.preventDefault();
              change(KEYS[e.key]);
            }}
          />
          {/* The edge of the picture; darker outside a round one. */}
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-0 ring-2 ring-inset ring-white",
              shape === "round"
                ? "rounded-full shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)]"
                : "rounded-3xl",
            )}
          />
          {!image && (
            <span className="absolute inset-0 grid place-items-center">
              <Loader className="size-8 animate-spin" />
            </span>
          )}
        </div>
        <p className="text-center text-muted-foreground">{t("photo_move")}</p>
        <div className="flex w-full max-w-md items-center gap-3">
          <button
            type="button"
            aria-label={t("photo_smaller")}
            onClick={() => zoomBy(1 / 1.2)}
            className={round}
          >
            <Minus className="size-5" />
          </button>
          <input
            type="range"
            aria-label={t("photo_zoom")}
            min={0}
            max={1}
            step={0.005}
            // Each step of the bar zooms by the same proportion.
            value={Math.log(crop.zoom / min) / Math.log(MAX_ZOOM / min)}
            onChange={(e) => {
              const zoom = min * (MAX_ZOOM / min) ** Number(e.target.value);
              change(() => ({ zoom }));
            }}
            className="h-11 min-w-0 flex-1 accent-primary"
          />
          <button
            type="button"
            aria-label={t("photo_larger")}
            onClick={() => zoomBy(1.2)}
            className={round}
          >
            <Plus className="size-5" />
          </button>
          <button
            type="button"
            aria-label={t("photo_turn")}
            onClick={() => change((now) => ({ ...START_CROP, turns: (now.turns + 3) % 4 }))}
            className={round}
          >
            <Restart className="size-5" />
          </button>
        </div>
      </div>
      <ActionBar>
        <Button
          type="button"
          variant="lime"
          size="lg"
          className="w-full"
          disabled={!image || busy}
          onClick={() => void done()}
        >
          {busy && <Loader className="animate-spin" />}
          {t("photo_use")}
        </Button>
      </ActionBar>
    </>
  );
}
