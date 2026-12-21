import { type NextRequest, NextResponse } from "next/server"
import { authorize } from "@/lib/auth"

export const dynamic = "force-dynamic"

// Checks a password (or the phone link's upload key) so the UI can give
// immediate feedback. This endpoint never grants access on its own: every
// write is re-checked on the server.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const err = authorize(body?.password)
  if (err?.startsWith("Server")) return NextResponse.json({ ok: false, error: err }, { status: 500 })
  return NextResponse.json({ ok: !err })
}
