/**
 * Turns a phone photo OF a physical Polaroid into just the picture:
 *   1. finds the square picture inside the Polaroid's white border,
 *   2. crops to it,
 *   3. white-balances using the border (which should be white) as reference.
 * The site then draws one identical frame around every picture, so every
 * frame looks the same no matter how the photo was shot or lit.
 *
 * Runs in the browser (canvas). Returns null when it can't find the border,
 * so the caller can fall back to the photo as-is.
 */

// Proportions of a real Polaroid i-Type, measured from the project's photos.
export const POLAROID = {
  /** Picture width as a share of the frame width (picture is square). */
  pic: 0.875,
  /** Side and top border, as a share of the frame width. */
  side: 0.0625,
  /** Bottom strip, as a share of the frame width. */
  chin: 0.283,
}

const OUT = 1200 // output size, px (square)
const INSET = 0.015 // trim a hair inside the edge to hide any tilt
const TARGET_WHITE = 242

type Side = [outer: number, inner: number] | null
export type ProcessResult = { blob: Blob; method: "detected" | "geometry" }

function percentile(sorted: Float32Array, p: number) {
  const i = (sorted.length - 1) * p
  const lo = Math.floor(i)
  const hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}

function median(values: number[]) {
  const s = values.slice().sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** True for pictures that are already square (already processed). */
export function isAlreadyProcessed(w: number, h: number) {
  return Math.abs(w / h - 1) < 0.03
}

export function detectPicture(source: CanvasImageSource, W0: number, H0: number) {
  const sw = 320
  const sh = Math.round((H0 * sw) / W0)
  const c = document.createElement("canvas")
  c.width = sw
  c.height = sh
  const ctx = c.getContext("2d", { willReadFrequently: true })
  if (!ctx) return null
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(source, 0, 0, sw, sh)
  const px = ctx.getImageData(0, 0, sw, sh).data

  // Border colour: the brightest part of the lower-middle area, where the
  // Polaroid's thick bottom strip always is.
  const y0 = Math.floor(sh * 0.62)
  const y1 = Math.floor(sh * 0.97)
  const x0 = Math.floor(sw * 0.15)
  const x1 = Math.floor(sw * 0.85)
  const lums: number[] = []
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * sw + x) * 4
      lums.push((px[i] + px[i + 1] + px[i + 2]) / 3)
    }
  const cut = percentile(Float32Array.from(lums).sort(), 0.7)
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * sw + x) * 4
      if ((px[i] + px[i + 1] + px[i + 2]) / 3 >= cut) {
        rs.push(px[i])
        gs.push(px[i + 1])
        bs.push(px[i + 2])
      }
    }
  const border = [median(rs), median(gs), median(bs)]

  // Which pixels look like border.
  const mask = new Uint8Array(sw * sh)
  for (let p = 0; p < sw * sh; p++) {
    const i = p * 4
    let d = 0
    for (let ch = 0; ch < 3; ch++) d = Math.max(d, Math.abs(px[i + ch] / Math.max(border[ch], 1) - 1))
    mask[p] = d < 0.2 ? 1 : 0
  }

  const run = Math.max(3, Math.floor(sw * 0.012))
  const scan = (side: "L" | "R" | "T" | "B"): Side => {
    const horizontal = side === "L" || side === "R"
    const n = horizontal ? sw : sh
    const prof = new Float32Array(n)
    if (horizontal) {
      const a = Math.floor(sh * 0.12)
      const b = Math.floor(sh * 0.62)
      for (let x = 0; x < sw; x++) {
        let s = 0
        for (let y = a; y < b; y++) s += mask[y * sw + x]
        prof[x] = s / (b - a)
      }
    } else {
      const a = Math.floor(sw * 0.2)
      const b = Math.floor(sw * 0.8)
      for (let y = 0; y < sh; y++) {
        let s = 0
        for (let x = a; x < b; x++) s += mask[y * sw + x]
        prof[y] = s / (b - a)
      }
    }
    const fromStart = side === "L" || side === "T"
    const idx = (k: number) => (fromStart ? k : n - 1 - k)
    const limit = Math.floor(n * (side === "B" ? 0.45 : 0.3))
    let outer = -1
    for (let k = 0; k < limit; k++)
      if (prof[idx(k)] >= 0.6) {
        outer = k
        break
      }
    if (outer < 0) return null
    let cnt = 0
    for (let k = outer; k < n; k++) {
      if (prof[idx(k)] < 0.45) {
        cnt++
        if (cnt >= run) return [idx(outer), idx(k - run + 1)]
      } else cnt = 0
    }
    return null
  }

  const S = { L: scan("L"), R: scan("R"), T: scan("T"), B: scan("B") }
  const { pic: PIC, side: SIDE } = POLAROID

  let rect: [number, number, number, number] | null = null
  let method: ProcessResult["method"] = "detected"

  let okSides = !!(S.L && S.R && S.R[1] + 1 - S.L[1] >= sw * 0.5)
  let L = 0
  let R = 0
  let w = 0
  if (okSides && S.L && S.R) {
    L = S.L[1]
    R = S.R[1] + 1
    w = R - L
    const fw = S.R[0] - S.L[0] + 1
    // The picture should be ~87.5% of the frame width.
    if (Math.abs(w / fw - PIC) > 0.04) okSides = false
  }

  if (!okSides) {
    // Part of the border blends into the picture: fall back to the frame's
    // outer edges and the Polaroid's known proportions.
    method = "geometry"
    const Lo = S.L ? S.L[0] : 0
    const Ro = S.R ? S.R[0] : sw - 1
    const fw = Ro - Lo + 1
    w = Math.round(fw * PIC)
    L = Math.round(Lo + fw * SIDE)
    const To = S.T ? S.T[0] : 0
    const Bi = S.B ? S.B[1] + 1 : null
    let t = Bi != null && Bi - w - To >= 0.03 * fw && Bi - w - To <= 0.11 * fw ? Bi - w : To + fw * SIDE
    t = Math.round(t)
    if (t < 0 || t + w > sh) return null
    rect = [L, t, L + w, t + w]
  } else {
    const sideW = (S.L![1] - S.L![0] + (S.R![0] - S.R![1])) / 2
    const T = S.T ? S.T[1] : null
    const Bi = S.B ? S.B[1] + 1 : null
    let t: number
    if (T != null && Bi != null && Math.abs(Bi - T - w) <= w * 0.06) t = T
    else if (
      S.T &&
      T != null &&
      Math.abs(S.T[1] - S.T[0] - sideW) <= sideW * 0.6 + 3 &&
      (Bi == null || (Math.abs(Bi - T - w) > w * 0.06 && Bi - T > w))
    )
      t = T
    else if (Bi != null) t = Bi - w
    else if (S.T) t = S.T[0] + sideW
    else return null
    t = Math.round(t)
    if (t < 0 || t + w > sh) return null
    rect = [L, t, L + w, t + w]
  }

  const k = W0 / sw
  return { rect: rect.map((v) => v * k) as [number, number, number, number], border, method }
}

/** Crop + white-balance. Returns null if the Polaroid's border can't be found. */
export async function processPolaroid(source: CanvasImageSource, W0: number, H0: number): Promise<ProcessResult | null> {
  const found = detectPicture(source, W0, H0)
  if (!found) return null
  const [L, T, R, B] = found.rect
  const w = R - L
  const h = B - T
  const sx = L + w * INSET
  const sy = T + h * INSET
  const sw = w * (1 - 2 * INSET)
  const sh = h * (1 - 2 * INSET)

  const c = document.createElement("canvas")
  c.width = OUT
  c.height = OUT
  const ctx = c.getContext("2d", { willReadFrequently: true })
  if (!ctx) return null
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, OUT, OUT)

  // White balance: scale each channel so the border reads as neutral white.
  const gain = found.border.map((v) => Math.min(1.6, Math.max(0.8, TARGET_WHITE / Math.max(v, 1))))
  const img = ctx.getImageData(0, 0, OUT, OUT)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.min(255, d[i] * gain[0])
    d[i + 1] = Math.min(255, d[i + 1] * gain[1])
    d[i + 2] = Math.min(255, d[i + 2] * gain[2])
  }
  ctx.putImageData(img, 0, 0)

  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.9))
  return blob ? { blob, method: found.method } : null
}

/** Load a File or Blob as an image the canvas can draw. */
export async function loadImage(file: Blob): Promise<{ img: ImageBitmap; w: number; h: number }> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" })
  return { img, w: img.width, h: img.height }
}
