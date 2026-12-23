import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { PropImage, type PropName } from "@/components/shared/prop-image";

/** Sign-in and sign-up screens: logo, language and one thing to do. */
export function SimplePage({ prop, children }: { prop: PropName; children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      <div className="hidden bg-pink-soft lg:block">
        <div className="sticky top-0 grid h-dvh place-items-center">
          <PropImage name={prop} eager className="size-[min(30rem,70%)]" />
        </div>
      </div>
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-4">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex min-h-11 items-center">
            <img src={wordmarkUrl} alt="Dallty" className="h-8 w-auto object-contain" />
          </Link>
          <LanguageSwitcher variant="icon" />
        </div>
        <div className="pt-8 lg:my-auto">{children}</div>
      </main>
    </div>
  );
}
