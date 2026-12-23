"use client"

import { useState } from "react"
import { Win95Button } from "@/components/win95"
import { PolaroidPath } from "@/components/polaroid-path"
import { YearView } from "@/components/year-view"
import type { Frame } from "@/components/desktop"

export function Hero({
  frames,
  onEveryYear,
  onOpenFrame,
  onAlbum,
  onAbout,
  onArchive,
  onDonate,
  onInspiration,
}: {
  frames: Frame[]
  onEveryYear: (f: Frame) => void
  onOpenFrame: (f: Frame) => void
  onAlbum: () => void
  onAbout: () => void
  onArchive: () => void
  onDonate: () => void
  onInspiration: () => void
}) {
  const [view, setView] = useState<"path" | "year">("path")
  return (
    <section className="relative z-[3] flex h-[calc(100svh-30px)] min-h-[520px] flex-col">
      <header className="pointer-events-none relative z-[40] flex flex-col items-center gap-3 px-2 pt-4 sm:gap-5 sm:px-4 sm:pt-8">
        <img
          src="/title-clear.png"
          alt="The Daily Polaroid Project — By: Cam Labrecque"
          className="w-full max-w-[290px] sm:max-w-[440px]"
          style={{ filter: "drop-shadow(2px 2px 0 rgba(0,0,0,0.45))" }}
        />

        <nav className="pointer-events-auto flex w-full max-w-[380px] items-center justify-center gap-1 sm:w-auto sm:max-w-none sm:flex-wrap sm:gap-2.5">
          {[
            { label: "2026 Frames", short: "Frames", on: onAlbum },
            { label: "About This Project", short: "About", on: onAbout },
            { label: "Archived Media", short: "Archive", on: onArchive },
            { label: "Donate", short: "Donate", on: onDonate },
            { label: "Inspiration", short: "Inspo", on: onInspiration },
          ].map((b) => (
            <Win95Button
              key={b.label}
              onClick={b.on}
              aria-label={b.label}
              className="h-8 flex-1 px-1 text-[11px] font-bold sm:h-8 sm:flex-none sm:px-3 sm:text-xs"
            >
              <span className="sm:hidden">{b.short}</span>
              <span className="hidden sm:inline">{b.label}</span>
            </Win95Button>
          ))}
        </nav>
      </header>

      {view === "path" ? (
        // The path fills the whole desktop and runs behind the header.
        <div className="absolute inset-0">
          <PolaroidPath frames={frames} onEveryYear={onEveryYear} />
        </div>
      ) : (
        <YearView frames={frames} onOpenFrame={onOpenFrame} />
      )}

      <div role="group" aria-label="Layout" className="absolute bottom-2 right-2 z-[3] flex sm:bottom-3 sm:right-4">
        {(["path", "year"] as const).map((v) => (
          <Win95Button
            key={v}
            onClick={() => setView(v)}
            aria-pressed={view === v}
            className={`h-7 px-2 text-[11px] sm:px-3 sm:text-xs ${view === v ? "sunk font-bold" : ""}`}
          >
            {v === "path" ? "Path" : "Whole Year"}
          </Win95Button>
        ))}
      </div>
    </section>
  )
}
