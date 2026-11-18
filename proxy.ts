import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

/**
 * Route protection. Next.js 16 renamed the `middleware` file convention to `proxy`;
 * the behaviour is the same. This only checks that a valid session exists.
 * Role and ownership checks happen in pages, route handlers and actions,
 * because the proxy should not hit the database.
 */
export async function proxy(req: NextRequest) {
  const token = req.cookies.get("session")?.value;
  try {
    if (!token) throw new Error("no session");
    await jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET));
    return NextResponse.next();
  } catch {
    // API callers get a 401 instead of an HTML redirect.
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    const url = new URL("/login", req.url);
    url.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*", "/account/:path*", "/signs/:path*", "/classroom/:path*", "/lectures/:path*", "/api/transcripts/:path*", "/api/stt/:path*", "/api/classrooms/:path*"],
};
