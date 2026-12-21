"use client"

import type React from "react"
import { useCallback, useRef } from "react"
import { POLAROID } from "@/lib/polaroid-process"

/**
 * Makes a window draggable by its title bar. Returns an onMouseDown handler
 * for the title bar and brings the window to the front on grab.
 */
export function useDragWindow(onFocus?: () => void) {
  const ref = useRef<HTMLDivElement>(null)

  // Pointer-based so a single handler works for both mouse and touch (mobile).
  const onMouseDown = useCallback(
    (e: React.PointerEvent) => {
      // Don't start a drag when a control inside the title bar is clicked.
      if ((e.target as HTMLElement).closest("button")) return
      const win = ref.current
      if (!win) return
      onFocus?.()

      const host = (win.offsetParent as HTMLElement) || document.body
      const hr = host.getBoundingClientRect()
      const r = win.getBoundingClientRect()

      // Convert any right/bottom anchoring to absolute left/top before dragging.
      win.style.right = "auto"
      win.style.bottom = "auto"
      win.style.left = `${r.left - hr.left}px`
      win.style.top = `${r.top - hr.top}px`

      const dx = e.clientX - r.left
      const dy = e.clientY - r.top

      const move = (ev: PointerEvent) => {
        // Keep the window within the host bounds so it can't be dragged off-screen.
        const maxLeft = Math.max(0, host.clientWidth - win.offsetWidth)
        const maxTop = Math.max(0, host.clientHeight - win.offsetHeight)
        const nextLeft = Math.min(Math.max(0, ev.clientX - dx - hr.left), maxLeft)
        const nextTop = Math.max(0, Math.min(ev.clientY - dy - hr.top, maxTop || Infinity))
        win.style.left = `${nextLeft}px`
        win.style.top = `${nextTop}px`
      }
      const up = () => {
        window.removeEventListener("pointermove", move)
        window.removeEventListener("pointerup", up)
      }
      window.addEventListener("pointermove", move)
      window.addEventListener("pointerup", up)
      e.preventDefault()
    },
    [onFocus],
  )

  return { ref, onMouseDown }
}

export function TitleBar({
  title,
  icon,
  onClose,
  onMouseDown,
  extraControls = true,
}: {
  title: string
  icon?: string
  onClose: () => void
  onMouseDown: (e: React.PointerEvent) => void
  extraControls?: boolean
}) {
  return (
    <div
      onPointerDown={onMouseDown}
      className="flex items-center gap-1.5 px-[3px] py-[3px] pl-1.5 cursor-move select-none"
      style={{ background: "linear-gradient(90deg, #000080 0%, #1084d0 100%)", touchAction: "none" }}
    >
      {icon ? (
        <img
          src={icon || "/placeholder.svg"}
          alt=""
          className="w-4 h-4 object-cover"
          style={{ objectPosition: "center 38%", imageRendering: "pixelated" }}
        />
      ) : null}
      <span className="flex-1 text-white text-xs font-bold tracking-tight truncate">{title}</span>
      <span className="flex gap-0.5">
        {extraControls && (
          <>
            <span className="flex items-end justify-center w-[17px] h-[15px] pb-[3px] bg-face bevel">
              <span className="w-[7px] h-0.5 bg-[#0a0a0a]" />
            </span>
            <span className="flex items-center justify-center w-[17px] h-[15px] bg-face bevel">
              <span className="w-[9px] h-2 border border-[#0a0a0a] border-t-2" />
            </span>
          </>
        )}
        <button
          onClick={onClose}
          className="flex items-center justify-center w-[17px] h-[15px] bg-face bevel text-[#0a0a0a] text-[11px] font-bold leading-none cursor-pointer"
          aria-label="Close"
        >
          ✕
        </button>
      </span>
    </div>
  )
}

/** A raised Windows-95 button. */
export function Win95Button({
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`win95-btn bg-face bevel text-[#0a0a0a] font-[inherit] cursor-pointer ${className}`}
    >
      {children}
    </button>
  )
}

/** Height of a Polaroid frame as a multiple of its width. */
export const FRAME_RATIO = POLAROID.side + POLAROID.pic + POLAROID.chin

/**
 * The polaroid-frame photo tile used on the reel, album, and day windows.
 * Every frame has the same real-Polaroid proportions: a square picture, equal
 * side and top borders, and a thick bottom strip.
 */
export function PhotoFrame({
  url,
  topLabel,
  bottomLabel,
  onClick,
  width,
  hoverBg = "#ffffff",
}: {
  url: string
  topLabel: string
  bottomLabel: string
  onClick: () => void
  width?: number
  hoverBg?: string
  /** @deprecated Pictures are always square now. */
  aspect?: string
}) {
  const side = `${POLAROID.side * 100}%`
  return (
    <button
      onClick={onClick}
      className="group relative block border-0 p-0 cursor-pointer font-[inherit] bg-[color:var(--paper)]"
      style={{
        width: width ? `${width}px` : "100%",
        aspectRatio: `1 / ${FRAME_RATIO}`,
        boxShadow: "3px 3px 0 rgba(0,0,0,0.4)",
      }}
    >
      <span
        className="absolute block transition-colors"
        style={{
          left: side,
          width: `${POLAROID.pic * 100}%`,
          top: `${(POLAROID.side / FRAME_RATIO) * 100}%`,
          aspectRatio: "1",
          backgroundColor: "#000080",
          backgroundSize: "cover",
          backgroundPosition: "center",
          boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.25)",
          backgroundImage: `url(${url})`,
        }}
      />
      <span
        className="absolute flex justify-between gap-1 whitespace-nowrap text-[11px] text-[#303030]"
        style={{ left: side, right: side, bottom: `${(POLAROID.chin / FRAME_RATIO) * 100 * 0.32}%` }}
      >
        <span className="font-bold">{topLabel}</span>
        <span>{bottomLabel}</span>
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100"
        style={{ background: hoverBg, mixBlendMode: "multiply", opacity: 0 }}
      />
    </button>
  )
}
