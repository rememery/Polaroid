"use client"

import { Win95Button } from "@/components/win95"
import { PolaroidPath } from "@/components/polaroid-path"
import type { Frame } from "@/components/desktop"

export function Hero({
  frames,
  onEveryYear,
  onAlbum,
  onAbout,
  onArchive,
  onDonate,
  onInspiration,
}: {
  frames: Frame[]
  onEveryYear: (f: Frame) => void
  onAlbum: () => void
  onAbout: () => void
  onArchive: () => void
  onDonate: () => void
  onInspiration: () => void
}) {
  return (
    <section className="relative z-[3] flex h-[calc(100svh-30px)] min-h-[520px] flex-col">
      <header className="pointer-events-none relative z-[40] flex flex-col items-center gap-3 px-4 pt-4 sm:gap-4 sm:pt-6">
        <img
          src="/title.png"
          alt="The Daily Polaroid Project — By: Cam Labrecque"
          className="w-full max-w-[300px] sm:max-w-[400px]"
        />

        <nav className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
          <Win95Button onClick={onAlbum} className="h-8 min-w-[112px] px-3 text-xs font-bold">
            2026 Frames
          </Win95Button>
          <Win95Button onClick={onAbout} className="h-8 min-w-[140px] px-3 text-xs font-bold">
            About This Project
          </Win95Button>
          <Win95Button onClick={onArchive} className="h-8 min-w-[120px] px-3 text-xs font-bold">
            Archived Media
          </Win95Button>
          <Win95Button onClick={onDonate} className="h-8 min-w-[92px] px-3 text-xs font-bold">
            Donate
          </Win95Button>
          <Win95Button onClick={onInspiration} className="h-8 min-w-[112px] px-3 text-xs font-bold">
            Inspiration
          </Win95Button>
        </nav>
      </header>

      {/* The path fills the whole desktop and runs behind the header. */}
      <div className="absolute inset-0">
        <PolaroidPath frames={frames} onEveryYear={onEveryYear} />
      </div>
    </section>
  )
}
