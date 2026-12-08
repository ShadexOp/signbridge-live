# Email with Brevo

The app sends email for:

- **Confirming a new account's email address** (required before sign-in)
- **Resetting a forgotten password**
- **Confirming a changed email address**, and a notice when a password changes
- **Lecture reminders** shortly before a scheduled lecture
- **"Email me this transcript"**, with a summary and key terms

It sends them through [Brevo](https://www.brevo.com) (formerly Sendinblue), which has a free plan with a daily sending limit. Check Brevo's pricing page for the current limit.

**You can try the whole app without Brevo.** With no API key set, every email is printed in the terminal where `npm run dev` is running, and in development the confirmation and reset links are also shown on screen. Set Brevo up when you want real emails to go out.

---

## Set it up

### 1. Create a Brevo account

Sign up at <https://www.brevo.com>. A free account is enough.

### 2. Verify a sender

Brevo only sends mail "from" an address it knows is yours.

1. In Brevo open **Senders, Domains & Dedicated IPs → Senders**.
2. Add a sender: a name (for example `Classroom Captions`) and an email address you can receive mail at.
3. Brevo emails that address a code. Enter it to verify.

For a school project, a verified personal or school address works. For real use, **authenticate your domain** (the same page, under Domains: add the DNS records Brevo shows you). That makes your mail far less likely to land in spam.

### 3. Create an API key

1. Open **SMTP & API → API Keys** (the menu under your name, top right).
2. Press **Generate a new API key**, name it (for example `classroom-captions`), and copy it. It starts with `xkeysib-`. Brevo shows it only once.

### 4. Put it in `.env`

```
BREVO_API_KEY="xkeysib-..."
BREVO_SENDER_EMAIL="the-address-you-verified@example.com"
BREVO_SENDER_NAME="Classroom Captions"
APP_URL="https://signbridge-live.onrender.com"
```

`APP_URL` is the public address of your site. It goes into the links inside emails. For local testing use `http://localhost:3000`; in production use `https://signbridge-live.onrender.com`.

Restart `npm run dev` after changing `.env`.

### 5. Send a test

```bash
npm run email:test -- you@example.com
```

It sends one message and says what happened. Then run `npm run doctor`, which also checks that Brevo accepts your key.

### 6. Try the real flow

Register a new account on `/register` with an address you can read. You should receive the confirmation email within a minute. Click the button, then sign in.

---

## Lecture reminders (optional)

A teacher can schedule a lecture for later. Students who have joined can be emailed a reminder about 20 minutes before it starts. Something has to ask the app to check regularly, because a web app can't wake itself up.

1. Set a secret in `.env`: `CRON_SECRET="a-long-random-value"`.
2. Call this address every 5 minutes from any scheduler:

   ```
   GET https://your-app/api/cron/reminders
   Authorization: Bearer <CRON_SECRET>
   ```

   - **Windows:** Task Scheduler running `curl.exe -H "Authorization: Bearer YOUR_SECRET" https://signbridge-live.onrender.com/api/cron/reminders` every 5 minutes.
   - **Linux/macOS:** a cron line `*/5 * * * * curl -s -H "Authorization: Bearer YOUR_SECRET" https://signbridge-live.onrender.com/api/cron/reminders`.
   - **Hosted:** your platform's cron feature (for example Vercel Cron, GitHub Actions on a schedule, or cron-job.org).

Each lecture is reminded once, however often you call it. With no `CRON_SECRET` the endpoint is switched off.

---

## How the account emails are protected

- Each link contains a random 256-bit token. Only a **hash** of it is stored, so someone who reads the database can't use it.
- A link works **once** and expires: **24 hours** to confirm an address, **1 hour** to reset a password.
- Asking for a new link cancels the older one.
- The confirm button must be **clicked**, so email scanners that pre-open links can't use them up.
- "Forgot password" gives the **same answer** whether or not an address has an account, so it can't be used to find out who is registered.
- Changing a password (or resetting it) **signs the person out on every other device**.
- Sign-in, registration and reset requests are **rate limited**.

---

## Troubleshooting

Run `npm run email:test -- you@example.com` and read its message first.

| Symptom | Likely cause and fix |
|---|---|
| `Brevo rejected the API key` | The key was copied wrongly, deleted, or is for another account. Generate a new one. Brevo also blocks API calls from IP addresses it doesn't recognise: open **Security → Authorised IPs** and either add your computer's address or switch that restriction off while developing. |
| `Brevo error 400: sender … not valid` | `BREVO_SENDER_EMAIL` isn't a verified sender. Verify it (step 2), and make sure it matches exactly. |
| `BREVO_SENDER_EMAIL is not set` | Add it to `.env` and restart. |
| "Brevo accepted the message" but nothing arrives | Look in spam. Check **Brevo → Transactional → Logs** to see whether it was delivered or blocked. Free senders such as `@gmail.com` often land in spam: authenticate your own domain. |
| Links in emails point to the wrong address | Set `APP_URL` to your site's public address. |
| `Couldn't reach Brevo` | No internet from the server, or a firewall is blocking `api.brevo.com`. |
| Emails print in the console instead of sending | `BREVO_API_KEY` is empty or the server wasn't restarted after you set it. |
| "Too many attempts" | The rate limiter slowed repeated requests. Wait the number of minutes it shows. |
| Reminders never arrive | `CRON_SECRET` isn't set, nothing is calling `/api/cron/reminders`, or the lecture has no students who joined. Call the address yourself with `curl` and read the JSON it returns. |
