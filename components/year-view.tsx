"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { FRAME_RATIO } from "@/components/win95"
import { POLAROID } from "@/lib/polaroid-process"
import type { Frame } from "@/components/desktop"

const GAP = 0.12 // space between frames, as a share of a frame's width
const MAX_W = 170

/** The column count that makes n frames as large as possible in w × h. */
function fit(n: number, w: number, h: number) {
  let best = { cols: 1, cw: 0 }
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    const cw = Math.min(w / (cols + (cols - 1) * GAP), h / (rows * FRAME_RATIO + (rows - 1) * GAP), MAX_W)
    if (cw > best.cw) best = { cols, cw }
  }
  return best
}

/** Every frame side by side on one screen, oldest first. Never scrolls. */
export function YearView({ frames, onOpenFrame }: { frames: Frame[]; onOpenFrame: (f: Frame) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [active, setActive] = useState<Frame | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { cols, cw } = useMemo(() => fit(frames.length, size.w, size.h), [frames.length, size])
  const first = frames[0]
  const latest = frames[frames.length - 1]

  return (
    <div className="flex min-h-0 flex-1 flex-col px-2 pt-3 sm:px-6 sm:pt-6">
      <div ref={ref} className="flex min-h-0 flex-1 items-center justify-center">
        {cw > 0 && (
          <div
            className="grid"
            style={{ gridTemplateColumns: `repeat(${cols}, ${cw}px)`, gap: cw * GAP }}
            onPointerLeave={() => setActive(null)}
          >
            {frames.map((f, i) => (
              <YearFrame
                key={f.iso}
                frame={f}
                cw={cw}
                // Frames at the sides grow inward, so they never leave the screen.
                origin={i % cols < 2 ? "left" : i % cols >= cols - 2 ? "right" : "center"}
                onActive={setActive}
                onOpen={onOpenFrame}
              />
            ))}
          </div>
        )}
      </div>

      {/* Same strip as the path's tooltip; names the frame you point at. */}
      <div className="flex h-11 flex-none items-center">
        <div
          className="px-2 py-1 text-[11px] leading-snug text-[#0a0a0a]"
          style={{ background: "#ffffe1", boxShadow: "0 0 0 1px #0a0a0a, 2px 2px 0 rgba(0,0,0,0.35)" }}
        >
          {active ? (
            <>
              <b>{active.dayLabel}</b> · {active.dateLabel}
            </>
          ) : first ? (
            <>
              <b>{frames.length} frames</b>
              <span className="hidden sm:inline">{` · ${first.dateLabel} – ${latest.dateLabel} · Click a frame to open it.`}</span>
              <span className="sm:hidden"> · Tap a frame.</span>
            </>
          ) : (
            <>No frames yet. Unexposed film.</>
          )}
        </div>
      </div>
    </div>
  )
}

function YearFrame({
  frame,
  cw,
  origin,
  onActive,
  onOpen,
}: {
  frame: Frame
  cw: number
  origin: "left" | "center" | "right"
  onActive: (f: Frame | null) => void
  onOpen: (f: Frame) => void
}) {
  // If the resized copy can't be served, show the original instead.
  const [plain, setPlain] = useState(false)
  return (
    <button
      type="button"
      aria-label={`${frame.dayLabel}, ${frame.dateLabel}`}
      onPointerEnter={() => onActive(frame)}
      onFocus={() => onActive(frame)}
      onBlur={() => onActive(null)}
      onClick={() => onOpen(frame)}
      className="relative block border-0 bg-[color:var(--paper)] p-0 outline-none hover:z-10 hover:scale-[2] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-dotted focus-visible:outline-[#ffcc00]"
      style={{
        width: cw,
        height: cw * FRAME_RATIO,
        transformOrigin: origin,
        boxShadow: "1px 1px 0 rgba(0,0,0,0.45)",
      }}
    >
      <Image
        src={frame.url}
        alt=""
        width={256}
        height={256}
        sizes={`(hover: hover) ${Math.ceil(cw * 2)}px, ${Math.ceil(cw)}px`}
        unoptimized={plain}
        onError={() => setPlain(true)}
        draggable={false}
        className="absolute block object-cover"
        style={{
          left: cw * POLAROID.side,
          top: cw * POLAROID.side,
          width: cw * POLAROID.pic,
          height: cw * POLAROID.pic,
          backgroundColor: "#000080",
        }}
      />
    </button>
  )
}
