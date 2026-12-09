# LabDrop Security & Architecture Hardening Log

**Date:** 2026-12-09  
**Timezone:** +05:30 (IST)

---

## Timeline of Changes

### 19:25:37 — 1. Environment & Dependency Setup
- Installed npm dependencies in `e:\Projects\LabDrop\LabDrop` (`npm install`).
- Generated a 32-byte `USERS_ENCRYPTION_KEY` in `.env` and documented `USERS_ENCRYPTION_KEY` and `DASHBOARD_PASSWORD` in `.env.example`.

### 19:27:00 — 2. Supabase Postgres Metadata Table Migration
- Created `supabase/migrations/001_create_files_metadata.sql` defining `public.files_metadata` (`file_key`, `name`, `size`, `pin_hash`, `uploader_name`, `comment`, `created_at`, `updated_at`) with indexes on `pin_hash` and `created_at DESC`, plus Row Level Security (RLS) enabled so only the backend `service_role` key can access it.

### 19:28:15 — 3. Encrypted Users & Hashed Dashboard Password
- Removed the plaintext `KNOWN_PIN_USERS` map from the frontend (`src/components/LiquidGlassCard.tsx`) so no user names or PINs are shipped in the client JavaScript bundle.
- Replaced the plaintext `KNOWN_USERS` map in `api/index.ts` with `ENCRYPTED_USERS`:
  - Every 6-digit PIN is keyed-hashed with **HMAC-SHA256** (`USERS_ENCRYPTION_KEY`).
  - Every uploader's name is encrypted with **AES-256-GCM** (`iv:authTag:ciphertext`).
- Hashed the `/dashboard` password using salted **scrypt** (`scrypt:<salt>:<hash>`) in `api/index.ts` (`DEFAULT_DASHBOARD_PASSWORD_HASH`) and verified with `crypto.timingSafeEqual` — no plaintext password is stored in source code.

### 19:29:10 — 4. Backend API Hardening (`api/index.ts`)
- **`POST /api/dashboard/auth`**: Added endpoint to verify the dashboard password.
- **`GET /api/files`**:
  - Dashboard mode (`dashboard=true`, `all=true`, or omitted `pin`) now requires a valid `x-dashboard-password` header (returns `401` otherwise).
  - Retrieve mode hashes the 6-digit PIN (`hashPin(pin)`) and queries `files_metadata` by `pin_hash` (with awaited `.meta.json` fallback if the table has not been created yet).
  - Removed `pin` from API responses and removed the unsafe fallback that defaulted missing metadata to `Pratyush Panda` / `141106`.
- **`POST /api/upload`**:
  - Stores `pin_hash` instead of plaintext `pin`.
  - Persists metadata in `files_metadata` (and awaits `.meta.json` if falling back).
- **`GET /api/download/:fileKey`**:
  - Requires either a valid `x-dashboard-password` header OR a 6-digit `pin` (`x-vault-pin` / `?pin=`) whose `pin_hash` matches the file's owner (returns `403` otherwise).
- **`DELETE /api/files/:fileKey`**:
  - Protected by `x-dashboard-password` verification (returns `401` otherwise) and deletes both the `files_metadata` row and the Supabase Storage object(s).

### 19:29:50 — 5. Dashboard Password Gate UI & Frontend Cleanup
- Updated `src/pages/Dashboard.tsx`:
  - `/dashboard` now renders an **Owner Authentication Required** password gate on every visit/mount (password is kept in React memory only and never saved to `localStorage` or `sessionStorage`).
  - Passes `x-dashboard-password` on file listing, download, and delete requests.
- Updated `src/components/LiquidGlassCard.tsx`:
  - Removed hardcoded `KNOWN_PIN_USERS` and passes `x-vault-pin` on file downloads.
- Updated `tailwind.config.js`:
  - Added the `fadeIn` keyframe and `animate-fade-in` utility class.

### 19:30:48 — 6. Verification
- Ran `npm run build` (`tsc && vite build`): passed with 0 errors (`dist/assets/index-Btf141OS.js`).
- Ran API authorization verification against `api/index.ts`:
  - `GET /api/files?dashboard=true` without password → `401`
  - `POST /api/dashboard/auth` with wrong password → `401`
  - `POST /api/dashboard/auth` with valid password → `200`
  - `DELETE /api/files/dummy-key` without password → `401`
  - `GET /api/download/dummy-key` without PIN or password → `403`

---

## Deployment Checklist
1. Run `supabase/migrations/001_create_files_metadata.sql` in your **Supabase SQL Editor** to activate the `files_metadata` table.
2. Add `USERS_ENCRYPTION_KEY` (from your local `.env`) to your **Vercel Project Settings → Environment Variables** so encrypted user name resolution works in production.
