import type { Metadata, Viewport } from "next"

// The private phone upload page (also at upload.thedailypolaroid.com/<key>). Never indexed; saved to the home screen it
// opens full-screen like an app.
export const metadata: Metadata = {
  title: "Polaroid Upload",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Polaroid", statusBarStyle: "black-translucent" },
  icons: { apple: "/upload-icon.png", icon: "/logo.png" },
}

export const viewport: Viewport = { themeColor: "#0a1180", width: "device-width", initialScale: 1, viewportFit: "cover" }

export default function UploadLayout({ children }: { children: React.ReactNode }) {
  return children
}
