import "server-only";
import bcrypt from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { rateLimit } from "@/lib/rateLimit";
import { appUrl } from "@/lib/ip";
import type { Ports, Role, TokenRecord, UserRecord } from "@/lib/auth/service";
import type { TokenType } from "@/lib/tokens";

const toUser = (u: User): UserRecord => ({
  id: u.id, email: u.email, name: u.name, passwordHash: u.passwordHash,
  role: u.role as Role, emailVerified: u.emailVerified, sessionVersion: u.sessionVersion,
});

const unused = { OR: [{ usedAt: null }, { usedAt: { isSet: false } }] };

/** The MongoDB-backed implementation of everything lib/auth/service.ts needs. */
export async function makePorts(): Promise<Ports> {
  return {
    users: {
      findByEmail: async (email) => { const u = await prisma.user.findUnique({ where: { email } }); return u && toUser(u); },
      findById: async (id) => { const u = await prisma.user.findUnique({ where: { id } }); return u && toUser(u); },
      create: async (d) => toUser(await prisma.user.create({ data: d })),
      update: async (id, d) => toUser(await prisma.user.update({ where: { id }, data: d })),
      bumpSessions: async (id) => toUser(await prisma.user.update({ where: { id }, data: { sessionVersion: { increment: 1 } } })),
      remove: async (id) => { await prisma.user.delete({ where: { id } }); }, // cascades: tokens, enrollments, flags, notes, hosted sessions
    },
    tokens: {
      create: async (d) => { await prisma.authToken.create({ data: { ...d, usedAt: null } }); },
      deleteUnused: async (userId, type) => { await prisma.authToken.deleteMany({ where: { userId, type, ...unused } }); },
      findByHash: async (tokenHash) => {
        const t = await prisma.authToken.findUnique({ where: { tokenHash } });
        return t && ({ id: t.id, userId: t.userId, type: t.type as TokenType, tokenHash: t.tokenHash, expiresAt: t.expiresAt, usedAt: t.usedAt, newEmail: t.newEmail } satisfies TokenRecord);
      },
      // One atomic write: only the request that finds usedAt still empty changes a row, so a link can't be redeemed twice.
      // MongoDB omits optional fields when not written, so an unused token may have usedAt null or unset (isSet: false).
      markUsed: async (id, at) => (await prisma.authToken.updateMany({ where: { id, ...unused }, data: { usedAt: at } })).count === 1,
    },
    sendMail: async (m) => {
      const r = await sendEmail(m);
      if (!r.ok) console.error("[email] send failed:", r.error);
      return r;
    },
    rateLimit: (key, l) => rateLimit(key, l),
    audit,
    hashPassword: (pw) => bcrypt.hash(pw, 12),
    checkPassword: (pw, hash) => bcrypt.compare(pw, hash),
    now: () => new Date(),
    appUrl: await appUrl(),
    teacherInviteCode: process.env.TEACHER_INVITE_CODE || undefined,
  };
}
