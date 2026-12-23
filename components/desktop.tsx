"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  getAllPhotos,
  uploadPhoto,
  todayIso,
  formatDate,
  prepareFrame,
  getArchive,
  uploadArchive,
  removeArchive,
  type Photo,
  type ArchiveItem,
} from "@/lib/photo-db"
import { Hero } from "@/components/hero"
import { ReelWindow } from "@/components/windows/reel-window"
import { AlbumWindow } from "@/components/windows/album-window"
import { CalendarWindow } from "@/components/windows/calendar-window"
import { DayWindow } from "@/components/windows/day-window"
import { AboutWindow } from "@/components/windows/about-window"
import { DonateWindow } from "@/components/windows/donate-window"
import { LoginWindow } from "@/components/windows/login-window"
import { MessageWindow, type DialogState } from "@/components/windows/message-window"
import { DateWindow } from "@/components/windows/date-window"
import { ArchiveWindow } from "@/components/windows/archive-window"
import { Lightbox } from "@/components/windows/lightbox"
import { Taskbar } from "@/components/taskbar"

export type Frame = {
  url: string
  iso: string
  yearLabel: string
  dayLabel: string
  dateLabel: string
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

/** archiveId is set when the preview shows an Archived Media item. */
export type LightboxState = { url: string; iso: string; day: string; date: string; archiveId?: string } | null
export type DayState = { m: number; d: number } | null

export function Desktop() {
  const [photos, setPhotos] = useState<Photo[]>([])
  const [authed, setAuthed] = useState(false)
  const [authPassword, setAuthPassword] = useState("")

  // Window open state — the Reel is hidden until the user signs in via the clock
  const [reelOpen, setReelOpen] = useState(false)
  const [albumOpen, setAlbumOpen] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archive, setArchive] = useState<ArchiveItem[]>([])
  const [archiveBusy, setArchiveBusy] = useState<string | null>(null)
  const [donateOpen, setDonateOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginError, setLoginError] = useState(false)
  const [dialog, setDialog] = useState<DialogState>(null)

  const [calMonth, setCalMonth] = useState(new Date().getMonth())
  const [day, setDay] = useState<DayState>(null)
  const [lightbox, setLightbox] = useState<LightboxState>(null)
  const [clock, setClock] = useState("")

  const [zTop, setZTop] = useState(20)
  const fileRef = useRef<HTMLInputElement>(null)

  // z-index registry per window so focus brings to front
  const [zIndex, setZIndex] = useState<Record<string, number>>({})
  const focus = useCallback((name: string) => {
    setZTop((z) => {
      const next = z + 1
      setZIndex((m) => ({ ...m, [name]: next }))
      return next
    })
  }, [])

  const load = useCallback(async () => {
    try {
      setPhotos(await getAllPhotos())
    } catch (e) {
      console.warn("photo list unavailable", e)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const tick = () => {
      const d = new Date()
      let h = d.getHours()
      const ap = h >= 12 ? "PM" : "AM"
      h = h % 12 || 12
      setClock(`${h}:${String(d.getMinutes()).padStart(2, "0")} ${ap}`)
    }
    tick()
    const t = setInterval(tick, 15000)
    return () => clearInterval(t)
  }, [])

  const frames = useMemo<Frame[]>(
    () =>
      photos.map((p, i) => ({
        url: p.url,
        iso: p.date,
        yearLabel: p.date.slice(0, 4),
        dayLabel: `Day ${i + 1}`,
        dateLabel: formatDate(p.date),
      })),
    [photos],
  )

  const openFrame = useCallback((f: Frame) => {
    setLightbox({ url: f.url, iso: f.iso, day: f.dayLabel, date: f.dateLabel })
    focus("lightbox")
  }, [focus])

  // File upload flow. Uses in-app dialogs rather than window.confirm/alert, since
  // native dialogs are blocked inside sandboxed preview iframes (v0, Vercel previews).
  const doUpload = useCallback(
    async (file: File, date: string) => {
      try {
        const { blob, status } = await prepareFrame(file)
        await uploadPhoto(blob, date, authPassword)
        await load()
        if (status === "as-is") {
          setDialog({
            title: "Frame Added",
            message:
              "Couldn't find this Polaroid's white border, so the photo was added as-is. For the cleanest result, shoot the whole Polaroid straight on, filling the frame.",
          })
        }
      } catch (err) {
        setDialog({
          title: "Upload Failed",
          message: err instanceof Error ? err.message : "Upload failed.",
          tone: "error",
        })
      }
    },
    [authPassword, load],
  )

  // One-time clean-up of frames uploaded before automatic cropping existed:
  // crop + white-balance each raw Polaroid photo and save it over its date.
  // The server keeps every replaced file in originals/.
  const fixAllFrames = useCallback(async () => {
    const { loadImage, isAlreadyProcessed, processPolaroid } = await import("@/lib/polaroid-process")
    let fixed = 0
    let skipped = 0
    const failed: string[] = []
    for (const [i, p] of photos.entries()) {
      setDialog({ title: "Fixing Frames", message: `Working on ${formatDate(p.date)} (${i + 1} of ${photos.length})…` })
      try {
        const res = await fetch(p.url, { cache: "no-store" })
        if (!res.ok) throw new Error(String(res.status))
        const { img, w, h } = await loadImage(await res.blob())
        try {
          if (isAlreadyProcessed(w, h)) {
            skipped++
            continue
          }
          const out = await processPolaroid(img, w, h)
          if (!out) {
            failed.push(formatDate(p.date))
            continue
          }
          await uploadPhoto(out.blob, p.date, authPassword)
          fixed++
        } finally {
          img.close()
        }
      } catch {
        failed.push(formatDate(p.date))
      }
    }
    await load()
    setDialog({
      title: "Fix All Frames",
      message:
        `Fixed ${fixed} frame${fixed === 1 ? "" : "s"}.` +
        (skipped ? ` ${skipped} were already done.` : "") +
        (failed.length ? ` Couldn't find the border on: ${failed.join(", ")}.` : "") +
        " The original photos are kept in storage under originals/.",
      tone: failed.length ? "error" : "info",
    })
  }, [photos, authPassword, load])

  // Bulk import: each file's name carries its date (2026-09-25.jpg). A frame
  // already on that date is replaced; the old file is kept in originals/.
  const importRef = useRef<HTMLInputElement>(null)
  const importFrames = useCallback(
    async (files: File[]) => {
      const named = files
        .map((f) => ({ f, date: f.name.match(/(\d{4}-\d{2}-\d{2})/)?.[1] }))
        .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))
      const unnamed = named.filter((x) => !x.date).map((x) => x.f.name)
      const todo = named.filter((x): x is { f: File; date: string } => !!x.date && x.date <= todayIso())
      let done = 0
      const failed: string[] = []
      for (const [i, { f, date }] of todo.entries()) {
        setDialog({ title: "Importing Frames", message: `Adding ${formatDate(date)} (${i + 1} of ${todo.length})…` })
        try {
          const { blob } = await prepareFrame(f)
          await uploadPhoto(blob, date, authPassword)
          done++
        } catch {
          failed.push(formatDate(date))
        }
      }
      await load()
      setDialog({
        title: "Import Frames",
        message:
          `Imported ${done} frame${done === 1 ? "" : "s"}.` +
          (failed.length ? ` Couldn't upload: ${failed.join(", ")}.` : "") +
          (unnamed.length ? ` Skipped ${unnamed.length} file(s) with no date in the name: ${unnamed.slice(0, 5).join(", ")}${unnamed.length > 5 ? "…" : ""}.` : ""),
        tone: failed.length || unnamed.length ? "error" : "info",
      })
    },
    [authPassword, load],
  )

  // Win95 hourglass cursor while a long upload is running.
  const busyTitle = dialog?.title
  useEffect(() => {
    const busy = busyTitle === "Fixing Frames" || busyTitle === "Importing Frames"
    document.documentElement.classList.toggle("busy", busy)
    return () => document.documentElement.classList.remove("busy")
  }, [busyTitle])

  const confirmFixAll = useCallback(() => {
    setDialog({
      title: "Fix All Frames?",
      message:
        "This crops every frame to just the picture and white-balances it, so every Polaroid gets the same border. The original photos are kept in storage.",
      confirmLabel: "Fix All",
      onConfirm: () => {
        void fixAllFrames()
      },
    })
  }, [fixAllFrames])

  // After a file is picked, ask which day it was taken before uploading.
  const [pendingFile, setPendingFile] = useState<File | null>(null)

  const onFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (file) setPendingFile(file)
  }, [])

  // Suggest the day after the newest frame (the next day in the sequence),
  // never later than today.
  const suggestedDate = useMemo(() => {
    const today = todayIso()
    const last = photos[photos.length - 1]?.date
    if (!last) return today
    const [y, m, d] = last.split("-").map(Number)
    const next = new Date(y, m - 1, d + 1)
    const iso = [next.getFullYear(), String(next.getMonth() + 1).padStart(2, "0"), String(next.getDate()).padStart(2, "0")].join("-")
    return iso < today ? iso : today
  }, [photos])

  const confirmDate = useCallback(
    (date: string) => {
      const file = pendingFile
      setPendingFile(null)
      if (file) void doUpload(file, date)
    },
    [pendingFile, doUpload],
  )

  const afterLogin = useCallback(() => {
    setAuthed(true)
    setLoginOpen(false)
    setLoginError(false)
    setReelOpen(true)
    focus("reel")
  }, [focus])

  const submitLogin = useCallback(
    async (user: string, pass: string) => {
      // The username is just a UI nicety — the real check is the password,
      // verified server-side against UPLOAD_PASSWORD so it's never exposed in
      // the shipped JS.
      if (user.trim().toUpperCase() !== "POLAROID") {
        setLoginError(true)
        return
      }
      try {
        const res = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: pass }),
        })
        const data = await res.json().catch(() => ({ ok: false }))
        if (data.ok) {
          setAuthPassword(pass)
          afterLogin()
        } else {
          setLoginError(true)
        }
      } catch {
        setLoginError(true)
      }
    },
    [afterLogin],
  )

  const tryUpload = useCallback(() => {
    // Uploading is only available once signed in. Sign in via the taskbar clock.
    if (authed) fileRef.current?.click()
  }, [authed])

  const clockClick = useCallback(() => {
    if (authed) {
      setAuthed(false)
      setReelOpen(false)
      setAuthPassword("")
    } else {
      setLoginOpen(true)
      setLoginError(false)
      focus("login")
    }
  }, [authed, focus])

  const openWindow = useCallback(
    (setter: (v: boolean) => void, name: string) => {
      setter(true)
      focus(name)
    },
    [focus],
  )

  const openReel = () => openWindow(setReelOpen, "reel")
  const openAlbum = () => openWindow(setAlbumOpen, "album")
  const openCalendar = () => openWindow(setCalendarOpen, "calendar")
  const openAbout = () => openWindow(setAboutOpen, "about")

  const loadArchive = useCallback(async () => {
    try {
      setArchive(await getArchive())
    } catch (e) {
      console.warn("archive unavailable", e)
    }
  }, [])
  const openArchive = () => {
    openWindow(setArchiveOpen, "archive")
    void loadArchive()
  }

  const addToArchive = useCallback(
    async (files: File[]) => {
      const failed: string[] = []
      let asIs = 0
      for (const [i, file] of files.entries()) {
        setArchiveBusy(`Adding ${i + 1} of ${files.length}…`)
        try {
          const { blob, status } = await prepareFrame(file)
          if (status === "as-is") asIs++
          await uploadArchive(blob, null, authPassword)
        } catch (err) {
          failed.push(`${file.name} (${err instanceof Error ? err.message : "failed"})`)
        }
      }
      setArchiveBusy(null)
      await loadArchive()
      if (failed.length || asIs) {
        setDialog({
          title: "Add to Archive",
          message:
            (failed.length ? `Couldn't add: ${failed.join(", ")}. ` : "") +
            (asIs ? `${asIs} photo${asIs === 1 ? "" : "s"} had no findable white border and went in as-is.` : ""),
          tone: failed.length ? "error" : "info",
        })
      }
    },
    [authPassword, loadArchive],
  )

  const openArchiveItem = useCallback(
    (it: ArchiveItem) => {
      setLightbox({ url: it.url, iso: it.date ?? "", day: "", date: it.date ? formatDate(it.date) : "", archiveId: it.id })
      focus("lightbox")
    },
    [focus],
  )

  const removeArchiveItem = useCallback(
    (id: string) => {
      setDialog({
        title: "Remove From Archive?",
        message: "This takes the Polaroid off the site. The file is kept in storage, so it can be restored.",
        confirmLabel: "Remove",
        onConfirm: () => {
          void (async () => {
            try {
              await removeArchive(id, authPassword)
              setLightbox(null)
              await loadArchive()
            } catch (err) {
              setDialog({ title: "Couldn't Remove", message: err instanceof Error ? err.message : "Failed.", tone: "error" })
            }
          })()
        },
      })
    },
    [authPassword, loadArchive],
  )
  const openDonate = () => setDonateOpen(true)
  const goToVenmo = () => {
    window.open("https://venmo.com/u/Camlabrecque", "_blank", "noopener,noreferrer")
    setDonateOpen(false)
  }
  const openInspiration = () =>
    window.open("https://www.facebook.com/watch/?v=10155367058817365", "_blank", "noopener,noreferrer")

  const openDay = useCallback(
    (m: number, d: number) => {
      setDay({ m, d })
      focus("day")
    },
    [focus],
  )

  const shiftDay = useCallback(
    (delta: number) => {
      const cur = day ?? { m: new Date().getMonth(), d: new Date().getDate() }
      const dt = new Date(2024, cur.m, cur.d + delta)
      setDay({ m: dt.getMonth(), d: dt.getDate() })
      setCalMonth(dt.getMonth())
    },
    [day],
  )

  // Derived data
  const count = frames.length
  const last = photos[photos.length - 1]
  // "2026 Frames" — only photos dated in 2026, most recent on top.
  const albumFrames = useMemo(
    () => frames.filter((f) => f.yearLabel === "2026").reverse(),
    [frames],
  )

  const dayKey = day ? `${String(day.m + 1).padStart(2, "0")}-${String(day.d).padStart(2, "0")}` : null
  const dayFrames = useMemo(
    () => (dayKey ? frames.filter((f) => f.iso.slice(5) === dayKey).reverse() : []),
    [dayKey, frames],
  )

  const lightboxThisDay = useCallback(() => {
    if (!lightbox) return
    const p = lightbox.iso.split("-").map(Number)
    setLightbox(null)
    openDay(p[1] - 1, p[2])
  }, [lightbox, openDay])

  return (
    <div
      className="relative w-full min-h-[100svh] overflow-hidden pb-[30px]"
      style={{
        background: "#0a1180",
        backgroundImage:
          "repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 3px)",
      }}
    >
      <Hero
        frames={frames}
        onEveryYear={(f) => {
          const [, m, d] = f.iso.split("-").map(Number)
          setCalMonth(m - 1)
          openDay(m - 1, d)
        }}
        onOpenFrame={openFrame}
        onAlbum={openAlbum}
        onAbout={openAbout}
        onArchive={openArchive}
        onDonate={openDonate}
        onInspiration={openInspiration}
      />

      {reelOpen && (
        <ReelWindow
          z={zIndex.reel}
          onFocus={() => focus("reel")}
          onClose={() => setReelOpen(false)}
          frames={frames}
          authed={authed}
          count={count}
          latestLabel={last ? `Latest: Day ${count} — ${formatDate(last.date)}` : "Waiting for Day 1"}
          onUpload={tryUpload}
          onFixAll={confirmFixAll}
          onImport={() => importRef.current?.click()}
          onOpenAlbum={openAlbum}
          onOpenCalendar={openCalendar}
          onOpenFrame={openFrame}
        />
      )}

      {albumOpen && (
        <AlbumWindow
          z={zIndex.album}
          onFocus={() => focus("album")}
          onClose={() => setAlbumOpen(false)}
          frames={albumFrames}
          count={albumFrames.length}
          onOpenFrame={openFrame}
        />
      )}

      {calendarOpen && (
        <CalendarWindow
          z={zIndex.calendar}
          onFocus={() => focus("calendar")}
          onClose={() => setCalendarOpen(false)}
          monthName={MONTHS[calMonth]}
          calMonth={calMonth}
          taken={new Set(photos.map((p) => p.date.slice(5)))}
          onPrevMonth={() => setCalMonth((calMonth + 11) % 12)}
          onNextMonth={() => setCalMonth((calMonth + 1) % 12)}
          onOpenDay={openDay}
        />
      )}

      {day && (
        <DayWindow
          z={zIndex.day}
          onFocus={() => focus("day")}
          onClose={() => setDay(null)}
          title={`Every year on ${MONTHS[day.m]} ${day.d}`}
          frames={dayFrames}
          onPrevDay={() => shiftDay(-1)}
          onNextDay={() => shiftDay(1)}
          onOpenFrame={openFrame}
        />
      )}

      <input
        ref={importRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ""
          if (files.length) void importFrames(files)
        }}
      />

      {archiveOpen && (
        <ArchiveWindow
          z={zIndex.archive}
          onFocus={() => focus("archive")}
          onClose={() => setArchiveOpen(false)}
          items={archive}
          authed={authed}
          busy={archiveBusy}
          onAdd={(files) => void addToArchive(files)}
          onOpen={openArchiveItem}
        />
      )}

      {aboutOpen && <AboutWindow onClose={() => setAboutOpen(false)} />}

      {donateOpen && <DonateWindow onClose={() => setDonateOpen(false)} onDonate={goToVenmo} />}

      {loginOpen && (
        <LoginWindow
          z={zIndex.login}
          onFocus={() => focus("login")}
          onClose={() => {
            setLoginOpen(false)
            setLoginError(false)
          }}
          error={loginError}
          onSubmit={submitLogin}
        />
      )}

      {lightbox && (
        <Lightbox
          state={lightbox}
          onClose={() => setLightbox(null)}
          onThisDay={lightboxThisDay}
          onRemove={authed && lightbox.archiveId ? () => removeArchiveItem(lightbox.archiveId!) : undefined}
        />
      )}

      {pendingFile && (
        <DateWindow
          initial={suggestedDate}
          max={todayIso()}
          takenDates={new Set(photos.map((p) => p.date))}
          onConfirm={confirmDate}
          onClose={() => setPendingFile(null)}
        />
      )}

      {dialog && <MessageWindow state={dialog} onClose={() => setDialog(null)} />}

      <Taskbar
        clock={clock}
        authed={authed}
        onAbout={openAbout}
        onClock={clockClick}
        reelOpen={reelOpen}
        albumOpen={albumOpen}
        loginOpen={loginOpen}
        onReel={openReel}
        onAlbum={openAlbum}
        onLogin={() => focus("login")}
      />

      <input ref={fileRef} type="file" accept="image/*" onChange={onFile} className="hidden" />
    </div>
  )
}
