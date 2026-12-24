import { useEffect, useRef } from "react";
import type PhotoSwipe from "photoswipe";
import "photoswipe/style.css";

import { slidesOf, startOf } from "@/features/business/photo-slides";
import type { ProfilePhoto } from "@/features/business/use-business-gallery";
import { useTranslation } from "@/lib/i18n/hooks";

type Size = { width: number; height: number };

/** Photos come without their size, and zooming needs it. */
function sizeOf(src: string): Promise<Size | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * The one full-screen photo viewer, for every gallery on the site. Swipe between photos, pinch or
 * double tap to zoom, drag down or press Back to close; arrows, wheel and keyboard on a computer.
 * PhotoSwipe does the gestures and is only downloaded when a photo is opened.
 */
export function PhotoViewer({
  photos,
  index,
  onClose,
}: {
  photos: ProfilePhoto[];
  index: number | null;
  onClose: () => void;
}) {
  const { t: tc } = useTranslation("client");
  const latest = useRef({ photos, onClose, tc });
  useEffect(() => {
    latest.current = { photos, onClose, tc };
  });

  useEffect(() => {
    if (index === null) return;
    let viewer: PhotoSwipe | null = null;
    let cancelled = false;
    const { photos, tc } = latest.current;
    // In Arabic the next photo comes from the left, so the row runs the other way.
    const rtl = document.documentElement.dir === "rtl";
    const slides = slidesOf(photos, rtl);
    const start = startOf(slides, photos[index]?.id);
    if (!slides.length) return;

    async function open() {
      const [{ default: Viewer }, first] = await Promise.all([
        import("photoswipe"),
        sizeOf(slides[start].src),
      ]);
      if (cancelled) return;
      const pswp = new Viewer({
        dataSource: slides.map((s, i) => ({
          src: s.src,
          alt: s.caption ?? tc("business_photo"),
          width: (i === start && first?.width) || 1200,
          height: (i === start && first?.height) || 1200,
        })),
        index: start,
        loop: false,
        bgOpacity: 1,
        showHideAnimationType: "fade",
        wheelToZoom: true,
        counter: false,
        secondaryZoomLevel: (zoom) => Math.max(zoom.fit * 2.5, Math.min(zoom.fill, 4)),
        maxZoomLevel: (zoom) => Math.max(zoom.fit * 5, 2),
        closeTitle: tc("close"),
        zoomTitle: tc("zoom"),
        arrowPrevTitle: tc(rtl ? "next_photo" : "previous_photo"),
        arrowNextTitle: tc(rtl ? "previous_photo" : "next_photo"),
        errorMsg: tc("photo_failed"),
      });
      viewer = pswp;

      pswp.on("uiRegister", () => {
        pswp.ui?.registerElement({
          name: "position",
          order: 5,
          appendTo: "bar",
          onInit: (el) => {
            el.className = "pswp__counter";
            el.setAttribute("aria-live", "polite");
            const show = () => {
              const at = rtl ? slides.length - pswp.currIndex : pswp.currIndex + 1;
              el.textContent = slides.length > 1 ? `${at} / ${slides.length}` : "";
            };
            pswp.on("change", show);
            show();
          },
        });
      });

      // Android's Back button closes the photo and stays on the page. An iPhone has no such
      // button: there the cross or a drag down closes it.
      const Watcher = (
        window as { CloseWatcher?: new () => { onclose: (() => void) | null; destroy(): void } }
      ).CloseWatcher;
      const watcher = Watcher ? new Watcher() : null;
      if (watcher) watcher.onclose = () => pswp.close();

      pswp.on("destroy", () => {
        watcher?.destroy();
        viewer = null;
        if (!cancelled) latest.current.onClose();
      });
      pswp.init();
      pswp.element?.setAttribute("aria-label", tc("photo_gallery"));

      const source = pswp.options.dataSource as Size[];
      slides.forEach((slide, i) => {
        if (i === start) return;
        void sizeOf(slide.src).then((size) => {
          if (!size || viewer !== pswp) return;
          Object.assign(source[i], size);
          pswp.refreshSlideContent(i);
        });
      });
    }

    open().catch(() => {
      if (!cancelled) latest.current.onClose();
    });
    return () => {
      cancelled = true;
      viewer?.destroy();
    };
  }, [index]);

  return null;
}
