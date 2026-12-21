import type { Metadata } from "next"

// The private phone upload page. Never indexed; saved to the home screen it
// opens full-screen like an app.
export const metadata: Metadata = {
  title: "Polaroid Upload",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Polaroid", statusBarStyle: "black-translucent" },
  icons: { apple: "/logo.png", icon: "/logo.png" },
}

export default function UploadLayout({ children }: { children: React.ReactNode }) {
  return children
}
