#!/usr/bin/env node
// One-time fix: re-date every frame so the project runs one photo per day
// from the start date (default 2026-08-12, Day 1).
//
// Why: uploads used to be stamped with the UPLOAD date, and photos usually go
// up the morning after they're taken, so every uploaded frame landed a day (or
// more) late. Day N should be start + (N - 1) days.
//
// Safe by default: it only prints the plan. Nothing changes without --apply.
//
//   Preview from the live site (no token needed):
//     node scripts/redate-photos.mjs --plan-from https://www.thedailypolaroid.com/api/photos
//
//   Preview against Blob storage, then apply:
//     vercel env pull .env.local
//     node --env-file=.env.local scripts/redate-photos.mjs
//     node --env-file=.env.local scripts/redate-photos.mjs --apply
//
// Each moved photo gets a new, unique file name (photos/{date}-r{id}.jpg), so
// no browser or CDN can keep showing a cached copy of the old image at a URL.

import { readFileSync } from "node:fs"

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const opt = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const START = opt("--start", "2026-08-12")
const APPLY = flag("--apply")
const PLAN_FROM = opt("--plan-from", null)
const PATH_RE = /^photos\/(\d{4}-\d{2}-\d{2})(?:-[A-Za-z0-9]+)?\.jpg$/

function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

function seedDates() {
  const src = readFileSync(new URL("../lib/seed-photos.ts", import.meta.url), "utf8")
  return [...src.matchAll(/date:\s*"(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1])
}

/** Returns [{ date, url, pathname?, seed }], one per date, oldest first. */
async function loadPhotos() {
  const byDate = new Map()
  if (PLAN_FROM) {
    const res = await fetch(PLAN_FROM)
    if (!res.ok) throw new Error(`Could not read ${PLAN_FROM}: ${res.status}`)
    for (const p of (await res.json()).photos) {
      byDate.set(p.date, { date: p.date, url: p.url, seed: !p.added, added: p.added })
    }
  } else {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      throw new Error("BLOB_READ_WRITE_TOKEN is not set. Run `vercel env pull .env.local` and use node --env-file=.env.local")
    }
    const { list } = await import("@vercel/blob")
    let cursor
    do {
      const page = await list({ prefix: "photos/", cursor, limit: 1000 })
      for (const b of page.blobs) {
        const m = b.pathname.match(PATH_RE)
        if (!m) continue
        const added = new Date(b.uploadedAt).getTime()
        const prev = byDate.get(m[1])
        if (!prev || added > prev.added) byDate.set(m[1], { date: m[1], url: b.url, pathname: b.pathname, seed: false, added })
      }
      cursor = page.hasMore ? page.cursor : undefined
    } while (cursor)
    for (const d of seedDates()) if (!byDate.has(d)) byDate.set(d, { date: d, url: `/seed/${d}.jpeg`, seed: true, added: 0 })
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

const photos = await loadPhotos()
const plan = photos.map((p, i) => ({ ...p, day: i + 1, target: addDays(START, i) }))
const moves = plan.filter((p) => p.target !== p.date)

console.log(`${photos.length} frames. Day 1 = ${START}, Day ${photos.length} = ${addDays(START, photos.length - 1)}.\n`)
for (const p of plan) {
  const mark = p.target === p.date ? "  ok  " : "  move"
  console.log(`${mark}  Day ${String(p.day).padStart(3)}  ${p.date} -> ${p.target}${p.seed ? "  (seed)" : ""}`)
}
console.log(`\n${moves.length} frame(s) to re-date.`)

const seedMoves = moves.filter((p) => p.seed)
if (seedMoves.length) {
  console.error(
    `\nStopping: ${seedMoves.length} seed photo(s) in lib/seed-photos.ts would need a new date. ` +
      "Fix those by hand first (or check --start).",
  )
  process.exit(1)
}

if (!moves.length) process.exit(0)
if (!APPLY || PLAN_FROM) {
  console.log("\nDry run: nothing changed. Re-run against Blob storage with --apply to make these changes.")
  process.exit(0)
}

const { rename } = await import("@vercel/blob")
const stamp = Date.now().toString(36)
// Oldest first. Every target gets a fresh, unique name, so a move can never
// overwrite a file that hasn't been moved yet.
for (const [i, p] of moves.entries()) {
  const to = `photos/${p.target}-r${stamp}${i.toString(36)}.jpg`
  await rename(p.url, to, { access: "public", contentType: "image/jpeg", addRandomSuffix: false })
  console.log(`moved  Day ${p.day}  ${p.pathname} -> ${to}`)
}
console.log("\nDone. Reload the site to check the dates.")
