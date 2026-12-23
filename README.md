# SK QR Menu

Multi-restaurant digital QR menu platform by **S K Digital – Mahi Creation**.
Restaurants get a permanent menu link (`https://menu.sanjusk.in/<restaurant-slug>`) and printable QR codes.
Owners update prices, dishes and photos at any time; the QR code never changes.

> This repository was previously a WhatsApp web app. That code is preserved, unchanged, on the
> `backup/whatsapp-web-clone-legacy` branch. Git history was not rewritten.

## Stack

Next.js 16 (App Router, TypeScript), Tailwind CSS v4, shadcn-style UI components, MongoDB (official driver),
Zod, Lucide icons, Recharts, `qrcode` + `sharp` + `pdf-lib` for QR exports, ExcelJS for import/export,
Cloudinary for images (MongoDB fallback in development), Vitest + Playwright for tests. One full-stack app on Vercel.

## Roles

| Role | Access |
| --- | --- |
| `SUPER_ADMIN` | S K Digital. Every restaurant, subscription, plan, user, analytics and setting. Can open any restaurant's dashboard ("view as"). |
| `RESTAURANT_OWNER` | Only their own restaurant. |
| `RESTAURANT_STAFF` | Only their own restaurant, limited to the permissions the owner grants (e.g. only sold-out toggles). |
| Public customer | Public menu, no login. Can send an order on WhatsApp if the restaurant has switched ordering on. No online payment. |

Restaurant owners and staff sign in with their **WhatsApp number and password** (10-digit Indian numbers get `+91`
automatically; `+91 98765 43210`, `09876543210` and `919876543210` are the same login). The super admin signs in with email.
Invites and password links are shared with a "Send on WhatsApp" button (and also emailed if an email is on file).
"Forgot password" for a WhatsApp login tells staff to ask their owner and owners to contact S K Digital, who can
generate a new single-use password link from the restaurant's page.

Every tenant record carries `restaurantId`. The server always takes the restaurant from the session, never from the request.
A request for another restaurant's record returns 404.

## Local development

Requirements: Node.js 20.9+ and a MongoDB instance (local Docker is fine: `docker run -d -p 27017:27017 mongo:7`).

```bash
npm install
```

```bash
cp .env.example .env.local
```

Edit `.env.local`: set `MONGODB_URI=mongodb://127.0.0.1:27017`, `MONGODB_DB=skqrmenu_dev`, a long random `AUTH_SECRET`,
`APP_URL=http://localhost:3000`, `AUTH_URL=http://localhost:3000`.

```bash
npm run db:indexes
```

```bash
npm run dev
```

### Create the first super admin (no default credentials exist)

Use one of these:

1. **CLI (recommended):** `npm run admin:create` prompts for name, email and password. It refuses if a super admin already exists.
2. **One-time web setup:** set a random `SETUP_TOKEN` (16+ characters), open `/setup`, enter the token and create the account.
   The page returns 404 once a super admin exists. Remove `SETUP_TOKEN` afterwards.

## WhatsApp ordering (optional, per restaurant)

Off by default. The owner turns it on in **Dashboard → WhatsApp Ordering** and sets the receiving WhatsApp number,
minimum order and a note. Guests add dishes (and variants) to a cart on the public menu, enter their room no., table no.
or name (plus optional instructions), and the app opens WhatsApp with the order already typed.
Nothing is paid online and orders are not stored on the server; only an anonymous "order sent" count appears in analytics.
Staff cannot change the setting unless they have the profile permission.

## Mobile-first UI

The public menu, cart, login and both dashboards are designed for phones first: bottom tab bar with a "More" sheet,
44 px touch targets, 16 px inputs (no iOS zoom), dialogs that open as bottom sheets, and tables that turn into cards.
Automated tests check every dashboard and admin page on a phone for sideways scrolling.

### Demo data (testing only)

`npm run seed:demo` creates two demo restaurants ("Spice Garden Family Restaurant" and "Cafe Mahi") with owners and menus,
and prints the owner WhatsApp logins (+91 90000 00001 / 00002) and generated passwords once. `npm run demo:remove` deletes only records flagged `isDemo`.
The super admin can do the same from **Settings → Demo data**.

## Bulk menu import / export

**Menu Management → Import / export menu** has three buttons: **Import Menu**, **Download Sample Template** (Excel, CSV or JSON)
and **Export Menu** (Excel, CSV or JSON). The super admin has the same tools on each restaurant's page (**Menu import** tab).

- **Files:** `.xlsx`, `.xls` (Excel 97–2003), `.csv`, `.json`, up to 10 MB and 5,000 dishes. Several JSON files can be uploaded
  together (for example `categories.json` + `menuItems.json`, including MongoDB Extended JSON); IDs are re-mapped and any
  `restaurantId` in a file is ignored. The file type is checked from its bytes; Excel files are checked for zip bombs, macros and
  encryption before they are opened, and formulas are never run (only their saved values are read). Files over 512 KB are
  gzip-compressed in the browser to stay under Vercel's request size limit.
- **Columns:** Category\*, Subcategory, Item Name\*, Description, Price\*, Discount Price, Food Type, Variant Name, Variant Price,
  Image URL, Dietary Tags, Allergens, Spice Level, Bestseller, Chef Special, Today's Special, Available, Active, Sort Order,
  Hindi Name, Marathi Name. Names are matched loosely (e.g. "Dish", "Rate", "Veg/Non-Veg") and can be re-mapped by hand.
  Prices like `₹1,250`, `Rs. 60` or `60/-` are understood. Rows with the same category + subcategory + name and a Variant Name
  become one dish with variants. Half / Full price columns become Half / Full variants.
- **Wizard:** Upload → Map columns → Preview & validate (editable table, search and filters, error report) → Confirm & import.
- **Modes:** Add new only (default), Update existing (only the columns in the file change), Add and update, Replace entire menu
  (owner only; you type the restaurant name; a backup is saved first; dishes not in the file are soft-deleted).
- **Safety:** nothing is saved before step 4. Each import has a key so a retried request is never saved twice. Atlas runs the import
  in a transaction; without transactions a failed import is marked failed and can be undone. **Import history** keeps the file name,
  date, user, mode and counts, with an error report, the backup (Replace) and **Undo**. Undo removes what the import added and puts
  back what it changed or removed, but keeps anything edited after the import.
- **Dish photos (Image URL column):** each cell can hold
  - an **https link** to a photo (Google Drive and Dropbox share links work when shared with "Anyone with the link"). After the
    import, the server downloads it (https only, public addresses only – checked again on every redirect, 15 s timeout, 5 MB
    limit), re-encodes it and stores it like a normal upload;
  - a **photo file name** such as `aloo-poha.jpg`: choose those JPG/PNG/WebP files, or one `.zip` of them, together with the
    menu file (or later in step 3). Names match without regard to case or extension (`aloo-poha.png` fits `aloo-poha.jpg`).
    Zips are opened in the browser (folders inside are ignored; at most 1 GB per zip, 25 MB per photo). Large photos are
    scaled down in the browser before upload;
  - a photo already stored by SK QR Menu (as in an export), which is linked as it is.

  Photos are saved right after the dishes, with a progress bar. Photos that can't be saved are listed in the import report, and
  Import history has **Finish photos** / **Add photos or zip** to complete them later. Undo also puts back a dish's previous photo.
- In **Add new dishes only** mode, photos for dishes already on the menu are skipped; the preview warns about this and offers
  to switch to **Update existing dishes** or **Add and update**.

API (restaurant: `/api/dashboard/import/…`, super admin: `/api/admin/restaurants/{id}/import/…`): `POST parse`, `POST preview`,
`POST commit`, `GET progress?key=`, `GET template?format=`, `GET history`, `GET history/{importId}`, `GET history/{importId}/errors`,
`GET history/{importId}/backup`, `POST history/{importId}/undo`, `POST history/{importId}/photos`. Export: `GET /api/dashboard/export/menu?format=` and
`GET /api/admin/restaurants/{id}/export?format=`. New collections: `menuImports`, `menuImportBackups` (indexes are created on start);
menu documents get an optional `importId`. No new environment variables.

## Editing dishes from the menu (owner mode)

When the restaurant owner, or staff with the menu permission, is signed in and opens their own public menu, an
**Owner mode** bar appears and tapping a dish opens the dish editor (name, price, variants/options, photo, category,
subcategory, tags, availability). Saving updates the menu straight away. **View as guest** switches back to the normal
menu. Everyone else (guests, other restaurants) sees the normal menu. `GET /api/dashboard/menu-access?slug=` decides this
on the server from the session; edits use the usual `PATCH /api/dashboard/items/{id}` with its permission checks.

In owner mode an **Add dish** button (in the bar) and an **Add dish to …** button at the end of every category and
subcategory open the same editor for a new dish, with the category and subcategory already chosen (`POST /api/dashboard/items`).
An **Edit** button next to every category and subcategory title (for users with the category permission) opens a
category editor: name, description, photo, translations and "Visible on menu" (`PATCH /api/dashboard/categories/{id}`,
`PATCH /api/dashboard/subcategories/{id}`). Hidden categories are listed under **Hidden categories** in owner mode.
The eye button hides a dish from guests; hidden dishes are listed under **Hidden dishes** (only in owner mode), where
tapping one and the eye button again shows it on the menu. The bin button in the dish editor deletes a dish after a "Delete … from your menu?" confirmation (`DELETE /api/dashboard/items/{id}`).

## Photo library (shared dish photos)

S K Digital admins manage one photo library for all restaurants at **Admin → Photo library**:

- **Add photos from a restaurant** copies that restaurant's dish photos into the library, named after the dishes (the
  photo files are shared, not duplicated). **Upload photos or zip** adds photos named after dishes (`paneer-tikka.jpg`).
- Photos are matched by dish name, ignoring case, spaces and punctuation (`Paneer Tikka` = `paneer-tikka.jpg`).
- Restaurants pick library photos with **Choose from photo library** when editing a dish or category.
- Menu imports fill dishes that have **no photo** from the library (preview shows how many; it can be switched off), and a
  photo file named in the sheet but not chosen is taken from the library when it has one. Existing photos are never replaced.
- Removing a photo from the library does not remove it from dishes that use it.

API: `GET/POST /api/admin/photo-library`, `PATCH/DELETE /api/admin/photo-library/{id}` (super admin);
`GET /api/dashboard/photo-library?q=` (restaurants, read only).

## Images on phones

Uploaded photos are re-encoded to WebP and stored at most 800 px (dishes), 600 px (categories), 1400 px (covers) and
400 px (logos). The menu asks for the size it shows: `/api/media/{id}?w=320` returns a resized copy (allowed widths in
`MEDIA_WIDTHS`), cached by the browser and CDN for a year; Cloudinary images use `f_auto,q_auto,w_…`.

## Public menu layout (phone)

**Premium look.** The photo layouts (Cards, Dark, Traditional) all use one premium style: navy `#1A2235`, warm cream
`#F6F1E9` and gold `#C8A25F`, serif headings (Playfair Display) and Inter for body text. The colours and fonts set in
Appearance apply only to the Classic and Minimal list layouts.


- Top bar: logo, restaurant name, WhatsApp button and a ⋮ menu (About & hours, Call, Directions, Language).
- Full-width search, then round category pictures (the category image, or its first dish photo). The search and
  categories stay at the top while scrolling; the pictures shrink to category names with an underline on the current one.
- Dish details and the order are full-screen pages with a back arrow (the phone's Back button closes them too).
- Dishes show as a two-column card grid: photo box 5:4 (photos are cropped to fit, not changed) with a round + button
  in its bottom-left corner that turns into − n + once added. The logo sits inside the top bar.
- Order form (WhatsApp ordering) has two fields: **Room no. / Table no. / Name** (filled in from a table QR code) and
  **Instructions / Notes**.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm test` | Unit tests (Vitest): QR decoding at all print sizes, subscription logic, validation, Excel parsing |
| `npm run test:e2e` | End-to-end tests (Playwright) against a production build and a throwaway `skqrmenu_e2e` database on local MongoDB. Run `npm run build` first. |
| `npm run db:indexes` | Create collections, validators and indexes |
| `npm run admin:create` | Create the first super admin |
| `npm run seed:demo` / `demo:remove` | Demo data |

## Deploying to Vercel (menu.sanjusk.in)

1. **MongoDB Atlas:** in the existing cluster, create a **new database user** with `readWrite` on the `skqrmenu` database only.
   Do not reuse credentials from other apps. The app only touches one database: `MONGODB_DB`, or if that is not set, the database named at the end of `MONGODB_URI` (e.g. `...mongodb.net/MenuQR`).
   Allow Vercel to connect: Network Access → `0.0.0.0/0`, or Atlas' Vercel integration.
2. **Vercel:** New Project → import `mesanjusk/WhatsappQR` → framework Next.js (defaults). Add these environment variables (Production):
   - `MONGODB_URI`: the new user's connection string
   - `MONGODB_DB`: optional if `MONGODB_URI` ends with the database name (e.g. `/MenuQR`); otherwise e.g. `skqrmenu`
   - `AUTH_SECRET`: output of `openssl rand -base64 48`
   - `APP_URL` and `AUTH_URL`: `https://menu.sanjusk.in`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER=skqrmenu`
   - `SETUP_TOKEN`: random, temporary (remove after creating the admin)
   - Optional: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
3. Deploy. Check `https://<project>.vercel.app/api/health` returns `{"status":"ok","database":"connected"}`.
4. Indexes are created automatically on first connection. You can also run `npm run db:indexes` locally with the production variables.
5. Create the super admin through `/setup` with the `SETUP_TOKEN`, then remove `SETUP_TOKEN` from Vercel and redeploy.
6. **Domain:** Vercel → Project → Settings → Domains → add `menu.sanjusk.in`. At the DNS provider for `sanjusk.in`, add
   `CNAME menu → cname.vercel-dns.com` (or the exact record Vercel shows). HTTPS is issued automatically.
7. Because QR codes contain `APP_URL`, print QR codes only after the domain is live.

## Security notes

- Passwords: bcrypt (12 rounds). Sessions: random tokens stored as SHA-256 hashes, httpOnly + SameSite=Lax + Secure cookies, revoked on password change.
- Invitation and reset links are single-use, hashed and time-limited (7 days / 60 minutes).
- Mutating API requests require a same-origin `Origin` header. Login, setup, reset, upload and tracking are rate limited.
- Uploads: images only (JPEG/PNG/WebP detected from file bytes, not the extension), 5 MB max, re-encoded with sharp (strips EXIF and embedded payloads). SVG is rejected.
- Analytics store no IP address or personal data. The estimated unique-visitor count uses a daily-rotating HMAC. Bots, link previews, prefetches and logged-in staff are excluded.
- Audit log of admin and owner actions. Restaurants are soft-deleted (archive). Permanent deletion requires typing the slug.
- `npm audit` reports issues in ExcelJS's transitive dependencies (`unzipper`, `archiver`, `glob`, `uuid`). The app only reads uploaded workbooks in memory (`xlsx.load` with JSZip) and never extracts to disk, so the zip-slip issue is not reachable. Upgrade ExcelJS when a fixed release is available.

## Project layout

```
src/app/[restaurantSlug]   public menu
src/app/admin              super admin dashboard
src/app/dashboard          restaurant dashboard
src/app/api                API routes (auth, admin, dashboard, track, media, health)
src/lib                    database, auth, validation, QR, analytics, import/export, subscriptions
src/components             UI kit, app shell, menu renderer, dashboard widgets
scripts/                   CLI scripts
tests/unit, tests/e2e      Vitest and Playwright tests
```
