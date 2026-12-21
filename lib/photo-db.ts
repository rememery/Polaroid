export type Photo = {
  date: string // ISO yyyy-mm-dd, used as key
  url: string
  added: number
}

// Fetch the shared photo list from the server. This is public — every visitor
// sees the same list, since it's backed by real storage, not the browser's own
// local storage.
export async function getAllPhotos(): Promise<Photo[]> {
  const res = await fetch("/api/photos", { cache: "no-store" })
  if (!res.ok) throw new Error("Failed to load photos")
  const data = (await res.json()) as { photos: Photo[] }
  return data.photos.sort((a, b) => a.date.localeCompare(b.date))
}

// Upload a photo for a given date. `password` is checked server-side against
// UPLOAD_PASSWORD — this is the real access control, not the client-side login UI.
export async function uploadPhoto(file: Blob, date: string, password: string): Promise<void> {
  const form = new FormData()
  form.append("file", file, `${date}.jpg`)
  form.append("date", date)
  form.append("password", password)
  const res = await fetch("/api/photos", { method: "POST", body: form })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string })
    throw new Error(body.error || "Upload failed.")
  }
}

export function todayIso(): string {
  const d = new Date()
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-")
}

export function yesterdayIso(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-")
}

/** "Sep 24, 2026": the date printed on a frame. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

/** "Sep 24": for "every year on this date". */
export function formatMonthDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

// Downscale an uploaded image to a JPEG blob, capping the longest side, before
// it goes over the wire.
export function downscale(file: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.crossOrigin = "anonymous"
      img.onload = () => {
        const max = 1400
        const scale = Math.min(1, max / Math.max(img.width, img.height))
        const canvas = document.createElement("canvas")
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          reject(new Error("Canvas not supported"))
          return
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("Failed to encode image"))),
          "image/jpeg",
          0.86,
        )
      }
      img.onerror = reject
      img.src = reader.result as string
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

// Turn a picked photo into the image the site stores: if it's a photo of a
// physical Polaroid, crop to the picture and white-balance it (see
// lib/polaroid-process.ts). Already-square pictures are just downscaled.
export async function prepareFrame(file: Blob): Promise<{ blob: Blob; status: "cleaned" | "square" | "as-is" }> {
  const { loadImage, isAlreadyProcessed, processPolaroid } = await import("@/lib/polaroid-process")
  const { img, w, h } = await loadImage(file)
  try {
    if (isAlreadyProcessed(w, h)) return { blob: await downscale(file), status: "square" }
    const out = await processPolaroid(img, w, h)
    if (out) return { blob: out.blob, status: "cleaned" }
    return { blob: await downscale(file), status: "as-is" }
  } finally {
    img.close()
  }
}

// ---------- Archived Media ----------

export type ArchiveItem = { id: string; url: string; date: string | null; added: number }

export async function getArchive(): Promise<ArchiveItem[]> {
  const res = await fetch("/api/archive", { cache: "no-store" })
  if (!res.ok) throw new Error("Failed to load the archive")
  return ((await res.json()) as { items: ArchiveItem[] }).items
}

export async function uploadArchive(file: Blob, date: string | null, password: string): Promise<void> {
  const form = new FormData()
  form.append("file", file, "archive.jpg")
  if (date) form.append("date", date)
  form.append("password", password)
  const res = await fetch("/api/archive", { method: "POST", body: form })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string })
    throw new Error(body.error || "Upload failed.")
  }
}

export async function removeArchive(id: string, password: string): Promise<void> {
  const res = await fetch("/api/archive", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, password }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string })
    throw new Error(body.error || "Couldn't remove it.")
  }
}

// ---------- Frame fixes (phone upload: change date / undo) ----------

async function send(method: string, body: object): Promise<Record<string, unknown>> {
  const res = await fetch("/api/photos", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new Error((data.error as string) || "Request failed.")
  return data
}

export const moveFrame = (from: string, to: string, secret: string) => send("PATCH", { from, to, password: secret })
export const removeFrame = (date: string, secret: string) => send("DELETE", { date, password: secret })

export function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number)
  const t = new Date(y, m - 1, d + n)
  return [t.getFullYear(), String(t.getMonth() + 1).padStart(2, "0"), String(t.getDate()).padStart(2, "0")].join("-")
}

/**
 * The date a new daily frame most likely belongs to. Photos are usually
 * posted the morning after they're taken, so: the day after the newest frame
 * when that frame is recent; otherwise yesterday. Never later than today.
 */
export function suggestFrameDate(latest: string | undefined): string {
  const today = todayIso()
  const yesterday = addDaysIso(today, -1)
  if (latest && latest >= addDaysIso(today, -3)) {
    const next = addDaysIso(latest, 1)
    return next <= today ? next : today
  }
  return yesterday
}
