import { useTranslation } from "@/lib/i18n/hooks";
import { EmailStatus } from "@/features/account/components/email-status";
import { PhoneStatus } from "@/features/account/components/phone-status";
import { ChangeEmail } from "@/features/account/components/change-email";
import { ChangePassword } from "@/features/account/components/change-password";
import { Sessions } from "@/features/account/components/sessions";
import { DeleteAccount } from "@/features/account/components/delete-account";

/**
 * Security & account controls rendered inline on the profile page so the
 * customer has a single place for everything about their account.
 */
export function AccountSecurity() {
  const { t: tc } = useTranslation("client");
  return (
    <div className="space-y-3">
      {/* Verification status */}
      <section className="rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6">
        <h2 className="text-h3">{tc("verification")}</h2>
        <div className="mt-4 space-y-3">
          <EmailStatus />

          <PhoneStatus />
        </div>
      </section>

      {/* Change email */}
      <ChangeEmail />

      {/* Password */}
      <ChangePassword />

      {/* Sessions and devices */}
      <Sessions />

      {/* Danger zone */}
      <DeleteAccount />
    </div>
  );
}
