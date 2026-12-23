import { useId, useState, type FormEvent } from "react";
import { Loader } from "@/components/icons";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { subscribeToNewsletter } from "@/features/notifications/api/newsletter.functions";
import type { Lang } from "@/lib/i18n";

export function NewsletterForm({
  lang,
  placeholder,
  ctaLabel,
  successMessage,
  errorMessage,
  invalidMessage,
}: {
  lang: Lang;
  placeholder: string;
  ctaLabel: string;
  successMessage: string;
  errorMessage: string;
  invalidMessage: string;
}) {
  const inputId = useId();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      toast.error(invalidMessage);
      return;
    }
    setSubmitting(true);
    try {
      await subscribeToNewsletter({ data: { email: trimmed, lang } });
      toast.success(successMessage);
      setEmail("");
    } catch {
      toast.error(errorMessage);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex gap-2" noValidate>
      <label htmlFor={inputId} className="sr-only">
        {placeholder}
      </label>
      <Input
        id={inputId}
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder={placeholder}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="min-w-0 flex-1"
      />
      <Button
        type="submit"

        disabled={submitting}
        aria-busy={submitting}
        className="min-h-12"
      >
        {submitting ? <Loader className="animate-spin" /> : ctaLabel}
      </Button>
    </form>
  );
}
