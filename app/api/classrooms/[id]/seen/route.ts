import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isId } from "@/lib/ids";
import { getSession } from "@/lib/session";

/** Remembers the last caption line a student has seen, so they can be shown what they missed when they come back. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { id } = await params;
  if (!isId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const seq = Number((await req.json().catch(() => null))?.seq);
  if (!Number.isInteger(seq) || seq < 0 || seq > 10_000_000) return NextResponse.json({ error: "Invalid seq" }, { status: 400 });

  // Only ever moves forward, and only for someone enrolled in this class.
  await prisma.enrollment.updateMany({ where: { sessionId: id, userId: session.userId, lastSeenSeq: { lt: seq } }, data: { lastSeenSeq: seq } });
  return NextResponse.json({ ok: true });
}
