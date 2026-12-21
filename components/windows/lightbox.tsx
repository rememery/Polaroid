"use client"

import { useEffect } from "react"
import { Win95Button, FRAME_RATIO } from "@/components/win95"
import { POLAROID } from "@/lib/polaroid-process"
import type { LightboxState } from "@/components/desktop"

export function Lightbox({
  state,
  onClose,
  onThisDay,
  onRemove,
}: {
  state: NonNullable<LightboxState>
  onClose: () => void
  onThisDay: () => void
  /** Shown for Archived Media items when signed in. */
  onRemove?: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.35)" }}
      onClick={onClose}
    >
      <div
        className="win95-open bg-face p-[3px] bevel"
        style={{
          width: "min(420px, 90%)",
          boxShadow:
            "inset -1px -1px 0 #0a0a0a, inset 1px 1px 0 #ffffff, inset -2px -2px 0 #808080, inset 2px 2px 0 #dfdfdf, 4px 4px 0 rgba(0,0,0,0.4)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-1.5 px-[3px] py-[3px] pl-1.5"
          style={{ background: "linear-gradient(90deg, #000080 0%, #1084d0 100%)" }}
        >
          <span className="flex-1 text-white text-xs font-bold">Preview — {state.archiveId ? "Archived Media" : state.day}</span>
          <button
            onClick={onClose}
            className="flex items-center justify-center w-[17px] h-[15px] bg-face bevel text-[#0a0a0a] text-[11px] font-bold cursor-pointer"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="p-3.5">
          <div
            className="relative bg-[color:var(--paper)]"
            style={{ aspectRatio: `1 / ${FRAME_RATIO}`, boxShadow: "2px 2px 0 rgba(0,0,0,0.35)" }}
          >
            <span
              className="absolute block"
              style={{
                left: `${POLAROID.side * 100}%`,
                width: `${POLAROID.pic * 100}%`,
                top: `${(POLAROID.side / FRAME_RATIO) * 100}%`,
                aspectRatio: "1",
                backgroundColor: "#000080",
                backgroundSize: "cover",
                backgroundPosition: "center",
                boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.25)",
                backgroundImage: `url(${state.url})`,
              }}
            />
            <span
              className="font-w95fa absolute flex items-baseline justify-between text-[#000080]"
              style={{ left: `${POLAROID.side * 100}%`, right: `${POLAROID.side * 100}%`, bottom: "8%", fontSize: 20 }}
            >
              <span>{state.day}</span>
              <span className="text-[#303030]" style={{ fontSize: 16 }}>{state.date}</span>
            </span>
          </div>

          <div className="flex justify-end gap-2 mt-3">
            {state.archiveId ? (
              onRemove && (
                <Win95Button onClick={onRemove} className="h-6 px-2.5 whitespace-nowrap text-xs">
                  Remove
                </Win95Button>
              )
            ) : (
              <Win95Button onClick={onThisDay} className="h-6 px-2.5 whitespace-nowrap text-xs">
                Every year on this date
              </Win95Button>
            )}
            <Win95Button onClick={onClose} className="min-w-[76px] h-6 text-xs">
              Close
            </Win95Button>
          </div>
        </div>
      </div>
    </div>
  )
}
