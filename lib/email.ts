/**
 * Sends email through Brevo's transactional API (https://developers.brevo.com/reference/sendtransacemail).
 * With no BREVO_API_KEY the message is printed to the server console instead, so the whole app can be tried
 * locally without an email account. In that mode the caller can show the link on screen (development only).
 */
export interface Mail {
  to: { email: string; name?: string };
  subject: string;
  html: string;
  text: string;
}
export type MailResult = { ok: true; mode: "brevo" | "console" } | { ok: false; error: string };

export const emailConfigured = () => !!process.env.BREVO_API_KEY;

export async function sendEmail(mail: Mail, fetchImpl: typeof fetch = fetch): Promise<MailResult> {
  const apiKey = process.env.BREVO_API_KEY;

  if (!apiKey) {
    console.log(`\n[email:console] To: ${mail.to.email}\n[email:console] Subject: ${mail.subject}\n${mail.text}\n`);
    return { ok: true, mode: "console" };
  }

  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  if (!senderEmail) return { ok: false, error: "BREVO_SENDER_EMAIL is not set. It must be a sender you have verified in Brevo." };

  try {
    const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: senderEmail, name: process.env.BREVO_SENDER_NAME ?? "Classroom Captions" },
        to: [{ email: mail.to.email, ...(mail.to.name ? { name: mail.to.name } : {}) }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true, mode: "brevo" };

    const body = (await res.json().catch(() => ({}))) as { message?: string };
    if (res.status === 401) return { ok: false, error: "Brevo rejected the API key (check BREVO_API_KEY)." };
    return { ok: false, error: `Brevo error ${res.status}: ${body.message ?? "unknown"}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `Couldn't reach Brevo: ${e.message}` : "Couldn't reach Brevo." };
  }
}
