import { type NextRequest, NextResponse } from "next/server"
import { put, list, rename } from "@vercel/blob"
import { SEED_PHOTOS } from "@/lib/seed-photos"
import { authorize, authStatus } from "@/lib/auth"

// Always run live — this list changes as people upload, so it must never be
// statically cached at build time.
export const dynamic = "force-dynamic"

type PhotoEntry = { date: string; url: string; added: number }

// photos/{date}.jpg (older uploads) or photos/{date}-{suffix}.jpg. New uploads
// and re-dated frames get a unique suffix so a browser or CDN can never show
// a cached copy of the photo that used to live at the same URL.
const PATH_RE = /^photos\/(\d{4}-\d{2}-\d{2})(?:-[A-Za-z0-9]+)?\.jpg$/

function dateFromPathname(pathname: string): string | null {
  const m = pathname.match(PATH_RE)
  return m ? m[1] : null
}

// GET — public. Anyone visiting the site can read the current photo list.
export async function GET() {
  try {
    const uploaded = new Map<string, PhotoEntry>()

    // Real uploads live in Blob storage under photos/{date}.jpg.
    let cursor: string | undefined
    do {
      const page = await list({ prefix: "photos/", cursor, limit: 1000 })
      for (const b of page.blobs) {
        const date = dateFromPathname(b.pathname)
        if (!date) continue
        const added = new Date(b.uploadedAt).getTime()
        // If a date somehow has more than one file, the newest one wins.
        const prev = uploaded.get(date)
        if (!prev || added > prev.added) uploaded.set(date, { date, url: b.url, added })
      }
      cursor = page.hasMore ? page.cursor : undefined
    } while (cursor)

    // Checked-in seed photos fill in any date nobody has uploaded a real frame for yet.
    for (const s of SEED_PHOTOS) {
      if (!uploaded.has(s.date)) uploaded.set(s.date, { date: s.date, url: s.url, added: 0 })
    }

    const photos = Array.from(uploaded.values()).sort((a, b) => a.date.localeCompare(b.date))
    return NextResponse.json({ photos })
  } catch (err) {
    console.error("GET /api/photos failed", err)
    // Fall back to the seed log so the site still shows something if Blob storage
    // isn't configured yet (e.g. BLOB_READ_WRITE_TOKEN missing).
    const photos = SEED_PHOTOS.map((s) => ({ ...s, added: 0 })).sort((a, b) => a.date.localeCompare(b.date))
    return NextResponse.json({ photos })
  }
}

// POST — password-protected. This is the only way a photo gets written for
// everyone to see; the client's "logged in" state is just a UI convenience,
// the real check happens here, server-side.
export async function POST(request: NextRequest) {
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 })
  }

  const denied = authorize(form.get("password"))
  if (denied) return NextResponse.json({ error: denied }, { status: authStatus(denied) })

  const date = form.get("date")
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Missing or invalid date." }, { status: 400 })
  }

  const file = form.get("file")
  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "Missing file." }, { status: 400 })
  }

  try {
    const blob = await put(`photos/${date}.jpg`, file, {
      access: "public",
      contentType: "image/jpeg",
      addRandomSuffix: true,
    })
    // Move any earlier file for the same date into originals/ (never lost):
    // a replaced frame, or the raw photo a cleaned-up frame was made from.
    try {
      const old = await list({ prefix: `photos/${date}` })
      const stale = old.blobs.filter((b) => b.url !== blob.url && dateFromPathname(b.pathname) === date)
      for (const b of stale) {
        await rename(b.url, `originals/${b.pathname.slice("photos/".length)}`, {
          access: "public",
          contentType: "image/jpeg",
          addRandomSuffix: false,
        })
      }
    } catch (err) {
      console.warn("archiving the replaced frame failed", err)
    }
    return NextResponse.json({ date, url: blob.url })
  } catch (err) {
    console.error("PUT blob failed", err)
    return NextResponse.json({ error: "Upload failed. Is Blob storage connected to this project?" }, { status: 500 })
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Every stored file for one date, newest first. */
async function filesFor(date: string) {
  const res = await list({ prefix: `photos/${date}` })
  return res.blobs
    .filter((b) => dateFromPathname(b.pathname) === date)
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
}

// PATCH: move a frame to another date, e.g. { from: "2026-12-20", to: "2026-12-19" }.
export async function PATCH(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { password?: string; from?: string; to?: string }
  const denied = authorize(body.password)
  if (denied) return NextResponse.json({ error: denied }, { status: authStatus(denied) })
  const { from, to } = body
  if (!from || !to || !ISO.test(from) || !ISO.test(to)) {
    return NextResponse.json({ error: "Missing or invalid date." }, { status: 400 })
  }
  try {
    const [current] = await filesFor(from)
    if (!current) return NextResponse.json({ error: "No uploaded frame on that date." }, { status: 404 })
    // Anything already on the target date goes to originals/ first.
    for (const b of await filesFor(to)) {
      await rename(b.url, `originals/${b.pathname.slice("photos/".length)}`, { access: "public", contentType: "image/jpeg", addRandomSuffix: false })
    }
    const moved = await rename(current.url, `photos/${to}-m${Date.now().toString(36)}.jpg`, {
      access: "public",
      contentType: "image/jpeg",
      addRandomSuffix: false,
    })
    return NextResponse.json({ date: to, url: moved.url })
  } catch (err) {
    console.error("PATCH /api/photos failed", err)
    return NextResponse.json({ error: "Couldn't change the date." }, { status: 500 })
  }
}

// DELETE: take a frame off the site (undo). The file moves to originals/.
export async function DELETE(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { password?: string; date?: string }
  const denied = authorize(body.password)
  if (denied) return NextResponse.json({ error: denied }, { status: authStatus(denied) })
  if (!body.date || !ISO.test(body.date)) return NextResponse.json({ error: "Missing or invalid date." }, { status: 400 })
  try {
    const [current] = await filesFor(body.date)
    if (!current) return NextResponse.json({ error: "No uploaded frame on that date." }, { status: 404 })
    await rename(current.url, `originals/${current.pathname.slice("photos/".length)}`, {
      access: "public",
      contentType: "image/jpeg",
      addRandomSuffix: false,
    })
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error("DELETE /api/photos failed", err)
    return NextResponse.json({ error: "Couldn't remove it." }, { status: 500 })
  }
}
