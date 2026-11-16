// Run with: npm run db:verify-existing
// Accounts created before email confirmation existed have no confirmation date, so they could not sign in.
// This marks every such account as confirmed. Safe to run more than once.
import { PrismaClient } from "@prisma/client";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
const prisma = new PrismaClient();

async function main() {
  const { count } = await prisma.user.updateMany({ where: { OR: [{ emailVerified: null }, { emailVerified: { isSet: false } }] }, data: { emailVerified: new Date() } });
  console.log(count ? `Marked ${count} existing account${count === 1 ? "" : "s"} as confirmed.` : "Every account is already confirmed.");
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
