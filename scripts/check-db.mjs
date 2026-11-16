// Runs before `prisma db push`. Catches the common DATABASE_URL mistakes and explains them,
// instead of letting Prisma print a cryptic error. Shared by `npm run db:setup` and `npm run doctor`.
import { existsSync, readFileSync } from "node:fs";

export function readDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!existsSync(".env")) return null;
  const m = readFileSync(".env", "utf8").match(/^DATABASE_URL\s*=\s*"?([^"\r\n]*)"?/m);
  return m ? m[1].trim() : null;
}

/** Returns a list of problems (empty = looks fine). */
export function checkDatabaseUrl(url) {
  const problems = [];
  if (!url) return ["DATABASE_URL is not set. Run `node scripts/setup-env.mjs` to create .env, then edit it."];
  if (!/^mongodb(\+srv)?:\/\//.test(url)) {
    problems.push(`DATABASE_URL must start with mongodb:// or mongodb+srv:// (it starts with "${url.slice(0, 12)}…"). This project now uses MongoDB.`);
    return problems;
  }
  if (/USER:PASSWORD|CLUSTER\.mongodb|<password>|<username>|<db_password>/i.test(url)) {
    problems.push("DATABASE_URL still contains the placeholder text. Paste your real MongoDB connection string (see DBSETUP.md).");
  }
  try {
    const u = new URL(url);
    if (!u.pathname || u.pathname === "/") {
      problems.push('The connection string has no database name. Put one after the host, before the "?", e.g. ...mongodb.net/classroom?retryWrites=true');
    }
    // More than one "@" before the host means the password contains a raw "@".
    const authority = url.split("://")[1].split("/")[0];
    if (authority.split("@").length > 2) {
      problems.push("Your password contains a raw @ character. URL-encode special characters in the password (@ becomes %40, : becomes %3A, / becomes %2F, # becomes %23).");
    }
  } catch {
    problems.push("DATABASE_URL isn't a valid URL. A password with special characters (@ : / ?) must be URL-encoded.");
  }
  return problems;
}

// Run directly (npm run db:check)
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}` || process.argv[1]?.endsWith("check-db.mjs")) {
  const problems = checkDatabaseUrl(readDatabaseUrl());
  if (problems.length) {
    console.error("\nCan't set up the database yet:\n");
    problems.forEach((p) => console.error("  ✘ " + p));
    console.error("\nStep-by-step help: DBSETUP.md\n");
    process.exit(1);
  }
  console.log("[db] DATABASE_URL looks valid");
}
