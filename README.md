# Classroom Captions

Live captions for lectures, built for deaf and hard-of-hearing students.

- **Real accounts.** Register with an email, confirm it from a link (sent through Brevo), sign in, reset a forgotten password, change your name, email or password, sign out on every device, or delete your account.
- **Speech to text.** A teacher speaks; captions appear on every student's device within moments. A "Big captions" mode shows the latest lines in very large text for a projector, and captions can be translated into other languages.
- **Sign language to text.** The camera reads the ASL fingerspelling alphabet, and also **whole-word signs you teach it**, and adds them to the same caption feed.
- **Type a question.** Anyone in the class can type a question into the live feed.
- **Run a class.** Schedule lectures (students are emailed a reminder), start them when ready, rename them, change the join code, and remove students. Students who arrive late or step away get a "while you were away" catch-up with the gist.
- **Learn signing.** Hand drawings and animated 3D hands for every letter, a camera coach, a word-spelling challenge and saved progress.
- **Review afterwards.** Transcripts are saved with an automatic summary and key terms. Search them, flag lines, download TXT or SRT, email the transcript to yourself, or save it for offline reading. The app installs like an app on a phone or computer.
- **Accessible by design.** Light, dark and high-contrast themes, adjustable text size, keyboard shortcuts, screen-reader live regions, full keyboard use, visible focus, reduced-motion support, and a typeface designed for low-vision readers (Atkinson Hyperlegible).

## How it works

```
Teacher's browser                          Server (Next.js)                    Students' browsers
─────────────────                          ────────────────                    ──────────────────
Microphone ──► Web Speech API  ──┐
          └──► Whisper service ──┼─► POST /api/transcripts ─► MongoDB ┐
Webcam ──► MediaPipe + TF.js ────┘   (or /api/stt)            (Prisma)        │
   (runs on the device)                    │                                  │ catch-up
                                           └─► pub/sub (memory or Redis) ─► SSE stream ───┴─► live captions
```

| Part | What it uses |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, lucide-react |
| Data | MongoDB (free on Atlas) through the Prisma ORM |
| Live sync | Server-Sent Events over pub/sub: in-memory by default, Redis when `REDIS_URL` is set. The database is the source of truth; viewers catch up from it on reconnect |
| Auth | bcrypt password hashes, signed httpOnly session cookie (jose), roles `TEACHER` / `STUDENT`, route protection in `proxy.ts` |
| Speech | Browser Web Speech API (default) or [Whisper](https://github.com/SYSTRAN/faster-whisper) on your own machine (free, open source) |
| Sign recognition | Google MediaPipe hand tracking + an open-source MIT-licensed A–Z classifier, all running in the browser |

## Requirements

- **Node.js 20.9 or newer** (required by Next.js 16)
- **A MongoDB database.** The free tier of [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register) is the easiest: nothing to install. **[Follow the step-by-step guide in `DBSETUP.md`](DBSETUP.md)** (about five minutes).
- A modern browser. Chrome or Edge give the best results.

**Docker and Redis are optional**, not required. Without Redis the app syncs captions in memory, which is perfect for local development and a single server. Add Redis only if you run several server processes (see "Deploying" below). Whisper is also optional.

## Quick start

```bash
# 1. Install. This also creates your .env (with a random SESSION_SECRET),
#    generates the Prisma client and downloads the sign-recognition assets (~8 MB).
npm install

# 2. Put your MongoDB connection string in .env (DATABASE_URL).
#    DBSETUP.md is a 10-minute walkthrough with MongoDB Atlas (free). No Docker needed.

# 3. Create the collections and the admin account
npm run db:setup

# 4. Check that everything is connected (optional but recommended)
npm run doctor

# 5. Run
npm run dev
```

Run these from the folder that contains `package.json`. If `db:setup` or the app complains about the database, run `npm run doctor`: it explains in plain language what to fix.

Open <https://signbridge-live.onrender.com> (or <http://localhost:3000> when running locally). This works the same on Windows, macOS and Linux.

**Email is optional while you try it.** With no Brevo key, the confirmation and password-reset links are printed in the terminal and (in development) shown on screen, so you can register and sign in straight away. To send real email, follow [`docs/BREVO.md`](docs/BREVO.md).

### Learn signing

Open **Learn signing** in the navigation (or `/learn`, no account needed). Pick a letter to read how to make it, then use the camera coach: it asks for a letter, watches your hand, and a ring fills when you hold the right handshape. "Spell a word" practises sequences, including a double letter. Your progress is saved in your browser only.

Every letter has a hand drawing (public-domain artwork, credited in `public/asl/ATTRIBUTION.md`, with lighter-lined copies for dark themes). J and Z, the two letters that move, show an animated yellow line tracing the movement. The **Watch a word** player spells any word or name you type, one handshape at a time, with a speed control and a pause between double letters. The camera coach shows the picture of the letter you are practising. Each letter and each everyday sign also links to a YouTube search so you can watch real people sign it. I link to searches instead of embedding a particular video, because I can't verify a specific video's licence or quality.

**Whole-word signs are not recognised.** "Thank you", "sorry" and similar signs depend on movement and position, and the camera reads one still handshape at a time, so it only recognises letters. To get a word across, fingerspell it. Recognising whole words needs a different kind of model (see `docs/PLAN.md`).

### Themes

The sun / moon / contrast switch in the top bar picks Light, Dark or High contrast. The choice is remembered and applied before the page paints. Everything honours your system's "reduce motion" setting.

### Test speech and sign recognition without a lecture

Click **Try sign language & speech to text** on the home page (or go to `/try`). No account or lecture is needed and nothing is saved. Speech appears word by word as you talk. For sign recognition, a green hand skeleton is drawn over the camera view when your hand is tracked, and a large letter with a confidence bar shows what the model currently thinks. If a model file is missing, the page tells you which one and how to fix it.

### Admin account

`npm run db:setup` creates an administrator:

| Username | Password |
|---|---|
| `admin` | `Meow@123` |

Sign in at `/login` with that username (email sign-in isn't set up yet) and you land on the **Admin panel** at `/admin`. It shows usage totals and lets you change any user's role, delete users, and end or delete classroom sessions. Admins can also read any lecture's transcript.

**This default password is for local development only.** Before putting the app anywhere other people can reach it, set `ADMIN_PASSWORD` in `.env` and run `npm run db:seed` to reset it. Seeding refuses to run in production without `ADMIN_PASSWORD`. Nobody can register as an admin: the sign-up form only offers Student and Teacher, and "admin" isn't a valid email address.

### Try it with two browsers

1. In one window, **create a Teacher account** and start a live session. Note the 6-character join code.
2. In a second window (a private window works), **create a Student account** and join with the code.
3. As the teacher, press **Start captions** and speak. Text appears in the student's feed.
4. Press **Start camera** and fingerspell a word. Lower your hand to finish it; after a pause the sentence is sent to the class as a "Sign" line.
5. End the session, then open **Lectures** to read, flag and export the transcript.

> Camera and microphone access require **HTTPS**, except on `localhost`. To use the app on other devices on your network, serve it over HTTPS (for example behind a reverse proxy or a tunnel).

## Configuration (`.env`)

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Your MongoDB connection string, with a database name, e.g. `mongodb+srv://user:pass@cluster0.abc.mongodb.net/classroom?retryWrites=true&w=majority`. See `DBSETUP.md` |
| `SESSION_SECRET` | yes | Signs login cookies (at least 16 characters). Created for you by `npm install` |
| `REDIS_URL` | no | Leave unset for in-memory sync. Set it (e.g. `redis://127.0.0.1:6379`, or a free hosted URL from [Upstash](https://upstash.com)) to share live sessions across several server processes |
| `BREVO_API_KEY` | no | Brevo transactional-email key. Without it, emails are printed in the server console. See `docs/BREVO.md` |
| `BREVO_SENDER_EMAIL` / `BREVO_SENDER_NAME` | with the key | The "From" address (must be verified in Brevo) and display name |
| `APP_URL` | production | Public address of the site, used in emailed links (e.g. `https://signbridge-live.onrender.com`) |
| `CRON_SECRET` | no | Enables `/api/cron/reminders` (scheduled-lecture reminder emails) |
| `TRANSLATE_URL` | no | A LibreTranslate server, to translate captions (`docker compose --profile translate up -d`) |
| `WHISPER_URL` | no | Address of the Whisper service. Leave empty to hide the Whisper option |
| `WHISPER_API_KEY` | no | Shared secret between the app and the Whisper service |
| `ADMIN_PASSWORD` | no | Password for the `admin` account when you run `npm run db:setup` / `db:seed` (default `Meow@123`, development only) |
| `TEACHER_INVITE_CODE` | no | If set, registering as a Teacher requires this code. **Recommended for any shared deployment**, otherwise anyone can register as a teacher |

## Speech recognition engines

Teachers choose an engine on the classroom page.

**Browser (default, nothing to install).** Words appear as they are spoken. Works in Chrome, Edge and Safari. In Chrome the audio is processed by Google's servers.

**Whisper (free, more accurate, self-hosted).** [Whisper](https://github.com/openai/whisper) is open source. The service in `services/whisper` uses faster-whisper, an optimised build of it. Audio stays on your own server. Captions appear a second or two after each pause rather than word by word, and it works in any browser with a microphone.

The simplest route is Docker:

```bash
docker compose --profile whisper up -d --build
```

Without Docker, run it directly with Python 3.10+:

```bash
cd services/whisper
pip install -r requirements.txt
uvicorn main:app --port 8000
```

Then set `WHISPER_URL=http://127.0.0.1:8000` and the same `WHISPER_API_KEY` in `.env` (the compose file reads it from your environment too) and restart `npm run dev`. The first start downloads the model (about 500 MB for `small`).

Model size (`WHISPER_MODEL`, default `small`): `tiny` and `base` are fastest, `small` is a good balance on a CPU, `medium` and `large-v3` are most accurate but want a GPU (`WHISPER_DEVICE=cuda`, `WHISPER_COMPUTE=float16`). Whisper is strongest in English and other widely used languages. Accuracy for Hindi and Punjabi is noticeably lower, so test with your own speakers.

**Deepgram** is not included. It is a paid cloud service (a one-time $200 credit on signup, then pay as you go). If you later want its streaming word-by-word accuracy, it can be added as a third engine alongside these two.

## Sign recognition

- **Hand tracking:** [MediaPipe HandLandmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) by Google (Apache 2.0). The runtime is copied from npm into `public/mediapipe/`, and the `hand_landmarker.task` model is downloaded to `public/models/` during `npm install`.
- **Classifier:** the A–Z model from [017Mehul/asl-sign-language-recognition-ai](https://github.com/017Mehul/asl-sign-language-recognition-ai) (MIT licence, included in `public/models/asl/`). It reads 63 normalised landmark values and outputs one of 26 letters.
- **Privacy:** recognition runs entirely in the browser. Video is never uploaded. Only the finished text is sent.

**How to sign for the app:** hold a letter for about 0.7 s to add it. To repeat a letter ("LL"), drop your hand briefly between the two. Lower your hand for about 1.2 s to finish a word and about 3.5 s to send the sentence. The **Space**, **Delete letter** and **Send to class** buttons do the same by hand.

**Limitations:**

- This recognises the **fingerspelling alphabet only**, not full ASL with its grammar, facial expressions and two-handed signs. Treat it as a supplement to captions, not a replacement for a human interpreter.
- **J and Z** involve motion and are unreliable with a single-frame classifier.
- One hand at a time. Good lighting helps.
- Accuracy depends on the upstream model's training data. Test it with the people who will actually use it.

If the hand tracker model didn't download (for example you were offline during `npm install`), run `npm run setup:assets`, or download `hand_landmarker.task` manually (the URL is printed by that script) and save it as `public/models/hand_landmarker.task`.

> **A bug worth knowing about.** The upstream demo's TensorFlow.js loader divides by the saved variance of each input. The wrist coordinate is always exactly 0, so its variance is 0, giving 0/0 = NaN and breaking every prediction. `lib/signClassifier.ts` floors the divisor the way Keras does, and `npm run test:sign` includes a regression test for it.

## Roles and access

| | Teacher | Student | Admin |
|---|---|---|---|
| Create an account, confirm email, reset password | ✔ | ✔ | username sign-in |
| Schedule, start and end sessions | ✔ | | ✔ (end only) |
| Rename a class, change its code, remove students | ✔ (own) | | |
| Broadcast speech captions | ✔ (own sessions) | | |
| Upload lecture notes | ✔ | | |
| Join with a code, read live captions | | ✔ | reads any session |
| Post sign-recognition lines and typed questions | ✔ | ✔ | |
| Flag important lines | | ✔ | |
| Export TXT / SRT | ✔ | ✔ | ✔ |
| Delete a transcript or session | ✔ (own transcripts) | | ✔ (any) |
| Teach the app whole-word signs | ✔ | ✔ | |
| Manage users and roles, see the activity log | | | ✔ |

Only people who have joined a classroom (the host, or students who entered its code) can read its captions.

## Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run doctor` | Checks Node, `.env`, the MongoDB connection, the admin account and the sign-recognition files, and says what to fix |
| `npm run db:setup` | Create the collections and indexes and the admin account. Safe to re-run |
| `npm run db:seed` | Create or reset only the admin account |
| `npm run email:test -- you@example.com` | Send one test email through Brevo and say what happened |
| `npm run db:expand -- --write` | Fix the Windows `DNS resolution` error by switching to the standard Mongo address |
| `npm test` | Everything below at once |
| `npm run test:auth` | The full account lifecycle (register, confirm, sign in, reset, change, delete) with real hashing and tokens, and the Brevo client |
| `npm run test:signs` | Teach-the-app whole-word sign matching |
| `npm run test:features` | Summaries and key terms; checks all 26 GIFs exist |
| `npm run test:reminders` | Lecture-reminder timing |
| `npm run test:sign` | Sign tests only (no services needed) |
| `npm run test:redis` | Same pub/sub tests against a real Redis (needs Redis running) |
| `npm run setup:assets` | Re-run the sign-recognition asset setup |
| `npx prisma studio` | Browse the database |

## Project layout

```
app/
  (auth)/                    login, register, forgot-password, reset-password, verify
  account/                   Name, email, password, devices, delete account
  signs/                     Teach the app whole-word signs
  dashboard/                 Start or join a lecture; settings/ for accessibility preferences
  classroom/[id]/            Live session (captions, sign recognition, notes)
  lectures/, lectures/[id]/  History, transcript view, exports
  api/transcripts/           GET (json/txt/srt), POST, DELETE
  api/stt/                   Receives audio, calls Whisper, saves and publishes the text
  api/classrooms/[id]/stream Server-Sent Events (memory or Redis)
  api/classrooms/[id]/seen   Remembers how far a student has read (catch-up)
  api/translate/             Caption translation through LibreTranslate
  api/cron/reminders/        Lecture reminder emails (called by a scheduler)
  learn/                     Alphabet guide, camera coach, everyday signs
  try/                       Public demo of speech and sign recognition
  admin/                     Admin panel: users, roles, sessions
actions/                     Server Actions: auth, account, sessions, notes, userSettings, flags, admin, customSigns
components/                  SpeechCaptions, LiveCaptionFeed, SignTranslator, forms, NavBar
lib/auth/                    service.ts (all account logic, tested) and prismaPorts.ts (the MongoDB side)
lib/                         session, email (Brevo), emailTemplates, rateLimit, redis, transcripts, summarize,
                             customSigns, signClassifier, signWordBuilder, audio recorder
public/asl/                  Hand drawings (svg) and animated 3D hands (gif/)
public/sw.js, offline.html   Installable app and offline transcript reading
tools/asl-gifs/              Scripts that rendered the 3D hand GIFs (so they can be regenerated)
prisma/schema.prisma         User, AuthToken, ClassroomSession, Enrollment, TranscriptLog, Flag, LectureNote, CustomSign, AuditLog
services/whisper/            Optional FastAPI + faster-whisper service
proxy.ts                     Route protection (the Next.js 16 name for "middleware")
DBSETUP.md                   Database setup, step by step
docs/BREVO.md                Email setup and troubleshooting
docs/PLAN.md                 Design decisions and the roadmap
```

## Deploying

- Use a dedicated Atlas database user limited to the `classroom` database, restrict **Network Access** to your server's address, and keep MongoDB running as a replica set (Atlas does).
- Set `REDIS_URL` if you run more than one server process (in-memory sync only reaches viewers connected to the same process).
- Set `ADMIN_PASSWORD` and re-run `npm run db:seed`. Never ship the default admin password.
- Set `APP_URL`, verify a sending domain in Brevo, and set `CRON_SECRET` with a scheduler hitting `/api/cron/reminders` every 5 minutes.
- Sign-in and email rate limits live in each server's memory. With several servers each keeps its own count, so put limits at your proxy too. The rate limiter reads the client address from `X-Forwarded-For`, so only trust it behind a proxy that overwrites that header.
- Run `npm run db:setup` on deploy to apply schema changes. MongoDB does not use `prisma migrate`.
- Serve over **HTTPS** (needed for camera and microphone).
- Set a strong `SESSION_SECRET` and a `TEACHER_INVITE_CODE`.
- Keep the Whisper service on a private network. The browser never talks to it directly, only your server does.
- Behind nginx, keep response buffering off for `/api/classrooms/*/stream` (the app already sends `X-Accel-Buffering: no`).

## Troubleshooting

- **First, always run `npm run doctor`.** It tests each step and says what to fix.
- **"Environment variable not found: DATABASE_URL":** there is no `.env` file. Run `node scripts/setup-env.mjs`, put your MongoDB string in it (see `DBSETUP.md`), then `npm run db:setup`.
- **"The table ... does not exist":** you are running the older SQLite version. Replace all project files with the latest, then run `npm run db:setup`.
- **`DNS resolution` / `os error 10051` when connecting:** Prisma's built-in DNS lookup is failing on your network. Run `npm run db:expand -- --write`, then `npm run db:setup`. Details in `DBSETUP.md`.
- **Can't connect to MongoDB:** in Atlas, add your current IP under **Network Access**, and check the username and password. Full table in `DBSETUP.md`.
- **Can't sign in as admin:** run `npm run db:seed` to recreate or reset it. Sign in with the username `admin`, not an email.
- **Captions never connect and you set `REDIS_URL`:** Redis isn't reachable. Remove `REDIS_URL` to use in-memory sync, or start Redis.
- **Camera button says it couldn't start:** run `npm run setup:assets`, check that `public/models/hand_landmarker.task` exists, and allow camera access in the browser.
- **"Whisper didn't respond":** check `docker compose --profile whisper logs whisper`. The first start is slow while the model downloads.
- **Prisma errors after pulling changes:** `npx prisma generate`, then `npm run db:setup`.
- **"A tree hydrated but some attributes of the server rendered HTML didn't match" in the dev overlay:** a browser extension injected a script into the page before React loaded (the message names a `chrome-extension://` file). It is harmless and only shows in development. Confirm by opening the site in a private window with extensions off.
- **"Next.js (stale)" badge in development:** a newer patch release exists. Run `npm install next@latest react@latest react-dom@latest eslint-config-next@latest`, delete the `.next` folder, and restart. This project is tested on Next.js 16.4.6.
- **Captions work in Chrome but not Firefox:** Firefox lacks the Web Speech API. Use the Whisper engine.

## Credits and licences

- ASL classifier weights: Mehul Gupta, MIT (`public/models/asl/LICENSE.txt`)
- MediaPipe: Google, Apache 2.0
- Whisper: OpenAI, MIT. faster-whisper: SYSTRAN, MIT
- TensorFlow.js: Google, Apache 2.0
