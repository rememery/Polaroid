"use client"

import { useEffect, useState } from "react"
import { TitleBar, Win95Button } from "@/components/win95"
import { formatDate } from "@/lib/photo-db"

/**
 * Asks which day a new frame was taken. Frames are dated by the day the photo
 * was taken, not the day it's uploaded (uploads often happen the next morning).
 */
export function DateWindow({
  initial,
  max,
  takenDates,
  onConfirm,
  onClose,
}: {
  initial: string
  max: string
  takenDates: Set<string>
  onConfirm: (date: string) => void
  onClose: () => void
}) {
  const [date, setDate] = useState(initial)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= max
  const taken = valid && takenDates.has(date)

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.35)" }}
      onClick={onClose}
    >
      <form
        className="win95-open w-full max-w-[340px] bg-face p-[3px] bevel"
        style={{
          boxShadow:
            "inset -1px -1px 0 #0a0a0a, inset 1px 1px 0 #ffffff, inset -2px -2px 0 #808080, inset 2px 2px 0 #dfdfdf, 4px 4px 0 rgba(0,0,0,0.4)",
        }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onConfirm(date)
        }}
      >
        <TitleBar title="Date This Frame" onClose={onClose} onMouseDown={() => {}} extraControls={false} />

        <div className="p-3.5">
          <p className="m-0 mb-2.5 text-xs leading-relaxed text-[#0a0a0a]">
            Which day was this photo <b>taken</b>? Frames are dated by the day they happened, not the day they&apos;re
            uploaded.
          </p>

          <label className="flex items-center gap-2 text-xs">
            <span>Taken on:</span>
            <input
              type="date"
              value={date}
              max={max}
              onChange={(e) => setDate(e.target.value)}
              className="sunk flex-1 h-6 px-1.5 bg-white text-xs text-[#0a0a0a] font-[inherit] outline-none"
              autoFocus
            />
          </label>

          <p className="m-0 mt-2 min-h-[16px] text-[11px] text-[#404040]">
            {!valid
              ? "Pick a date that isn't in the future."
              : taken
                ? `${formatDate(date)} already has a frame. It will be replaced.`
                : `Will be saved as ${formatDate(date)}.`}
          </p>

          <div className="mt-3 flex justify-end gap-2">
            <Win95Button type="submit" disabled={!valid} className="min-w-[78px] h-6 text-xs font-bold disabled:text-[#808080]">
              {taken ? "Replace" : "Add Frame"}
            </Win95Button>
            <Win95Button type="button" onClick={onClose} className="min-w-[78px] h-6 text-xs">
              Cancel
            </Win95Button>
          </div>
        </div>
      </form>
    </div>
  )
}
