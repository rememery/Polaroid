import { timingSafeEqual } from "node:crypto"

// Server-side check for anything that writes. Accepts either:
//  - UPLOAD_PASSWORD: the password typed into the taskbar Log On window, or
//  - UPLOAD_KEY: the long secret inside the private phone upload link
//    (/upload/<key>). Change UPLOAD_KEY to revoke an old link.
// Clients send either one in the same "password" field.

function same(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Returns null when allowed, or an error message. */
export function authorize(secret: unknown): string | null {
  const password = process.env.UPLOAD_PASSWORD
  const key = process.env.UPLOAD_KEY
  if (!password && !key) return "Server not configured: set UPLOAD_PASSWORD (and UPLOAD_KEY for the phone link)."
  if (typeof secret !== "string" || !secret) return "Incorrect password."
  if (password && same(secret, password)) return null
  if (key && key.length >= 24 && same(secret, key)) return null
  return "Incorrect password."
}

export const authStatus = (err: string) => (err.startsWith("Server") ? 500 : 401)
