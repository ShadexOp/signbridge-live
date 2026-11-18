import type { Mail } from "@/lib/email";

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

type Body = Pick<Mail, "subject" | "html" | "text">;

/** One simple, high-contrast layout for every email. Inline styles only, because email clients ignore stylesheets. */
function layout(title: string, inner: string, footer = "Classroom Captions · captions and sign recognition for the classroom"): string {
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f1f3fb;font-family:Arial,Helvetica,sans-serif;color:#12143a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td><h1 style="margin:0 0 16px;font-size:22px;line-height:1.25">${escapeHtml(title)}</h1>${inner}</td></tr></table>
<p style="max-width:560px;font-size:12px;color:#4a4e73;margin:16px 0 0">${escapeHtml(footer)}</p>
</td></tr></table></body></html>`;
}

const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="background:#2b22c4;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:6px;display:inline-block">${escapeHtml(label)}</a></p>
<p style="font-size:13px;color:#4a4e73">If the button doesn't work, copy this address into your browser:<br><span style="word-break:break-all">${escapeHtml(href)}</span></p>`;

const p = (s: string) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.5">${s}</p>`;

export function verifyEmail(name: string, link: string): Body {
  return {
    subject: "Confirm your email for Classroom Captions",
    html: layout("Confirm your email", p(`Hi ${escapeHtml(name)}, welcome! Please confirm this is your email address so you can sign in.`) + button(link, "Confirm my email") + p("This link works for 24 hours and can be used once. If you didn't create an account, you can ignore this email.")),
    text: `Hi ${name},\n\nConfirm your email address to finish creating your Classroom Captions account:\n${link}\n\nThis link works for 24 hours and can be used once. If you didn't create an account, ignore this email.`,
  };
}

export function resetPassword(name: string, link: string): Body {
  return {
    subject: "Reset your Classroom Captions password",
    html: layout("Reset your password", p(`Hi ${escapeHtml(name)}, we received a request to reset your password.`) + button(link, "Choose a new password") + p("This link works for 1 hour and can be used once. If you didn't ask for this, you can ignore this email and your password will stay the same.")),
    text: `Hi ${name},\n\nWe received a request to reset your password. Choose a new one here:\n${link}\n\nThis link works for 1 hour and can be used once. If you didn't ask for this, ignore this email.`,
  };
}

export function confirmNewEmail(name: string, link: string): Body {
  return {
    subject: "Confirm your new email address",
    html: layout("Confirm your new email", p(`Hi ${escapeHtml(name)}, confirm this address to use it for your Classroom Captions account.`) + button(link, "Confirm new email")),
    text: `Hi ${name},\n\nConfirm this address to use it for your Classroom Captions account:\n${link}`,
  };
}

export function welcome(name: string, link: string): Body {
  return {
    subject: "You're all set",
    html: layout("Your email is confirmed", p(`Hi ${escapeHtml(name)}, you can now sign in and join your first class.`) + button(link, "Go to Classroom Captions")),
    text: `Hi ${name},\n\nYour email is confirmed. Sign in here: ${link}`,
  };
}

export function passwordChanged(name: string): Body {
  return {
    subject: "Your password was changed",
    html: layout("Your password was changed", p(`Hi ${escapeHtml(name)}, the password on your Classroom Captions account was just changed and you were signed out of other devices.`) + p("If this wasn't you, reset your password straight away and contact your teacher or administrator.")),
    text: `Hi ${name},\n\nThe password on your Classroom Captions account was just changed and you were signed out of other devices. If this wasn't you, reset your password straight away.`,
  };
}

export function lectureReminder(name: string, title: string, when: string, link: string): Body {
  return {
    subject: `Starting soon: ${title}`,
    html: layout("Your lecture starts soon", p(`Hi ${escapeHtml(name)}, <strong>${escapeHtml(title)}</strong> starts ${escapeHtml(when)}.`) + button(link, "Open the classroom")),
    text: `Hi ${name},\n\n"${title}" starts ${when}.\nOpen the classroom: ${link}`,
  };
}

export function transcriptEmail(name: string, title: string, summary: string[], keyTerms: string[], transcript: string, link: string): Body {
  const list = summary.length ? `<ul style="padding-left:20px">${summary.map((s) => `<li style="margin-bottom:6px">${escapeHtml(s)}</li>`).join("")}</ul>` : "";
  return {
    subject: `Transcript: ${title}`,
    html: layout(title, p(`Hi ${escapeHtml(name)}, here is the transcript you asked for.`)
      + (summary.length ? `<h2 style="font-size:17px;margin:18px 0 6px">Summary</h2>${list}` : "")
      + (keyTerms.length ? `<h2 style="font-size:17px;margin:18px 0 6px">Key terms</h2>${p(escapeHtml(keyTerms.join(", ")))}` : "")
      + `<h2 style="font-size:17px;margin:18px 0 6px">Full transcript</h2><div style="white-space:pre-wrap;font-size:15px;line-height:1.55;border-left:3px solid #2b22c4;padding-left:12px">${escapeHtml(transcript)}</div>`
      + button(link, "Open it in the app")),
    text: `${title}\n\n${summary.length ? `SUMMARY\n${summary.map((s) => `- ${s}`).join("\n")}\n\n` : ""}${keyTerms.length ? `KEY TERMS\n${keyTerms.join(", ")}\n\n` : ""}TRANSCRIPT\n${transcript}\n\n${link}`,
  };
}
