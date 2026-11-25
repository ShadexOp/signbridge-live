// Run with: npm run doctor
// Checks everything the app needs and says, in plain language, what to fix.
import { existsSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { checkDatabaseUrl } from "./check-db.mjs";

loadEnvConfig(process.cwd());

let failures = 0;
const ok = (m: string) => console.log(`  \x1b[32m✔\x1b[0m ${m}`);
const warn = (m: string) => console.log(`  \x1b[33m!\x1b[0m ${m}`);
const fail = (m: string, fix?: string) => { failures++; console.log(`  \x1b[31m✘\x1b[0m ${m}${fix ? `\n      → ${fix}` : ""}`); };
const section = (t: string) => console.log(`\n${t}`);

async function main() {
  section("Environment");
  const [maj, min] = process.versions.node.split(".").map(Number);
  maj > 20 || (maj === 20 && min >= 9) ? ok(`Node.js ${process.versions.node}`) : fail(`Node.js ${process.versions.node} is too old`, "Install Node.js 20.9 or newer.");
  existsSync(".env") ? ok(".env file found") : fail(".env file is missing", "Run: node scripts/setup-env.mjs");
  const secret = process.env.SESSION_SECRET ?? "";
  secret.length >= 16 && !secret.startsWith("change-me") ? ok("SESSION_SECRET is set") : fail("SESSION_SECRET is missing or still the placeholder", "Run: node scripts/setup-env.mjs (on a fresh .env) or set a long random value.");

  section("Database (MongoDB)");
  const url = process.env.DATABASE_URL;
  const problems: string[] = checkDatabaseUrl(url);
  if (problems.length) {
    problems.forEach((p) => fail(p, "See DBSETUP.md"));
  } else {
    ok("DATABASE_URL looks valid");
    let prisma: import("@prisma/client").PrismaClient | null = null;
    try {
      const { PrismaClient } = await import("@prisma/client");
      prisma = new PrismaClient();
      const timeout = <T,>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, r) => setTimeout(() => r(new Error("timed out after 12s")), 12000))]);

      await timeout(prisma.$runCommandRaw({ ping: 1 }));
      ok("Connected to MongoDB");

      const hello = (await prisma.$runCommandRaw({ hello: 1 })) as { setName?: string };
      hello.setName
        ? ok(`Replica set "${hello.setName}" (needed for saving captions)`)
        : fail("This MongoDB server is not a replica set", "Saving captions needs transactions. MongoDB Atlas (free) is a replica set already; a local mongod must be started with --replSet. See DBSETUP.md.");

      const admin = await timeout(prisma.user.findUnique({ where: { email: "admin" }, select: { role: true } }));
      admin?.role === "ADMIN"
        ? ok("Admin account exists (username: admin)")
        : fail("Admin account not found", "Run: npm run db:setup  (creates collections, indexes and the admin account)");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/DNS resolution|os error 10051|unreachable network|SRV|querySrv/i.test(msg))
        fail("Prisma couldn't look up your MongoDB address (a DNS problem on this computer or network, not a wrong password)",
          "Run: npm run db:expand -- --write   (switches to a connection string that needs no special DNS lookup), then npm run db:setup");
      else if (/Authentication failed|bad auth/i.test(msg)) fail("MongoDB rejected the username or password", "Check the database user in Atlas → Database Access, and URL-encode special characters in the password.");
      else if (/ENOTFOUND|getaddrinfo|dns/i.test(msg)) fail("The MongoDB host name couldn't be found", "Re-copy the connection string from Atlas, and check your internet connection.");
      else if (/timed out|timeout|ServerSelection|Server selection|Can.t reach database|No available servers|connection refused|ECONNREFUSED/i.test(msg)) fail("Couldn't reach MongoDB", "Atlas: add your current IP in Network Access (or 0.0.0.0/0 while developing). Local: make sure mongod/Docker is running and the port is right.");
      else if (/engine|binaries|query_engine|Prisma Client/i.test(msg)) fail("Prisma client isn't ready", "Run: npx prisma generate");
      else fail(`Database check failed: ${msg.split("\n").map((l) => l.trim()).find(Boolean) ?? "unknown error"}`, "Run `npx prisma generate`, then try again. If it keeps failing, send the line above.");
    } finally {
      await prisma?.$disconnect().catch(() => {});
    }
  }

  section("Email (Brevo)");
  if (!process.env.BREVO_API_KEY) {
    warn("BREVO_API_KEY not set: emails are printed in the server console (fine for trying the app; set it before real users sign up)");
  } else {
    process.env.BREVO_SENDER_EMAIL ? ok(`Sender address: ${process.env.BREVO_SENDER_EMAIL}`) : fail("BREVO_SENDER_EMAIL is not set", "Use an address you verified in Brevo (Senders, Domains & Dedicated IPs).");
    try {
      const res = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": process.env.BREVO_API_KEY, accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      if (res.ok) ok("Brevo accepted the API key");
      else if (res.status === 401) fail("Brevo rejected the API key (or is blocking this computer's IP address)", "Re-copy the key, and check Brevo > Security > Authorised IPs. See docs/BREVO.md.");
      else warn(`Brevo answered ${res.status}`);
    } catch { warn("Couldn't reach Brevo to check the key (offline?)"); }
  }
  process.env.APP_URL ? ok(`APP_URL: ${process.env.APP_URL}`) : warn("APP_URL not set: links in emails use the address the request came from (set it in production)");
  process.env.CRON_SECRET ? ok("CRON_SECRET set: lecture reminders can run") : warn("CRON_SECRET not set: scheduled-lecture reminder emails are disabled");

  section("Sign recognition files");
  for (const [f, fix] of [
    ["public/models/hand_landmarker.task", "Run: npm run setup:assets"],
    ["public/mediapipe/wasm/vision_wasm_internal.wasm", "Run: npm run setup:assets"],
    ["public/models/asl/model.json", "The public/models/asl folder is missing"],
  ] as const) existsSync(f) ? ok(f) : fail(`Missing ${f}`, fix);

  section("Optional services");
  process.env.REDIS_URL ? ok("Redis configured") : warn("Redis not configured: live captions sync in memory (fine for one server)");
  process.env.WHISPER_URL ? ok("Whisper configured") : warn("Whisper not configured: the browser speech engine is used");
  process.env.TRANSLATE_URL ? ok("Translation server configured") : warn("Translation server not configured: captions can only be translated by browsers that have a built-in translator");

  console.log(failures ? `\n${failures} problem${failures > 1 ? "s" : ""} to fix. Details are in DBSETUP.md.\n` : "\nAll good. Run: npm run dev\n");
  process.exit(failures ? 1 : 0);
}
main();
