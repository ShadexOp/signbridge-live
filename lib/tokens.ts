import { createHash, randomBytes } from "node:crypto";

/** The links we email. Only the hash is stored, so a leaked database can't be used to take over accounts. */
export type TokenType = "VERIFY_EMAIL" | "RESET_PASSWORD" | "CHANGE_EMAIL";

const HOUR = 60 * 60 * 1000;
export const TOKEN_TTL_MS: Record<TokenType, number> = {
  VERIFY_EMAIL: 24 * HOUR,
  RESET_PASSWORD: 1 * HOUR, // short on purpose: a reset link is as powerful as a password
  CHANGE_EMAIL: 24 * HOUR,
};

/** 256 random bits, URL-safe. */
export const generateToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
