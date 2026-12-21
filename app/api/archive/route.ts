import { type NextRequest, NextResponse } from "next/server"
import { put, list, rename } from "@vercel/blob"
import { authorize } from "@/lib/auth"

// Archived Media: the Polaroids that aren't part of the one-a-day series.
// Stored under archive/{date|undated}-{suffix}.jpg, already cropped and
// white-balanced in the browser (lib/polaroid-process.ts).
export const dynamic = "force-dynamic"

type ArchiveItem = { id: string; url: string; date: string | null; added: number }

const PATH_RE = /^archive\/(\d{4}-\d{2}-\d{2}|undated)-[A-Za-z0-9-]+\.jpg$/

const checkPassword = authorize

// GET: public list, newest first.
export async function GET() {
  try {
    const items: ArchiveItem[] = []
    let cursor: string | undefined
    do {
      const page = await list({ prefix: "archive/", cursor, limit: 1000 })
      for (const b of page.blobs) {
        const m = b.pathname.match(PATH_RE)
        if (!m) continue
        items.push({
          id: b.pathname,
          url: b.url,
          date: m[1] === "undated" ? null : m[1],
          added: new Date(b.uploadedAt).getTime(),
        })
      }
      cursor = page.hasMore ? page.cursor : undefined
    } while (cursor)
    // Dated items by date (newest first), then undated by upload time.
    items.sort((a, b) =>
      a.date && b.date ? b.date.localeCompare(a.date) : a.date ? -1 : b.date ? 1 : b.added - a.added,
    )
    return NextResponse.json({ items })
  } catch (err) {
    console.error("GET /api/archive failed", err)
    return NextResponse.json({ items: [] })
  }
}

// POST: password-protected upload of one archive Polaroid.
export async function POST(request: NextRequest) {
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 })
  }
  const bad = checkPassword(form.get("password"))
  if (bad) return NextResponse.json({ error: bad }, { status: bad.startsWith("Server") ? 500 : 401 })

  const date = form.get("date")
  const dateKey = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "undated"
  const file = form.get("file")
  if (!(file instanceof Blob)) return NextResponse.json({ error: "Missing file." }, { status: 400 })

  try {
    const blob = await put(`archive/${dateKey}.jpg`, file, {
      access: "public",
      contentType: "image/jpeg",
      addRandomSuffix: true,
    })
    return NextResponse.json({ id: blob.pathname, url: blob.url })
  } catch (err) {
    console.error("archive put failed", err)
    return NextResponse.json({ error: "Upload failed. Is Blob storage connected to this project?" }, { status: 500 })
  }
}

// DELETE: password-protected. Moves the item to originals/archive/ rather than
// deleting it, so nothing is lost by a mis-click.
export async function DELETE(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { password?: string; id?: string }
  const bad = checkPassword(body.password)
  if (bad) return NextResponse.json({ error: bad }, { status: bad.startsWith("Server") ? 500 : 401 })
  if (typeof body.id !== "string" || !PATH_RE.test(body.id)) {
    return NextResponse.json({ error: "Unknown item." }, { status: 400 })
  }
  try {
    await rename(body.id, `originals/${body.id}`, { access: "public", contentType: "image/jpeg", addRandomSuffix: false })
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error("archive remove failed", err)
    return NextResponse.json({ error: "Couldn't remove it." }, { status: 500 })
  }
}
