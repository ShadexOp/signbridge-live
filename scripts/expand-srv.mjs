// Converts a mongodb+srv:// connection string into the standard mongodb:// form.
//
// Why: mongodb+srv:// makes Prisma's built-in DNS resolver look up SRV records. On some Windows networks
// (VPNs, virtual adapters, IPv6-only DNS entries) that resolver fails with "os error 10051 / unreachable
// network" even though everything else on the computer has internet. The standard form lists the servers
// directly, so no SRV lookup is needed.
//
//   npm run db:expand             show the converted string
//   npm run db:expand -- --write  also save it into .env (the old .env is kept as .env.bak)
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { Resolver } from "node:dns/promises";
import { readDatabaseUrl } from "./check-db.mjs";

/** Pure: builds the standard URL from the pieces DNS returned. Exported for tests. */
export function buildStandardUrl(srvUrl, srvRecords, txtRecords) {
  const m = srvUrl.match(/^mongodb\+srv:\/\/(?:([^@]*)@)?([^/?]+)(\/[^?]*)?(\?.*)?$/);
  if (!m) throw new Error("Not a mongodb+srv:// URL");
  const [, userinfo, , path = "/", query = ""] = m;

  const hosts = srvRecords.map((r) => `${r.name.replace(/\.$/, "")}:${r.port}`).sort();
  if (hosts.length === 0) throw new Error("DNS returned no servers");

  // TXT records carry options Atlas sets for you (replicaSet, authSource). Explicit options in the URL win.
  const params = new URLSearchParams(txtRecords.flat().join("&"));
  for (const [k, v] of new URLSearchParams(query.replace(/^\?/, ""))) params.set(k, v);
  if (!params.has("tls") && !params.has("ssl")) params.set("tls", "true"); // SRV implies TLS; the standard form must say so

  return `mongodb://${userinfo ? userinfo + "@" : ""}${hosts.join(",")}${path}?${params.toString()}`;
}

async function lookup(host) {
  // Try well-known public DNS servers first (IPv4), then the system's own settings.
  const attempts = [["8.8.8.8", "1.1.1.1", "8.8.4.4"], undefined];
  let lastError;
  for (const servers of attempts) {
    try {
      const r = new Resolver({ timeout: 4000, tries: 2 });
      if (servers) r.setServers(servers);
      const [srv, txt] = await Promise.all([r.resolveSrv(`_mongodb._tcp.${host}`), r.resolveTxt(host).catch(() => [])]);
      return { srv, txt };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

async function main() {
  const url = readDatabaseUrl();
  if (!url) { console.error("DATABASE_URL isn't set. See DBSETUP.md."); process.exit(1); }
  if (!url.startsWith("mongodb+srv://")) { console.log("Your DATABASE_URL is already in the standard mongodb:// form. Nothing to do."); return; }

  const host = url.match(/@([^/?]+)/)?.[1];
  if (!host) { console.error("Couldn't find the host name in DATABASE_URL."); process.exit(1); }
  console.log(`Looking up the servers behind ${host} …`);

  let result;
  try {
    result = await lookup(host);
  } catch (e) {
    console.error(`\n✘ Couldn't resolve ${host}: ${e.code ?? e.message}\n`);
    console.error("Try one of these instead:");
    console.error("  1. In Atlas: Connect → Drivers → choose the older driver version (Node.js 2.2.12 or later) → copy that string.");
    console.error("     It starts with mongodb:// and lists three servers. Edit it as described in DBSETUP.md.");
    console.error("  2. Disconnect any VPN, or switch your network (a phone hotspot is a quick test), and run this again.");
    console.error("  3. Set Windows DNS to 8.8.8.8 and 1.1.1.1 (DBSETUP.md has the steps).\n");
    process.exit(1);
  }

  const standard = buildStandardUrl(url, result.srv, result.txt);
  console.log(`\nFound ${result.srv.length} servers. Standard connection string:\n\n${standard}\n`);

  if (process.argv.includes("--write")) {
    if (!existsSync(".env")) { console.error("No .env file to update. Run: node scripts/setup-env.mjs"); process.exit(1); }
    copyFileSync(".env", ".env.bak");
    const env = readFileSync(".env", "utf8");
    const line = `DATABASE_URL="${standard}"`;
    writeFileSync(".env", /^DATABASE_URL=.*$/m.test(env) ? env.replace(/^DATABASE_URL=.*$/m, () => line) : `${env}\n${line}\n`);
    console.log("✔ Saved to .env (the previous file is kept as .env.bak).");
    console.log("  Now stop the dev server (Ctrl+C), then run:  npm run db:setup   and   npm run dev");
  } else {
    console.log("To save it into .env automatically, run:  npm run db:expand -- --write");
  }
}

if (process.argv[1]?.endsWith("expand-srv.mjs")) main();
