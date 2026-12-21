"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useParams } from "next/navigation"
import { TitleBar, Win95Button, PhotoFrame } from "@/components/win95"
import {
  getAllPhotos,
  uploadPhoto,
  prepareFrame,
  moveFrame,
  removeFrame,
  suggestFrameDate,
  formatDate,
  todayIso,
} from "@/lib/photo-db"

/**
 * Private one-tap upload for Cam's phone: /upload/<UPLOAD_KEY>.
 * Pick (or shoot) the photo of today's Polaroid and it's cleaned up, dated
 * and posted straight away. Change Date and Undo are there for mistakes.
 */

type Stage =
  | { kind: "checking" }
  | { kind: "denied"; message: string }
  | { kind: "ready" }
  | { kind: "working"; message: string }
  | { kind: "done"; date: string; day: number; preview: string; note?: string }
  | { kind: "error"; message: string }

export default function PhoneUpload() {
  const { key } = useParams<{ key: string }>()
  const fileRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>({ kind: "checking" })
  const [latest, setLatest] = useState<string | undefined>()
  const [editing, setEditing] = useState(false)
  const [newDate, setNewDate] = useState("")

  const refresh = useCallback(async () => {
    const photos = await getAllPhotos()
    setLatest(photos[photos.length - 1]?.date)
    return photos
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: key }),
        })
        const data = await res.json().catch(() => ({ ok: false }))
        if (!data.ok) {
          setStage({ kind: "denied", message: data.error || "This upload link isn't valid. Ask for a new one." })
          return
        }
        await refresh()
        setStage({ kind: "ready" })
      } catch {
        setStage({ kind: "error", message: "Couldn't reach the site. Check your connection and try again." })
      }
    })()
  }, [key, refresh])

  useEffect(() => {
    document.documentElement.classList.toggle("busy", stage.kind === "working")
  }, [stage.kind])

  const dayOf = (photos: { date: string }[], date: string) => photos.findIndex((p) => p.date === date) + 1

  const onPick = async (file: File) => {
    const date = suggestFrameDate(latest)
    try {
      setStage({ kind: "working", message: "Cleaning up the Polaroid…" })
      const { blob, status } = await prepareFrame(file)
      setStage({ kind: "working", message: "Uploading…" })
      await uploadPhoto(blob, date, key)
      const photos = await refresh()
      setEditing(false)
      setStage({
        kind: "done",
        date,
        day: dayOf(photos, date),
        preview: URL.createObjectURL(blob),
        note:
          status === "as-is"
            ? "Couldn't find the white border, so the photo went up as-is. For the cleanest result, shoot the whole Polaroid straight on."
            : undefined,
      })
    } catch (err) {
      setStage({ kind: "error", message: err instanceof Error ? err.message : "Upload failed." })
    }
  }

  const changeDate = async () => {
    if (stage.kind !== "done" || !newDate || newDate === stage.date) return setEditing(false)
    const prev = stage
    try {
      setStage({ kind: "working", message: "Changing the date…" })
      await moveFrame(prev.date, newDate, key)
      const photos = await refresh()
      setEditing(false)
      setStage({ ...prev, date: newDate, day: dayOf(photos, newDate) })
    } catch (err) {
      setStage({ kind: "error", message: err instanceof Error ? err.message : "Couldn't change the date." })
    }
  }

  const undo = async () => {
    if (stage.kind !== "done") return
    try {
      setStage({ kind: "working", message: "Removing…" })
      await removeFrame(stage.date, key)
      await refresh()
      setStage({ kind: "ready" })
    } catch (err) {
      setStage({ kind: "error", message: err instanceof Error ? err.message : "Couldn't undo." })
    }
  }

  const pickButton = (label: string) => (
    <Win95Button
      onClick={() => fileRef.current?.click()}
      className="flex w-full items-center justify-center gap-2.5 h-14 text-base font-bold"
    >
      <span
        className="w-3.5 h-3.5 bg-[#ff0000] rounded-full"
        style={{ boxShadow: "0 0 0 2px #ffffff, 0 0 0 3px #0a0a0a" }}
      />
      {label}
    </Win95Button>
  )

  return (
    <main
      className="flex min-h-[100svh] items-start justify-center px-3 pb-6"
      style={{
        paddingTop: "max(env(safe-area-inset-top), 16px)",
        background: "#0a1180",
        backgroundImage:
          "repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 3px)",
      }}
    >
      <div
        className="w-full max-w-[400px] bg-face p-[3px] bevel"
        style={{
          boxShadow:
            "inset -1px -1px 0 #0a0a0a, inset 1px 1px 0 #ffffff, inset -2px -2px 0 #808080, inset 2px 2px 0 #dfdfdf, 4px 4px 0 rgba(0,0,0,0.4)",
        }}
      >
        <TitleBar title="The Daily Polaroid — Upload" icon="/logo.png" onClose={() => {}} onMouseDown={() => {}} extraControls={false} />

        <div className="p-4">
          {stage.kind === "checking" && <p className="m-0 text-sm">Checking your upload link…</p>}

          {stage.kind === "denied" && (
            <p className="m-0 text-sm leading-relaxed">
              <b>Can&apos;t upload.</b> {stage.message}
            </p>
          )}

          {stage.kind === "ready" && (
            <>
              <p className="m-0 mb-3 text-sm leading-relaxed">
                Pick or take a photo of the Polaroid. It&apos;s cropped, color-corrected and posted right away as{" "}
                <b>{formatDate(suggestFrameDate(latest))}</b>.
              </p>
              {pickButton("Add Polaroid")}
              <p className="m-0 mt-3 text-[11px] text-[#404040]">
                {latest ? `Newest frame on the site: ${formatDate(latest)}.` : "No frames on the site yet."}
              </p>
            </>
          )}

          {stage.kind === "working" && (
            <div className="flex items-center gap-3 py-6">
              <span className="w-4 h-4 bg-[#000080] animate-pulse" />
              <p className="m-0 text-sm">{stage.message}</p>
            </div>
          )}

          {stage.kind === "error" && (
            <>
              <p className="m-0 mb-3 text-sm leading-relaxed">
                <b>Something went wrong.</b> {stage.message}
              </p>
              {pickButton("Try Again")}
            </>
          )}

          {stage.kind === "done" && (
            <>
              <div className="mx-auto mb-3 w-[220px]">
                <PhotoFrame url={stage.preview} topLabel={`Day ${stage.day}`} bottomLabel={formatDate(stage.date)} onClick={() => {}} />
              </div>
              <p className="m-0 mb-1 text-center text-sm">
                <b>Posted</b> as Day {stage.day}, {formatDate(stage.date)}.
              </p>
              {stage.note && <p className="m-0 mb-2 text-center text-[11px] text-[#a00000]">{stage.note}</p>}

              {editing ? (
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="date"
                    value={newDate}
                    max={todayIso()}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="sunk h-9 flex-1 px-2 bg-white text-sm font-[inherit] outline-none"
                  />
                  <Win95Button onClick={changeDate} className="h-9 px-3 text-sm font-bold">
                    Save
                  </Win95Button>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Win95Button
                    onClick={() => {
                      setNewDate(stage.date)
                      setEditing(true)
                    }}
                    className="h-10 text-sm"
                  >
                    Change Date
                  </Win95Button>
                  <Win95Button onClick={undo} className="h-10 text-sm">
                    Undo
                  </Win95Button>
                </div>
              )}
              <div className="mt-2">{pickButton("Add Another")}</div>
              <a href="/" className="mt-3 block text-center text-xs" style={{ color: "#000080" }}>
                View the site
              </a>
            </>
          )}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ""
          if (f) void onPick(f)
        }}
      />
    </main>
  )
}
