/**
 * MongoDB ids are 24-character hex ObjectIds. Prisma throws if it is handed anything else,
 * so every id that arrives from a URL, form or request body is checked here first.
 */
export const isId = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
