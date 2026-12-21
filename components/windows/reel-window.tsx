"use client"

import { useMemo } from "react"
import { TitleBar, Win95Button, useDragWindow, PhotoFrame } from "@/components/win95"
import type { Frame } from "@/components/desktop"

export function ReelWindow({
  z,
  onFocus,
  onClose,
  frames,
  authed,
  count,
  latestLabel,
  onUpload,
  onFixAll,
  onImport,
  onOpenAlbum,
  onOpenCalendar,
  onOpenFrame,
}: {
  z?: number
  onFocus: () => void
  onClose: () => void
  frames: Frame[]
  authed: boolean
  count: number
  latestLabel: string
  onUpload: () => void
  onFixAll: () => void
  /** Bulk upload: files named by date, e.g. 2026-09-25.jpg */
  onImport: () => void
  onOpenAlbum: () => void
  onOpenCalendar: () => void
  onOpenFrame: (f: Frame) => void
}) {
  const { ref, onMouseDown } = useDragWindow(onFocus)

  // Build a repeating strip so the spool animation loops seamlessly.
  const strip = useMemo(() => {
    if (!count) return [] as Frame[]
    const reps = Math.max(2, Math.ceil(10 / count))
    let s: Frame[] = []
    for (let r = 0; r < reps; r++) s = s.concat(frames)
    return s.concat(s)
  }, [frames, count])

  const countLabel = `${count} ${count === 1 ? "frame" : "frames"}`
  const authLabel = authed ? "User: POLAROID" : "Guest — read only"
  const toolbarHint = authed
    ? "Signed in. Each frame is dated by the day it was taken."
    : "Uploading is restricted. Sign in from the clock."

  return (
    <div
      ref={ref}
      data-window="reel"
      onMouseDown={onFocus}
      className="win95-open absolute bg-face p-[3px] bevel left-1 top-[96px] w-[calc(100%-8px)] sm:left-[132px] sm:top-[26px] sm:w-[min(1000px,calc(100%-168px))]"
      style={{
        zIndex: z ?? 12,
        boxShadow:
          "inset -1px -1px 0 #0a0a0a, inset 1px 1px 0 #ffffff, inset -2px -2px 0 #808080, inset 2px 2px 0 #dfdfdf, 3px 3px 0 rgba(0,0,0,0.35)",
      }}
    >
      <TitleBar
        title="The Daily Polaroid Project — Reel"
        icon="/logo.png"
        onClose={onClose}
        onMouseDown={onMouseDown}
      />

      {/* Menu bar */}
      <div className="flex gap-3.5 px-1 pt-0.5 pb-1 text-xs">
        {[
          ["F", "ile"],
          ["E", "dit"],
          ["V", "iew"],
          ["H", "elp"],
        ].map(([k, rest]) => (
          <span key={k} className="px-[5px] py-px">
            <span className="underline">{k}</span>
            {rest}
          </span>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 px-[5px] py-1 mx-[3px] bg-face groove">
        {authed && (
          <Win95Button
            onClick={onUpload}
            title="Add a frame"
            className="flex items-center gap-1.5 h-6 px-2.5 whitespace-nowrap text-xs font-bold"
          >
            <span
              className="w-2.5 h-2.5 bg-[#ff0000] rounded-full"
              style={{ boxShadow: "0 0 0 2px #ffffff, 0 0 0 3px #0a0a0a" }}
            />
            Add Frame
          </Win95Button>
        )}
        {authed && (
          <Win95Button onClick={onFixAll} title="Crop and white-balance every frame" className="h-6 px-2.5 whitespace-nowrap text-xs">
            Fix All Frames
          </Win95Button>
        )}
        {authed && (
          <Win95Button onClick={onImport} title="Upload many frames named by date, e.g. 2026-09-25.jpg" className="h-6 px-2.5 whitespace-nowrap text-xs">
            Import Frames
          </Win95Button>
        )}
        <Win95Button onClick={onOpenAlbum} className="h-6 px-2.5 whitespace-nowrap text-xs">
          Open Album
        </Win95Button>
        <span className="w-0.5 h-5 mx-0.5" style={{ boxShadow: "inset -1px 0 0 #ffffff, inset 1px 0 0 #808080" }} />
        <Win95Button onClick={onOpenCalendar} className="h-6 px-2.5 whitespace-nowrap text-xs">
          On This Day
        </Win95Button>
        <span className="text-[11px] text-[#404040] truncate">{toolbarHint}</span>
      </div>

      {/* Film reel */}
      <div
        className="mt-1.5 mx-[3px] mb-[3px] py-[18px] overflow-hidden"
        style={{
          background: "#008080",
          backgroundImage: "repeating-linear-gradient(90deg, rgba(0,0,0,0.14) 0 2px, transparent 2px 24px)",
          boxShadow: "inset 1px 1px 0 #808080, inset -1px -1px 0 #ffffff, inset 2px 2px 0 #0a0a0a, inset -2px -2px 0 #dfdfdf",
        }}
      >
        {count > 0 ? (
          <div
            className="flex w-max hover:[animation-play-state:paused]"
            style={{ animation: "spool 48s linear infinite" }}
          >
            {strip.map((f, i) => (
              <div key={`${f.iso}-${i}`} className="flex-none mx-[11px]">
                <PhotoFrame
                  url={f.url}
                  topLabel={f.dayLabel}
                  bottomLabel={f.dateLabel}
                  width={178}
                  onClick={() => onOpenFrame(f)}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-[22px] px-4 sm:px-6 py-2.5">
            <img
              src="/logo.png"
              alt="The Daily Polaroid Project logo"
              className="w-[110px] h-[110px] sm:w-[150px] sm:h-[150px] object-cover"
              style={{ objectPosition: "center 44%", boxShadow: "3px 3px 0 rgba(0,0,0,0.4)" }}
            />
            <div className="max-w-[380px] px-4 py-3.5 bg-face bevel">
              <p className="m-0 mb-2 text-[13px] font-bold">No frames on the reel yet.</p>
              <p className="m-0 text-xs leading-relaxed text-[#303030]">
                Your first upload becomes Day 1 and starts the reel. Everything after that spools on in order, one frame
                per day.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Status bar */}
      <div className="flex flex-wrap gap-[3px] m-[3px] text-[11px]">
        <span className="flex-none min-w-[100px] px-1.5 py-[3px] groove">{countLabel}</span>
        <span className="flex-1 min-w-[140px] px-1.5 py-[3px] groove truncate">{latestLabel}</span>
        <span className="flex-none min-w-[112px] px-1.5 py-[3px] groove">{authLabel}</span>
      </div>
    </div>
  )
}
