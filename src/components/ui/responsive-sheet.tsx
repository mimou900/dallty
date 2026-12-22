import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "@/components/icons";

import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/**
 * The one window of the app. A bottom sheet on phones and tablets (drag down,
 * tap outside or Escape to close), a centred dialog on desktop. Header and
 * footer stay put and only the body scrolls. Focus trapping, focus return and
 * scroll locking come from Radix/Vaul, so call sites never hand-roll them.
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  onBack,
  children,
  footer,
  tall = false,
  className,
  bodyClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Shows a back arrow before the title, for multi-step content. */
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Fixed near-full height on phones: long lists that must not jump around. */
  tall?: boolean;
  /** Desktop dialog width, e.g. `lg:max-w-2xl`. */
  className?: string;
  bodyClassName?: string;
}) {
  const { t } = useTranslation("marketplace");
  const desktop = useBreakpoint() === "desktop";

  // Sheets are opened from state, not from a Radix trigger, so remember what
  // had focus and hand it back on close (keyboard and screen reader users).
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  const returnFocus = (event: Event) => {
    if (!opener.current?.isConnected) return;
    event.preventDefault();
    opener.current.focus({ preventScroll: true });
  };

  const iconButton =
    "grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary";
  const Title = desktop ? DialogTitle : DrawerTitle;
  const Description = desktop ? DialogDescription : DrawerDescription;
  const Close = desktop ? DialogClose : DrawerClose;

  const content = (
    <>
      <header className="flex shrink-0 items-center gap-1 px-2 py-2 ps-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={t("back_aria")}
            className={cn(iconButton, "-ms-2")}
          >
            <ArrowLeft className="size-5 rtl:rotate-180" />
          </button>
        )}
        <Title className="min-w-0 flex-1 truncate py-1">{title}</Title>
        <Close aria-label={t("close_aria")} className={iconButton}>
          <X className="size-5" />
        </Close>
      </header>
      <Description className={description ? "px-4 pb-3" : "sr-only"}>
        {description ?? title}
      </Description>
      <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-4", bodyClassName)}>
        {children}
      </div>
      {footer ? (
        <footer className="shrink-0 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {footer}
        </footer>
      ) : (
        <div aria-hidden className="h-[max(1rem,env(safe-area-inset-bottom))] shrink-0" />
      )}
    </>
  );

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPortal>
          <DialogOverlay />
          <DialogPrimitive.Content
            onCloseAutoFocus={returnFocus}
            className={cn(
              "fixed left-1/2 top-1/2 z-(--z-drawer) flex max-h-[min(44rem,calc(100dvh-4rem))] w-[calc(100%-4rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-4xl border bg-card shadow-elevation-high outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
              className,
            )}
          >
            {content}
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        onCloseAutoFocus={returnFocus}
        className={cn("mx-auto w-full md:max-w-2xl", tall && "h-[94dvh]")}
      >
        {content}
      </DrawerContent>
    </Drawer>
  );
}
