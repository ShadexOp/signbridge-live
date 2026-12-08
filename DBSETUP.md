# Database setup

This guide gets the database working so people can register, confirm their email, sign in and use the app.
It takes about ten minutes. **You do not need Docker.**

The app stores its data in **MongoDB**. The easiest way to get one is **MongoDB Atlas**, which has a permanent free tier.

When you are done, run `npm run doctor`. It checks every step below and tells you in plain words what to fix.

---

## Quick version

```bash
npm install                 # creates .env for you
# put your MongoDB connection string into .env  (steps 1-6 below)
npm run db:setup            # creates the collections, indexes and the admin account
npm run doctor              # checks everything
npm run dev
```

Then open <https://signbridge-live.onrender.com> (or <http://localhost:3000> locally). Sign in as **admin** / **Meow@123**, or create a normal account on the Register page.

---

## Option A: MongoDB Atlas (recommended)

### 1. Create a free cluster

1. Go to <https://www.mongodb.com/cloud/atlas/register> and make an account.
2. Create a cluster and choose the **Free (M0)** plan. Pick the region closest to you. The cluster name doesn't matter.

### 2. Create a database user

1. In the left menu open **Database Access**, then **Add New Database User**.
2. Choose **Password** authentication. Pick a username (for example `classroom`) and a password.
3. **Use only letters and numbers in the password.** Characters such as `@ : / # ?` break the connection string unless you encode them.
4. Give it **Read and write to any database**, then add the user.

### 3. Allow your computer to connect

1. Open **Network Access**, then **Add IP Address**.
2. Press **Add Current IP Address**. While developing you may use **Allow access from anywhere** (`0.0.0.0/0`). Don't keep that for a real deployment.

This is the most common reason for "can't connect". If your internet address changes (new network, VPN), add the new one.

### 4. Copy the connection string

1. Go to **Database**, press **Connect** on your cluster, then **Drivers**.
2. Copy the string. It looks like:

   ```
   mongodb+srv://classroom:<password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
   ```

### 5. Edit it

Make two changes:

- Replace `<password>` with your real password (no `<` or `>`).
- **Add a database name** between the host and the `?`. Use `classroom`:

  ```
  mongodb+srv://classroom:MyPass123@cluster0.abcde.mongodb.net/classroom?retryWrites=true&w=majority
  ```

### 6. Put it in `.env`

Open `.env` in the project folder (created by `npm install`; if it is missing run `node scripts/setup-env.mjs`) and set:

```
DATABASE_URL="mongodb+srv://classroom:MyPass123@cluster0.abcde.mongodb.net/classroom?retryWrites=true&w=majority"
```

Keep the quotes. Save the file.

### 7. Create the collections and the admin account

Run these in the folder that contains `package.json`:

```bash
npm run db:setup
npm run doctor
```

`db:setup` does two things: it creates the collections and their indexes (including the unique indexes that stop two people registering the same email), and it creates the administrator account. It is safe to run again whenever you update the project.

---

## Option B: MongoDB on your own computer

Saving captions uses database transactions, and MongoDB only supports those when it runs as a **replica set**. A plain `mongod` will not work. With Docker the project does it for you:

```bash
docker compose up -d mongo
```

Then set:

```
DATABASE_URL="mongodb://127.0.0.1:27017/classroom?replicaSet=rs0"
```

and run `npm run db:setup`. Without Docker, start `mongod` with `--replSet rs0` and run `rs.initiate()` once in `mongosh`. On Windows, Atlas is much less work.

---

## If you see "DNS resolution" or "os error 10051"

Your computer can't look up Atlas's special `mongodb+srv://` address (common on Windows with a VPN, WSL, Docker or Hyper-V). Your password and settings are fine. One command fixes it:

```bash
npm run db:expand -- --write
```

It rewrites `DATABASE_URL` into the standard `mongodb://server1,server2,server3/…` form, keeping your old `.env` as `.env.bak`. Stop the dev server (Ctrl+C), then run `npm run db:setup` and `npm run dev` again.

If that command can't look the servers up either: turn off any VPN, try a phone hotspot, or set Windows DNS to `8.8.8.8` and `1.1.1.1`
(Settings → Network & internet → your connection → Hardware properties → DNS server assignment → Manual → IPv4). You can also copy the older-format string from Atlas: Connect → Drivers → choose the older Node.js driver version (2.2.12 or later) and edit it as in step 5.

---

## What gets created

`npm run db:setup` creates these collections. You never create them by hand.

| Collection | What it holds |
|---|---|
| `User` | Accounts: name, email, hashed password, role, whether the email is confirmed, accessibility preferences |
| `AuthToken` | The links emailed for confirming an address, resetting a password and changing an email. Only a **hash** of each token is stored, and each works once |
| `ClassroomSession` | Lectures: title, join code, status (scheduled, live, ended), start time |
| `Enrollment` | Which students joined which class, and the last caption line each has seen (for "while you were away") |
| `TranscriptLog` | Every caption line: speech, sign recognition and typed questions |
| `Flag` | Lines a student marked as important |
| `LectureNote` | Notes a teacher shared |
| `CustomSign` | Whole-word signs a person taught the app |
| `AuditLog` | A record of sign-ins, account changes and admin actions, shown in the Admin panel |

In Atlas press **Browse Collections** to watch them fill up as you use the app. You can also use the free MongoDB Compass app, or run `npx prisma studio`.

## Accounts and the admin user

- **Anyone can register** as a student or teacher on `/register`. They must confirm their email before they can sign in (see `docs/BREVO.md` for sending real email; without it the link is shown on screen in development).
- **The administrator** is created by `npm run db:setup`: username `admin`, password `Meow@123`. The admin signs in with the username (not an email) and does not need email confirmation. Nobody can register as an admin.
- **Change the admin password** by setting `ADMIN_PASSWORD` in `.env` and running `npm run db:seed`.
- **Promote someone to teacher or admin** in the Admin panel (`/admin`).

The default admin password is for development only. Change it before anyone else can reach the app.

## Upgrading from an earlier version

Accounts created before email confirmation existed have no confirmation date, so they can't sign in. Run this once to mark them as confirmed:

```bash
npm run db:setup
npm run db:verify-existing
```

## Everyday tasks

| I want to… | Do this |
|---|---|
| See if everything is connected | `npm run doctor` |
| Apply a schema change after updating the project | `npm run db:setup` (safe to repeat; MongoDB doesn't use migrations) |
| Reset the admin password | set `ADMIN_PASSWORD`, then `npm run db:seed` |
| Start with an empty database | In Atlas → Browse Collections, delete the `classroom` database, then `npm run db:setup` |
| Back up | Atlas → your cluster → Backup (paid tiers), or `mongodump --uri "$DATABASE_URL"` |
| Delete one person | Admin panel → Users → Delete (also removes their lectures, flags, notes and signs) |

## Troubleshooting

Run `npm run doctor` first. It checks each row below.

| Message | What it means and how to fix it |
|---|---|
| `DATABASE_URL must start with mongodb://` | `.env` still has an old value. Paste your MongoDB string. |
| `still contains the placeholder text` | You didn't replace `USER`, `PASSWORD` and `CLUSTER` in `.env`. |
| `no database name` | Add `/classroom` between `.mongodb.net` and the `?`. |
| `password contains a raw @` | Encode special characters: `@` → `%40`, `:` → `%3A`, `/` → `%2F`, `#` → `%23`, `?` → `%3F`. Or make a database user with a simple password. |
| `Authentication failed` / `bad auth` | Wrong username or password. Check **Database Access** in Atlas. |
| `DNS resolution` / `os error 10051` | See the section above. One command: `npm run db:expand -- --write`. |
| `ENOTFOUND` | The cluster address is wrong or there is no internet. Copy the string again. |
| `timed out` / `Server selection timeout` | Atlas is blocking you. Add your current IP under **Network Access**. |
| `not a replica set` | Only with a local MongoDB. Use Option B, or switch to Atlas. |
| `Unique constraint failed … email` | That email already has an account. Sign in or use "Forgot password". |
| Sign-in says "Please confirm your email" | Open the link from the confirmation email, or press "Send it again". With no Brevo key in development, the link is printed in the server console. |
| Admin can't sign in | Run `npm run db:seed` and sign in with the **username** `admin`. |
| `The table … does not exist` | You are running an old version. Replace the project files and run `npm run db:setup`. |

## Before you go live

- Create a separate Atlas user limited to the `classroom` database, and restrict **Network Access** to your server's address.
- Set a strong `ADMIN_PASSWORD`, a long random `SESSION_SECRET`, and `APP_URL` (so emailed links point to your site).
- Set up Brevo so confirmation and reset emails really send (`docs/BREVO.md`), and verify a sending domain for good deliverability.
- Serve the site over HTTPS (camera, microphone and secure cookies need it).
