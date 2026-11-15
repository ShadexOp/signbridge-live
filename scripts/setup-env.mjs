// Creates .env from .env.example on first install, with a freshly generated SESSION_SECRET.
// Runs automatically after `npm install`. Never overwrites an existing .env.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

if (existsSync(".env")) {
  console.log("[env] .env already exists, leaving it alone");
} else if (!existsSync(".env.example")) {
  console.warn("[env] .env.example not found; create .env by hand (see README)");
} else {
  copyFileSync(".env.example", ".env");
  const secret = randomBytes(32).toString("base64");
  writeFileSync(".env", readFileSync(".env", "utf8").replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET="${secret}"`));
  console.log("[env] Created .env with a new SESSION_SECRET");
}
