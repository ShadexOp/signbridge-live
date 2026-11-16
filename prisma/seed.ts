// Creates (or resets) the admin account. Run with: npm run db:setup
//   username: admin      password: Meow@123   (override with ADMIN_PASSWORD)
// The default password is for local development only.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const isProd = process.env.NODE_ENV === "production";
  const password = process.env.ADMIN_PASSWORD ?? (isProd ? "" : "Meow@123");
  if (!password) throw new Error("Set ADMIN_PASSWORD before seeding a production database.");

  const passwordHash = await bcrypt.hash(password, 12);
  // The email field holds "admin" (not an address) because email sign-in isn't set up yet.
  // The register form validates real email addresses, so nobody can sign up as "admin".
  await prisma.user.upsert({
    where: { email: "admin" },
    create: { email: "admin", name: "Administrator", role: "ADMIN", passwordHash, emailVerified: new Date() },
    update: { role: "ADMIN", passwordHash, emailVerified: new Date(), sessionVersion: { increment: 1 } },
  });

  console.log("Admin account ready  ->  username: admin");
  if (!process.env.ADMIN_PASSWORD) console.log("Password: Meow@123  (development default; set ADMIN_PASSWORD to change it)");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
