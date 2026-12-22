import { useEffect, useState } from "react";
import { useTranslation } from "@/lib/i18n/hooks";

/** Section links for the salon page. Reviews is its own tab because it loads its
 *  own data; the rest scroll the page. */
const SECTIONS = [
  { id: "about", label: "about" },
  { id: "services", label: "services" },
  { id: "team", label: "meet_the_team" },
  { id: "photos", label: "photos" },
  { id: "other", label: "nav_other" },
] as const;

export function BusinessProfileNav({
  activeTab,
  onOpenReviews,
}: {
  activeTab: "overview" | "reviews";
  onOpenReviews: () => void;
}) {
  const { t: tc } = useTranslation("client");
  const [activeSection, setActiveSection] = useState<string>("about");

  useEffect(() => {
    if (activeTab !== "overview") return;

    // A plain "activation line" ~140px below the top of the viewport (roughly where content
    // clears the sticky header + this nav) — the active tab is whichever section's top has
    // most recently crossed above that line. Deliberately NOT "whichever section
    // IntersectionObserver currently reports as intersecting": a long section (e.g. Services,
    // with a dozen cards) stays "intersecting" for the entire time its bottom is still on
    // screen, which — with a naive "pick the topmost intersecting entry" rule — kept Services
    // permanently highlighted even after scrolling well into Team below it. Recomputing
    // straight from getBoundingClientRect on every scroll tick sidesteps that: it only cares
    // about each section's current position, not how long it's been "intersecting".
    const ACTIVATION_LINE = 140;
    let ticking = false;

    function recompute() {
      ticking = false;
      let current: (typeof SECTIONS)[number]["id"] = SECTIONS[0].id;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= ACTIVATION_LINE) current = s.id;
      }
      setActiveSection(current);
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(recompute);
    }

    recompute();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [activeTab]);

  function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div
      role="tablist"
      aria-label={tc("business_profile_sections")}
      className="scrollbar-hide mx-auto mt-2 flex max-w-7xl gap-6 overflow-x-auto border-b px-4 sm:px-6"
    >
      {SECTIONS.map((s) => {
        const selected = activeTab === "overview" && activeSection === s.id;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => scrollToSection(s.id)}
            className={`min-h-11 shrink-0 border-b-2 font-semibold transition-colors ${
              selected
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground"
            }`}
          >
            {tc(s.label)}
          </button>
        );
      })}
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === "reviews"}
        onClick={onOpenReviews}
        className={`min-h-11 shrink-0 border-b-2 font-semibold transition-colors ${
          activeTab === "reviews"
            ? "border-primary text-foreground"
            : "border-transparent text-muted-foreground"
        }`}
      >
        {tc("reviews")}
      </button>
    </div>
  );
}
