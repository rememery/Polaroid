"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Win95Button } from "@/components/win95"
import type { Frame } from "@/components/desktop"
import { POLAROID } from "@/lib/polaroid-process"
import { formatMonthDay } from "@/lib/photo-db"

/**
 * The Polaroid Path: every frame of the project laid out as real, thick
 * polaroids along a 3D curve across the desktop. Scroll or drag to spool the
 * path; hover lifts a frame out; click pulls it off the path to look at it.
 *
 * Pure CSS 3D (no WebGL). A single requestAnimationFrame loop writes each
 * card's transform directly so React only re-renders when the data or the
 * selected frame changes.
 */

type V3 = [number, number, number]

type Slot =
  | { kind: "photo"; key: string; frame: Frame; photoIndex: number }
  | { kind: "blank"; key: string }

// Card geometry (CSS px at scale 1), in a real Polaroid's proportions: a
// square picture, equal side and top borders, and a thick bottom strip.
const CARD_W = 200
const PAD = Math.round(CARD_W * POLAROID.side)
const PHOTO_W = CARD_W - PAD * 2
const PHOTO_H = PHOTO_W
const CHIN = Math.round(CARD_W * POLAROID.chin)
const CARD_H = PAD + PHOTO_H + CHIN
const THICK = 6
const PERSPECTIVE = 1100
// Where the newest frame rests on load, as a fraction of the path length.
const HERO = 0.9
const LEAD = 9 // blank film before the first and after the newest frame

// Control points of the curve, in SCREEN space: x, y are where the point
// should appear as fractions of the stage, z is depth in px (negative = away
// from the viewer). buildPath un-projects them through the perspective. The path starts far away and sweeps
// toward the viewer, so the past recedes and unexposed film comes forward.
const WIDE: V3[] = [
  [1.06, 0.04, -1800],
  [0.9, 0.2, -1150],
  [0.72, 0.38, -720],
  [0.53, 0.56, -440],
  [0.5, 0.77, -250],
  [0.68, 0.9, -110],
  [0.94, 0.98, 0],
]
const TALL: V3[] = [
  [0.98, 0.3, -1800],
  [0.62, 0.36, -1150],
  [0.3, 0.48, -700],
  [0.44, 0.63, -380],
  [0.7, 0.76, -230],
  [0.56, 0.9, -130],
  [0.24, 1.04, -50],
]

type Path = { pts: V3[]; cum: number[]; len: number }

function catmull(p0: V3, p1: V3, p2: V3, p3: V3, t: number): V3 {
  const t2 = t * t
  const t3 = t2 * t
  const out: number[] = []
  for (let i = 0; i < 3; i++) {
    out.push(
      0.5 *
        (2 * p1[i] +
          (-p0[i] + p2[i]) * t +
          (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
          (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3),
    )
  }
  return out as V3
}

function buildPath(ctrl: V3[], w: number, h: number): Path {
  // Un-project so a point at depth z still lands on its screen position.
  const p = ctrl.map(([x, y, z]) => {
    const f = (PERSPECTIVE - z) / PERSPECTIVE
    return [w / 2 + (x * w - w / 2) * f, h / 2 + (y * h - h / 2) * f, z] as V3
  })
  const ext = [p[0], ...p, p[p.length - 1]]
  const pts: V3[] = []
  const STEPS = 48
  for (let i = 1; i < ext.length - 2; i++) {
    for (let s = 0; s < STEPS; s++) pts.push(catmull(ext[i - 1], ext[i], ext[i + 1], ext[i + 2], s / STEPS))
  }
  pts.push(p[p.length - 1])
  const cum = [0]
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))
  }
  return { pts, cum, len: cum[cum.length - 1] }
}

/** Position and unit tangent at arc length s. */
function sample(path: Path, s: number): { p: V3; t: V3 } {
  const { pts, cum } = path
  let lo = 0
  let hi = cum.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (cum[mid] < s) lo = mid
    else hi = mid
  }
  const a = pts[lo]
  const b = pts[hi]
  const seg = cum[hi] - cum[lo] || 1
  const f = Math.min(1, Math.max(0, (s - cum[lo]) / seg))
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const dl = Math.hypot(d[0], d[1], d[2]) || 1
  return {
    p: [a[0] + d[0] * f, a[1] + d[1] * f, a[2] + d[2] * f],
    t: [d[0] / dl, d[1] / dl, d[2] / dl],
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

type CardRefs = { el: HTMLElement | null; fog: HTMLElement | null; shade: HTMLElement | null; shown: boolean; lift: number }

export function PolaroidPath({
  frames,
  onEveryYear,
}: {
  frames: Frame[]
  onEveryYear: (f: Frame) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  // Keyed by slot key, not position: slots shift when frames load.
  const cards = useRef(new Map<string, CardRefs>())
  const slotsRef = useRef<Slot[]>([])

  // Slots: blank film, then every frame oldest → newest, then blank film.
  const slots = useMemo<Slot[]>(() => {
    const s: Slot[] = []
    for (let i = 0; i < LEAD; i++) s.push({ kind: "blank", key: `lead-${i}` })
    frames.forEach((frame, photoIndex) => s.push({ kind: "photo", key: frame.iso, frame, photoIndex }))
    for (let i = 0; i < LEAD; i++) s.push({ kind: "blank", key: `tail-${i}` })
    return s
  }, [frames])

  const [selected, setSelected] = useState<number | null>(null) // slot index
  const [captionOn, setCaptionOn] = useState(false)
  const [layout, setLayout] = useState({ w: 0, h: 0, tall: false })

  // Mutable animation state, read by the rAF loop.
  const st = useRef({
    path: null as Path | null,
    w: 0,
    h: 0,
    tall: false,
    k: 1, // card scale for the viewport
    gap: 60,
    offset: 0,
    vel: 0,
    initialised: false,
    lastInput: 0,
    hover: -1,
    sel: -1,
    pull: 0, // 0 = on the path, 1 = fully pulled out
    pullDir: 0,
    reduced: false,
    dragging: false,
    dragMoved: 0,
    drift: 1, // idle spool direction: +1 toward the past, -1 back
  })

  // Drop refs for slots that no longer exist.
  useEffect(() => {
    slotsRef.current = slots
    const keep = new Set(slots.map((x) => x.key))
    for (const k of cards.current.keys()) if (!keep.has(k)) cards.current.delete(k)
  }, [slots])

  const setRefs = useCallback(
    (key: string, r: Partial<Pick<CardRefs, "el" | "fog" | "shade">>) => {
      let c = cards.current.get(key)
      if (!c) {
        c = { el: null, fog: null, shade: null, shown: true, lift: 0 }
        cards.current.set(key, c)
      }
      // Ignore detach (null) calls: a remount always brings a fresh element.
      if (r.el) c.el = r.el
      if (r.fog) c.fog = r.fog
      if (r.shade) c.shade = r.shade
    },
    [],
  )

  // ---------- layout ----------
  const measure = useCallback(() => {
    const el = stageRef.current
    if (!el) return
    const w = el.clientWidth
    const h = el.clientHeight
    const tall = w / h < 0.9
    const s = st.current
    s.w = w
    s.h = h
    s.tall = tall
    s.k = tall ? clamp(w / 520, 0.5, 0.8) : clamp(Math.min(w / 1300, h / 760), 0.55, 1)
    s.gap = (tall ? 56 : 62) * s.k + 22
    s.path = buildPath(tall ? TALL : WIDE, w, h)
    setLayout({ w, h, tall })
  }, [])

  useEffect(() => {
    measure()
    const ro = new ResizeObserver(measure)
    if (stageRef.current) ro.observe(stageRef.current)
    st.current.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    return () => ro.disconnect()
  }, [measure])

  const bounds = useCallback(() => {
    const s = st.current
    const len = s.path?.len ?? 0
    // offset is the arc length of slot 0; slot i sits at offset + i*gap.
    // Newest frame can't recede past the hero spot; the oldest can come all
    // the way to the front.
    const newest = frames.length ? LEAD + frames.length - 1 : slots.length - 1
    const oldest = frames.length ? LEAD : 0
    return { min: len * HERO - newest * s.gap - s.gap, max: len * 0.93 - oldest * s.gap }
  }, [frames.length, slots.length])

  // Snap the newest frame to the hero spot on first layout / when frames arrive.
  useEffect(() => {
    const s = st.current
    if (!s.path) return
    const newest = frames.length ? LEAD + frames.length - 1 : Math.floor(slots.length / 2)
    if (!s.initialised || frames.length) {
      s.offset = s.path.len * HERO - newest * s.gap
      s.initialised = true
    }
  }, [frames.length, slots.length, layout.w, layout.h])

  // ---------- target for a pulled-out card ----------
  const pullTarget = useCallback(() => {
    const s = st.current
    if (s.tall) {
      // Sits under the header (about the top 30% on a phone) with room for
      // the caption bar below.
      const scale = Math.min(1.15, (s.w * 0.72) / CARD_W, (s.h * 0.56) / CARD_H)
      return { x: s.w * 0.5, y: s.h * 0.3 + (CARD_H * scale) / 2, scale }
    }
    const scale = Math.min(1.5, (s.h * 0.58) / CARD_H, (s.w * 0.28) / CARD_W)
    return { x: Math.max(s.w * 0.22, (CARD_W * scale) / 2 + 40), y: s.h * 0.58, scale }
  }, [])

  // ---------- main loop ----------
  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000)
      prev = now
      const s = st.current
      const path = s.path
      if (path) {
        const { min, max } = bounds()

        // Inertia + soft edges.
        if (!s.dragging) {
          s.offset += s.vel * dt
          s.vel *= Math.pow(0.04, dt)
          if (s.offset < min) s.offset = lerp(s.offset, min, 1 - Math.pow(0.001, dt))
          if (s.offset > max) s.offset = lerp(s.offset, max, 1 - Math.pow(0.001, dt))
          // A slow spool when nobody is touching it, like the old film reel.
          if (!s.reduced && s.sel < 0 && now - s.lastInput > 5000 && Math.abs(s.vel) < 4) {
            s.offset += 10 * s.drift * dt
            // Turn around at either end, after a pause.
            if ((s.drift > 0 && s.offset >= max - 1) || (s.drift < 0 && s.offset <= min + 1)) {
              s.drift *= -1
              s.lastInput = now
            }
          }
        }

        // Pull-out progress.
        if (s.pullDir !== 0) {
          const speed = s.reduced ? 6 : 1.6
          s.pull = clamp(s.pull + s.pullDir * speed * dt, 0, 1)
          if (s.pull === 1 && s.pullDir > 0) {
            s.pullDir = 0
            setCaptionOn(true)
          }
          if (s.pull === 0 && s.pullDir < 0) {
            s.pullDir = 0
            s.sel = -1
          }
        }

        const tgt = pullTarget()
        const k = s.k
        const list = slotsRef.current

        for (let i = 0; i < list.length; i++) {
          const c = cards.current.get(list[i].key)
          if (!c?.el) continue
          const along = s.offset + i * s.gap
          const isSel = i === s.sel
          const onPath = along >= -s.gap && along <= path.len + s.gap

          if (!onPath && !isSel) {
            if (c.shown) {
              c.el.style.display = "none"
              c.shown = false
            }
            continue
          }
          if (!c.shown) {
            c.el.style.display = ""
            c.shown = true
          }

          const { p, t } = sample(path, clamp(along, 0, path.len))
          // Fade cards in/out at the two ends of the path.
          const endFade = clamp(Math.min(along / (s.gap * 1.5), (path.len - along) / (s.gap * 1.5)), 0, 1)

          // Face each card back up the path, turned toward the viewer, like
          // a row of dominoes you can see the faces of.
          let nx = -t[0] * 0.8
          let ny = -t[1] * 0.12
          let nz = 1 - Math.abs(t[2]) * 0.15
          const nl = Math.hypot(nx, ny, nz) || 1
          nx /= nl
          ny /= nl
          nz /= nl
          let ry = Math.atan2(nx, nz)
          let rx = -Math.asin(clamp(ny, -1, 1))
          let rz = Math.atan2(t[1], Math.abs(t[0]) + 0.001) * 0.12

          // Hover lift.
          const want = i === s.hover && !isSel && s.sel < 0 ? 1 : 0
          c.lift = lerp(c.lift, want, 1 - Math.pow(0.0005, dt))
          const lift = c.lift

          let x = p[0]
          let y = p[1]
          let z = p[2]
          let scale = k
          let liftY = -lift * 46 * k
          let liftZ = lift * 30 * k

          if (isSel) {
            const e = ease(s.pull)
            x = lerp(x, tgt.x, e)
            y = lerp(y, tgt.y, e)
            z = lerp(z, 0, e) + Math.sin(Math.PI * e) * 160
            ry = lerp(ry, 0, e)
            rx = lerp(rx, 0, e)
            rz = lerp(rz, -0.03, e)
            scale = lerp(k, tgt.scale, e)
            liftY = lerp(liftY, 0, e)
            liftZ = lerp(liftZ, 0, e)
          }

          c.el.style.transform =
            `translate3d(${(x - CARD_W / 2).toFixed(1)}px, ${(y - CARD_H / 2).toFixed(1)}px, ${z.toFixed(1)}px) ` +
            `rotateY(${ry.toFixed(4)}rad) rotateX(${rx.toFixed(4)}rad) rotateZ(${rz.toFixed(4)}rad) ` +
            `translate3d(0, ${liftY.toFixed(1)}px, ${liftZ.toFixed(1)}px) scale(${scale.toFixed(4)})`
          c.el.style.opacity = isSel ? "1" : endFade.toFixed(3)

          // Distance fog toward the desktop blue, and shading by angle.
          const fog = isSel ? 0 : clamp((-z - 200) / 1700, 0, 0.75)
          const shade = isSel ? 0 : clamp((1 - nz) * 0.45 - lift * 0.2, 0, 0.5)
          if (c.fog) c.fog.style.opacity = fog.toFixed(3)
          if (c.shade) c.shade.style.opacity = shade.toFixed(3)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [bounds, pullTarget])

  // ---------- input ----------
  const nudge = useCallback((delta: number) => {
    const s = st.current
    s.vel = clamp(s.vel + delta, -2400, 2400)
    s.lastInput = performance.now()
  }, [])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (st.current.sel >= 0) return
      e.preventDefault()
      const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX
      nudge(d * 7)
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [nudge])

  const drag = useRef({ x: 0, y: 0, t: 0, id: -1 })
  const onPointerDown = (e: React.PointerEvent) => {
    const s = st.current
    if (s.sel >= 0) return
    s.dragging = true
    s.dragMoved = 0
    s.vel = 0
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const s = st.current
    if (!s.dragging || e.pointerId !== drag.current.id) return
    const dx = e.clientX - drag.current.x
    const dy = e.clientY - drag.current.y
    const now = performance.now()
    // Moving the pointer down/right pushes the film toward you.
    const d = s.tall ? dy * 1.4 + dx * 0.5 : dx * 1.2 + dy * 0.8
    s.offset += d
    s.dragMoved += Math.abs(dx) + Math.abs(dy)
    if (s.dragMoved > 6 && !(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    const ddt = Math.max(1, now - drag.current.t) / 1000
    const MAX_V = 2400
    s.vel = clamp(lerp(s.vel, d / Math.max(ddt, 0.016), 0.35), -MAX_V, MAX_V)
    s.lastInput = now
    drag.current = { ...drag.current, x: e.clientX, y: e.clientY, t: now }
  }
  const onPointerUp = () => {
    st.current.dragging = false
  }

  // ---------- selection ----------
  const pullOut = useCallback((i: number) => {
    const s = st.current
    if (s.dragMoved > 6) return
    const slot = slots[i]
    if (slot?.kind !== "photo") return
    s.sel = i
    s.pull = 0
    s.pullDir = 1
    s.hover = -1
    s.vel = 0
    setCaptionOn(false)
    setSelected(i)
  }, [slots])

  const putBack = useCallback(() => {
    const s = st.current
    if (s.sel < 0) return
    s.pullDir = -1
    s.lastInput = performance.now()
    setCaptionOn(false)
    setSelected(null)
  }, [])

  const step = useCallback(
    (dir: 1 | -1) => {
      const s = st.current
      if (s.sel < 0) return
      let j = s.sel + dir
      while (slots[j] && slots[j].kind !== "photo") j += dir
      if (!slots[j]) return
      // Swap instantly: the old frame drops back, the new one comes out.
      s.offset = (s.path?.len ?? 0) * HERO - j * s.gap
      s.sel = j
      s.pull = 0.55
      s.pullDir = 1
      setSelected(j)
    },
    [slots],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (st.current.sel >= 0) {
        if (e.key === "Escape") putBack()
        if (e.key === "ArrowRight") step(1)
        if (e.key === "ArrowLeft") step(-1)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [putBack, step])

  const sel = selected != null ? slots[selected] : null
  const selFrame = sel?.kind === "photo" ? sel.frame : null
  const tgt = layout.w ? pullTarget() : null
  const first = frames[0]
  const latest = frames[frames.length - 1]

  return (
    <div
      ref={stageRef}
      className="relative h-full w-full overflow-hidden select-none"
      style={{
        perspective: `${PERSPECTIVE}px`,
        // clip (not just hidden) so focusing a card can't scroll the stage.
        overflow: "clip",
        touchAction: "none",
        cursor: selected != null ? "default" : "grab",
      }}
      onScroll={(e) => {
        e.currentTarget.scrollTop = 0
        e.currentTarget.scrollLeft = 0
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {/* Click anywhere off the card to put it back. */}
      {selected != null && (
        <button
          aria-label="Put the frame back"
          className="absolute inset-0 z-0 cursor-default border-0 p-0"
          style={{ background: "rgba(6,10,80,0.45)" }}
          onClick={putBack}
        />
      )}

      <div className="absolute inset-0" style={{ transformStyle: "preserve-3d", pointerEvents: "none" }}>
        {slots.map((slot, i) => (
          <PolaroidCard
            key={slot.key}
            slot={slot}
            refs={(r) => setRefs(slot.key, r)}
            onEnter={() => {
              if (!st.current.dragging) st.current.hover = i
            }}
            onLeave={() => {
              if (st.current.hover === i) st.current.hover = -1
            }}
            onClick={() => (selected === i ? putBack() : pullOut(i))}
            interactive={selected == null || selected === i}
            raised={selected === i}
          />
        ))}
      </div>

      {/* Win95 tooltip with the hint and project status. */}
      {selected == null && (
        <div
          className="pointer-events-none absolute left-2 bottom-2 sm:left-4 sm:bottom-4 max-w-[calc(100%-16px)] px-2 py-1 text-[11px] leading-snug text-[#0a0a0a]"
          style={{ background: "#ffffe1", boxShadow: "0 0 0 1px #0a0a0a, 2px 2px 0 rgba(0,0,0,0.35)" }}
        >
          {frames.length ? (
            <>
              <b>{frames.length} frames</b>
              {first && latest ? ` · ${first.dateLabel} – ${latest.dateLabel}` : ""}
              <span className="hidden sm:inline"> · Scroll or drag to spool the film. Click a frame to pull it out.</span>
              <span className="sm:hidden"> · Drag to spool. Tap a frame.</span>
            </>
          ) : (
            <>No frames yet. Unexposed film.</>
          )}
        </div>
      )}

      {/* Caption + controls under the pulled-out frame. */}
      {selFrame && tgt && (
        <div
          className="absolute z-[2] transition-opacity duration-200"
          style={{
            left: tgt.x - (CARD_W * tgt.scale) / 2 - 6,
            top: Math.min(tgt.y + (CARD_H * tgt.scale) / 2 + 14, layout.h - 64),
            width: CARD_W * tgt.scale + 12,
            opacity: captionOn ? 1 : 0,
            pointerEvents: captionOn ? "auto" : "none",
          }}
        >
          <div className="bg-face bevel p-[3px]" style={{ boxShadow: "inset -1px -1px 0 #0a0a0a, inset 1px 1px 0 #ffffff, inset -2px -2px 0 #808080, inset 2px 2px 0 #dfdfdf, 3px 3px 0 rgba(0,0,0,0.35)" }}>
            <div className="flex items-center gap-1 p-1">
              <Win95Button onClick={() => step(-1)} aria-label="Previous frame" className="h-6 w-7 text-xs">
                ◄
              </Win95Button>
              <Win95Button onClick={() => step(1)} aria-label="Next frame" className="h-6 w-7 text-xs">
                ►
              </Win95Button>
              <Win95Button
                onClick={() => onEveryYear(selFrame)}
                className="h-6 flex-1 truncate px-2 text-xs"
                title="Every year on this date"
              >
                Every {formatMonthDay(selFrame.iso)}
              </Win95Button>
              <Win95Button onClick={putBack} className="h-6 px-3 text-xs font-bold">
                Exit
              </Win95Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PolaroidCard({
  slot,
  refs,
  onEnter,
  onLeave,
  onClick,
  interactive,
  raised,
}: {
  slot: Slot
  refs: (r: { el?: HTMLElement | null; fog?: HTMLElement | null; shade?: HTMLElement | null }) => void
  onEnter: () => void
  onLeave: () => void
  onClick: () => void
  interactive: boolean
  raised: boolean
}) {
  const photo = slot.kind === "photo"
  const edge = (style: React.CSSProperties, shade: string) => (
    <span aria-hidden className="absolute" style={{ background: shade, backfaceVisibility: "hidden", ...style }} />
  )

  return (
    <button
      ref={(el) => refs({ el })}
      type="button"
      tabIndex={photo ? 0 : -1}
      aria-hidden={!photo}
      aria-label={photo ? `${slot.frame.dayLabel}, ${slot.frame.dateLabel}. Pull out this frame.` : undefined}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      onClick={onClick}
      className="absolute left-0 top-0 block border-0 bg-transparent p-0 outline-none focus-visible:[&>.face]:outline focus-visible:[&>.face]:outline-2 focus-visible:[&>.face]:outline-dotted focus-visible:[&>.face]:outline-[#ffcc00]"
      style={{
        width: CARD_W,
        height: CARD_H,
        transformStyle: "preserve-3d",
        transformOrigin: "50% 50%",
        willChange: "transform",
        pointerEvents: interactive ? "auto" : "none",
        cursor: photo ? "pointer" : "grab",
        zIndex: raised ? 5 : undefined,
      }}
    >
      {/* Front */}
      <span
        className="face absolute inset-0 block overflow-hidden"
        style={{
          transform: `translateZ(${THICK / 2}px)`,
          background: "var(--paper)",
          backfaceVisibility: "hidden",
          boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.12)",
        }}
      >
        <span
          className="absolute block"
          style={{
            left: PAD,
            top: PAD,
            width: PHOTO_W,
            height: PHOTO_H,
            backgroundColor: photo ? "#000080" : "#0d0d0f",
            backgroundImage: photo
              ? `url(${slot.frame.url})`
              : "radial-gradient(120% 90% at 30% 20%, #26262b 0%, #0d0d0f 60%, #050506 100%)",
            backgroundSize: "cover",
            backgroundPosition: "center",
            boxShadow: "0 0 0 1px #0a0a0a, inset 0 0 18px rgba(0,0,0,0.35)",
          }}
        />
        {/* Glossy sheen across the print */}
        <span
          aria-hidden
          className="absolute block"
          style={{
            left: PAD,
            top: PAD,
            width: PHOTO_W,
            height: PHOTO_H,
            background: "linear-gradient(125deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 38%)",
          }}
        />
        {photo && (
          <span
            className="font-w95fa absolute flex items-baseline justify-between text-[#000080]"
            style={{ left: PAD + 1, right: PAD + 1, bottom: Math.round(CHIN * 0.36), fontSize: 17, lineHeight: 1 }}
          >
            <span>{slot.frame.dayLabel}</span>
            <span className="text-[#303030]" style={{ fontSize: 14 }}>
              {slot.frame.dateLabel}
            </span>
          </span>
        )}
        <span ref={(el) => refs({ shade: el })} aria-hidden className="absolute inset-0 block bg-black" style={{ opacity: 0 }} />
        <span ref={(el) => refs({ fog: el })} aria-hidden className="absolute inset-0 block" style={{ background: "#0a1180", opacity: 0 }} />
      </span>

      {/* Back */}
      <span
        aria-hidden
        className="absolute inset-0 block"
        style={{ transform: `rotateY(180deg) translateZ(${THICK / 2}px)`, background: "#1c1c22", backfaceVisibility: "hidden" }}
      />

      {/* Edges, for real thickness */}
      {edge({ width: THICK, height: CARD_H, left: CARD_W - THICK / 2, top: 0, transform: "rotateY(90deg)" }, "#bdb8aa")}
      {edge({ width: THICK, height: CARD_H, left: -THICK / 2, top: 0, transform: "rotateY(-90deg)" }, "#d6d2c6")}
      {edge({ width: CARD_W, height: THICK, left: 0, top: -THICK / 2, transform: "rotateX(90deg)" }, "#e8e5dc")}
      {edge({ width: CARD_W, height: THICK, left: 0, top: CARD_H - THICK / 2, transform: "rotateX(-90deg)" }, "#a9a597")}
    </button>
  )
}
