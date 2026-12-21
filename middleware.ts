import { NextResponse, type NextRequest } from "next/server"

// upload.thedailypolaroid.com/<key> is the phone upload page. Everything else
// on that host (the API, scripts, icons) is served as normal.
export function middleware(req: NextRequest) {
  const host = req.headers.get("host") ?? ""
  if (!host.startsWith("upload.")) return NextResponse.next()

  const { pathname } = req.nextUrl
  const passThrough = /^\/(api|_next|upload)(\/|$)/.test(pathname) || /\.[a-z0-9]+$/i.test(pathname)
  if (passThrough) return NextResponse.next()

  const url = req.nextUrl.clone()
  url.pathname = `/upload${pathname === "/" ? "/missing" : pathname}`
  return NextResponse.rewrite(url)
}

export const config = { matcher: "/((?!_next/static|_next/image|favicon.ico).*)" }
