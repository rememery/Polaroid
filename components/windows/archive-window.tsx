"use client"

import { useRef } from "react"
import { TitleBar, Win95Button, useDragWindow, PhotoFrame } from "@/components/win95"
import { formatDate, type ArchiveItem } from "@/lib/photo-db"

/**
 * Archived Media: every other Polaroid, outside the one-a-day series. Same
 * frame and white balance as the daily frames.
 */
export function ArchiveWindow({
  z,
  onFocus,
  onClose,
  items,
  authed,
  busy,
  onAdd,
  onOpen,
}: {
  z?: number
  onFocus: () => void
  onClose: () => void
  items: ArchiveItem[]
  authed: boolean
  busy: string | null
  onAdd: (files: File[]) => void
  onOpen: (item: ArchiveItem) => void
}) {
  const { ref, onMouseDown } = useDragWindow(onFocus)
  const fileRef = useRef<HTMLInputElement>(null)
  const countLabel = `${items.length} ${items.length === 1 ? "Polaroid" : "Polaroids"}`

  return (
    <div
      ref={ref}
      data-window="archive"
      onMouseDown={onFocus}
      className="win95-open absolute bg-face p-[3px] bevel left-1 top-[96px] w-[calc(100%-8px)] sm:left-[80px] sm:top-[60px] sm:w-[min(820px,calc(100%-120px))]"
      style={{
        zIndex: z ?? 15,
        boxShadow:
          "inset -1px -1px 0 #0a0a0a, inset 1px 1px 0 #ffffff, inset -2px -2px 0 #808080, inset 2px 2px 0 #dfdfdf, 3px 3px 0 rgba(0,0,0,0.35)",
      }}
    >
      <TitleBar title="Archived Media" icon="/logo.png" onClose={onClose} onMouseDown={onMouseDown} />

      {authed && (
        <div className="flex flex-wrap items-center gap-1.5 px-[5px] py-1 mx-[3px] mt-1 bg-face groove">
          <Win95Button
            onClick={() => fileRef.current?.click()}
            disabled={!!busy}
            className="flex items-center gap-1.5 h-6 px-2.5 whitespace-nowrap text-xs font-bold disabled:text-[#808080]"
          >
            <span
              className="w-2.5 h-2.5 bg-[#ff0000] rounded-full"
              style={{ boxShadow: "0 0 0 2px #ffffff, 0 0 0 3px #0a0a0a" }}
            />
            Add to Archive
          </Win95Button>
          <span className="text-[11px] text-[#404040] truncate">
            {busy ?? "Pick one or more photos of Polaroids. Each is cropped and color-corrected automatically."}
          </span>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? [])
              e.target.value = ""
              if (files.length) onAdd(files)
            }}
          />
        </div>
      )}

      <div className="mt-1 mx-[3px] mb-[3px] p-3.5 max-h-[62vh] sm:max-h-[460px] overflow-y-auto overflow-x-hidden bg-white sunk">
        {items.length ? (
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))" }}>
            {items.map((it) => (
              <PhotoFrame
                key={it.id}
                url={it.url}
                topLabel=""
                bottomLabel={it.date ? formatDate(it.date) : ""}
                hoverBg="#ffffcc"
                onClick={() => onOpen(it)}
              />
            ))}
          </div>
        ) : (
          <p className="m-0 py-[30px] text-center text-xs text-[#606060]">
            {authed ? "Nothing archived yet. Use Add to Archive to bring in your other Polaroids." : "Nothing archived yet."}
          </p>
        )}
      </div>

      <div className="m-[3px] px-1.5 py-[3px] text-[11px] groove">{countLabel}</div>
    </div>
  )
}
