# Setup — The Daily Polaroid Project

Next.js (App Router) + TypeScript + Tailwind v4. To import into v0: **+ →
Upload from computer**, then select the zip.

## What needs configuring once

Photos are stored in **Vercel Blob** — real shared storage — so every visitor
sees the same photos on any device. Two one-time steps:

### 1. Connect a Blob store

In your v0/Vercel project: **Storage → Create Database → Blob → Create**, and
connect it to this project.

This adds a `BLOB_READ_WRITE_TOKEN` environment variable automatically. You
don't need to touch it — the code already reads it.

### 2. Set your upload password

The login (taskbar clock, username `POLAROID`) checks its password against a
server-side secret, rather than one hard-coded in the site's code where anyone
could read it in their browser's dev tools.

Add an environment variable named **`UPLOAD_PASSWORD`** set to whatever you
want your password to be. In v0: **Project Settings → Environment Variables**.

Until both are set, the site still loads and shows the seeded photos — it just
can't accept uploads yet, and says so plainly instead of failing silently.

## Frame dates

Every frame is dated by the day the photo was **taken**. When you upload, a
"Date This Frame" box asks for that day and suggests the day after the newest
frame. (Uploads used to be stamped with the upload date, which put frames a
day late when they went up the next morning.)

To re-number existing frames one per day from the start date, use
`scripts/redate-photos.mjs`. It only prints its plan unless you pass `--apply`:

```
node scripts/redate-photos.mjs --plan-from https://www.thedailypolaroid.com/api/photos
vercel env pull .env.local
node --env-file=.env.local scripts/redate-photos.mjs           # dry run on Blob storage
node --env-file=.env.local scripts/redate-photos.mjs --apply   # make the changes
```

## Adding a specific day's photo directly

To bake a photo into the site instead of uploading it through the login: drop
the image in `public/seed/` and add a row to `lib/seed-photos.ts` with its
date. Any date that also has a real upload will use the upload.

## Notes for working in v0

- **Don't re-add `X-Frame-Options` to `next.config.mjs`.** It blocks the site
  from rendering inside an iframe, which is how v0 and Vercel show previews —
  adding it back makes the preview pane go blank.
- **Avoid `window.alert` / `window.confirm`.** v0's preview runs in a sandboxed
  iframe where native dialogs are silently ignored. This project uses the
  in-app `MessageWindow` component instead — reuse it for new prompts.
- **The Win95 styling lives in `app/globals.css`** (`.bevel`, `.sunk`,
  `.groove`, `.font-w95fa`, the `spool` animation). If v0 regenerates
  `globals.css`, make sure those survive or the look breaks.
- This project doesn't use shadcn/ui. If you have v0 add a shadcn component,
  it will scaffold that setup itself.

## Local development

```
npm install
npm run dev
```

For local uploads, create `.env.local` (see `.env.example`) with your
`UPLOAD_PASSWORD`, and run `vercel env pull` for `BLOB_READ_WRITE_TOKEN`.

## Hosting elsewhere?

Storage uses `@vercel/blob`, which needs a Vercel Blob store. To host
elsewhere, the storage layer in `app/api/photos/route.ts` would need swapping
for another provider (S3, Supabase Storage, etc.).

## Launching the redesign

Do these in order, once:

1. **Deploy** this branch to Vercel (the Blob store and `UPLOAD_PASSWORD` stay as they are).
2. **Fix the dates** (every frame from Aug 15 on is one day late). From a checkout with the Blob token:
   ```bash
   BLOB_READ_WRITE_TOKEN=... node scripts/redate-photos.mjs           # dry run: read the plan
   BLOB_READ_WRITE_TOKEN=... node scripts/redate-photos.mjs --apply   # Day 1 = Aug 12, Day 44 = Sep 24
   ```
3. **Fix the frames**: on the live site, log on (taskbar clock), open the Reel window and press
   **Fix All Frames**. Each photo is cropped to the picture and white-balanced from its border;
   the raw originals are kept under `originals/` in Blob storage.
4. **Archived Media**: log on, open Archived Media, press **Add to Archive** and pick photos
   (several at once is fine). They get the same cleanup.

## Phone upload link (not finished)

`/upload/<UPLOAD_KEY>` is a private one-tap upload page for a phone's home screen. It only works
once an `UPLOAD_KEY` (24+ characters, e.g. `openssl rand -hex 24`) is set in Vercel. It hasn't been
tested end to end yet.

## Phone upload address

`upload.thedailypolaroid.com/<UPLOAD_KEY>` opens the private upload page
(also reachable at `thedailypolaroid.com/upload/<UPLOAD_KEY>`).

1. Vercel → project → Settings → Environment Variables: add `UPLOAD_KEY`
   (24+ random characters), then redeploy.
2. Vercel → project → Settings → Domains: add `upload.thedailypolaroid.com`.
3. Namecheap → Advanced DNS: add a CNAME record, host `upload`,
   value `cname.vercel-dns.com`.
4. On the phone, open the link in Safari → Share → Add to Home Screen.
