import { Link } from "@tanstack/react-router";
import { Star } from "@/components/icons";

import { ProfileAvatar } from "@/features/business/components/profile-kit";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { useLocale } from "@/lib/i18n";
import { proParam } from "@/features/business/public-profile";

export type TeamMember = {
  id: string;
  full_name: string;
  full_name_ar: string | null;
  title: string | null;
  title_ar: string | null;
  avatar_url: string | null;
  is_verified?: boolean;
};

/** The people who work here. Each one opens their own page. */
export function BusinessTeam({
  staff,
  ratings,
}: {
  staff: TeamMember[];
  ratings: Map<string, { avg: number; count: number }>;
}) {
  const { lang } = useLocale();
  return (
    <ul className="scrollbar-hide -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0 xl:grid-cols-4">
      {staff.map((m) => {
        const name = (lang === "ar" && m.full_name_ar) || m.full_name;
        const title = (lang === "ar" && m.title_ar) || m.title;
        const rating = ratings.get(m.id);
        return (
          <li key={m.id} className="w-40 shrink-0 snap-start scroll-ms-4 sm:w-auto">
            <Link
              to="/pro/$proId"
              params={{ proId: proParam(m.full_name, m.id) }}
              className="flex h-full flex-col items-center rounded-3xl border bg-card p-5 text-center transition-colors hover:border-primary/50"
            >
              <ProfileAvatar person name={name} src={m.avatar_url} className="size-20" />
              <span className="mt-3 line-clamp-2 font-semibold leading-snug">
                {name}
                {m.is_verified && <VerifiedBadge className="ms-1 align-text-bottom" />}
              </span>
              {title && <span className="mt-0.5 text-muted-foreground">{title}</span>}
              {rating && (
                <span className="mt-1.5 inline-flex items-center gap-1 text-sm">
                  <Star weight="fill" className="size-4 text-gold" />
                  {rating.avg.toFixed(1)} ({rating.count})
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
