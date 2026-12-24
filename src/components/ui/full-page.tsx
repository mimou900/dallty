import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useRouter } from "@tanstack/react-router";

import { ArrowLeft } from "@/components/icons";
import { PageId } from "@/hooks/use-unsaved";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/**
 * A whole page opened from a list or a button, used everywhere on the salon side instead of a
 * window or a drawer. The title and the back arrow stay at the top, the content scrolls, and the
 * main button goes in an `ActionBar`. The phone's or the browser's Back button closes it.
 */
export function FullPage({
  open,
  onOpenChange,
  title,
  onBack,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What the arrow does instead of closing, for a page with several steps. */
  onBack?: () => void;
  children: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation("marketplace");
  const page = useBackToClose(open, () => onOpenChange(false));
  const close = page.leave;

  // Opened from state, not from a Radix trigger, so remember what had focus and hand it back.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            if (!opener.current?.isConnected) return;
            event.preventDefault();
            opener.current.focus({ preventScroll: true });
          }}
          className="fixed inset-0 z-(--z-drawer) flex flex-col bg-background outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-4"
        >
          <header className="shrink-0 border-b pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex min-h-16 max-w-2xl items-center gap-3 px-4">
              <button
                type="button"
                onClick={onBack ?? close}
                className="press flex min-h-12 shrink-0 items-center gap-1.5 rounded-full bg-secondary pe-4 ps-3 font-semibold"
              >
                <ArrowLeft className="size-5 rtl:rotate-180" weight="bold" />
                {t("back_word")}
              </button>
              <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-h3">
                {title}
              </DialogPrimitive.Title>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[var(--keyboard,0px)]">
            <div
              className={cn(
                "mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 pt-5",
                className,
              )}
            >
              <PageId.Provider value={page.id}>{children}</PageId.Provider>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The full pages open on top of this address, the last one in front. */
    pages?: string[];
  }
}

/**
 * Gives an open page its own step in the browser history, so Back closes it and nothing else.
 * `leave` is that same step back, so the arrow and the phone ask about unsaved changes alike.
 */
function useBackToClose(open: boolean, close: () => void) {
  const id = useId();
  const router = useRouter();
  const latest = useRef({ open, close });
  useLayoutEffect(() => {
    latest.current = { open, close };
  });

  useEffect(() => {
    if (!open) return;
    const pages = () => router.history.location.state.pages ?? [];
    if (!pages().includes(id)) {
      void router.navigate({
        to: ".",
        search: true,
        hash: true,
        state: (state) => ({ ...state, pages: [...pages(), id] }),
        resetScroll: false,
      });
    }
    const stop = router.history.subscribe(() => {
      if (!pages().includes(id)) latest.current.close();
    });
    return () => {
      stop();
      // Closed with the arrow or after saving: take the step back out of the history. Not when
      // the page moved on to another address, which is no longer ours to leave.
      setTimeout(() => {
        if (!latest.current.open && pages().at(-1) === id) router.history.back();
      });
    };
  }, [open, id, router]);

  function leave() {
    const pages = router.history.location.state.pages ?? [];
    if (pages.at(-1) === id) router.history.back();
    else latest.current.close();
  }
  return { id, leave };
}
