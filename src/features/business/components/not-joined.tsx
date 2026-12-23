import { Link } from "@tanstack/react-router";
import { Phone } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/hooks";

/** In place of booking, for a salon that is listed but has not joined Dallty. */
export function NotJoined({ name, phone }: { name: string; phone: string }) {
  const { t: tc } = useTranslation("client");
  return (
    <section className="mb-10 mt-8 rounded-3xl border bg-card p-5">
      <h2 className="text-h3">{tc("not_joined_title")}</h2>
      <p className="mt-1 text-muted-foreground">{tc("not_joined_sub", { v1: name })}</p>
      <Button asChild variant="lime" size="lg" className="mt-4 hidden lg:inline-flex">
        <a href={`tel:${phone}`}>
          <Phone />
          {tc("call")} <span dir="ltr">{phone}</span>
        </a>
      </Button>
      <p className="mt-4 border-t pt-2">
        <Link
          to="/business/signup"
          className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
        >
          {tc("is_this_your_salon")}
        </Link>
      </p>
    </section>
  );
}
