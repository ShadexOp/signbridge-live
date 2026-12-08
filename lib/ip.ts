import "server-only";
import { headers } from "next/headers";

/**
 * The caller's address, for rate limiting. Behind a reverse proxy this reads X-Forwarded-For, which a
 * client can fake unless your proxy overwrites it, so only rely on it when your proxy does (README, "Deploying").
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

const DEFAULT_PUBLIC_URL = "https://signbridge-live.onrender.com";

/** The public address of the app, used inside emailed links. APP_URL wins; otherwise it is read from the request. */
export async function appUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host || host.startsWith("0.0.0.0")) return DEFAULT_PUBLIC_URL;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
