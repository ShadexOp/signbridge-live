// Run with: npm run email:test -- you@example.com
// Sends one test email through your Brevo setup and says exactly what happened.
import { loadEnvConfig } from "@next/env";
import { emailConfigured, sendEmail } from "../lib/email";
import { verifyEmail } from "../lib/emailTemplates";

loadEnvConfig(process.cwd());

async function main() {
  const to = process.argv[2];
  if (!to || !to.includes("@")) { console.error("Usage: npm run email:test -- you@example.com"); process.exit(1); }

  if (!emailConfigured()) {
    console.log("\nBREVO_API_KEY is not set, so nothing will really be sent. The message that WOULD be sent:\n");
  }
  const base = (process.env.APP_URL ?? "https://signbridge-live.onrender.com").replace(/\/+$/, "");
  const r = await sendEmail({ to: { email: to, name: "Test" }, ...verifyEmail("Test", `${base}/verify?token=this-is-only-a-test`) });

  if (r.ok && r.mode === "brevo") console.log(`\n✔ Brevo accepted the message for ${to}. Check the inbox (and spam folder).\n  If it never arrives, see docs/BREVO.md, "Troubleshooting".\n`);
  else if (r.ok) console.log("\nPrinted above instead of sent. To really send email, set BREVO_API_KEY and BREVO_SENDER_EMAIL in .env (docs/BREVO.md).\n");
  else { console.error(`\n✘ ${r.error}\n  See docs/BREVO.md, "Troubleshooting".\n`); process.exit(1); }
}
main();
