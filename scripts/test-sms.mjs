/**
 * Sends one real test SMS to each number, through the same provider code production uses.
 * Reads the OOREDOO_* or SMSGATE_* values from .env. Each number costs one SMS.
 *
 *   node --env-file=.env scripts/test-sms.mjs 0550000000 0660000000 0770000000
 */
import { runnerImport } from "vite";

const numbers = process.argv.slice(2);
if (numbers.length === 0) {
  console.error("Give at least one phone number, e.g. 0550000000");
  process.exit(1);
}

const { module } = await runnerImport("./src/features/notifications/server/sms-provider.ts");
const provider = module.getSmsProvider();
if (provider.code === "none") {
  console.error(
    "Missing in .env: either OOREDOO_CLIENT_ID, _CLIENT_SECRET and _SMS_SENDER, or SMSGATE_USERNAME, _PASSWORD and _PASSPHRASE.",
  );
  process.exit(1);
}

let failed = 0;
for (const number of numbers) {
  const to = number.replace(/\D/g, "").replace(/^0/, "213");
  const result = await provider.send({ to, text: "Dallty test message. No action needed." });
  if (!result.sent) failed += 1;
  console.log(
    `${number}: ${result.sent ? `accepted (${provider.code}) - check the phone` : `FAILED (${result.reason}) ${result.error ?? ""}`}`,
  );
}
process.exitCode = failed ? 1 : 0;
