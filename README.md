<div align="center">

# 🧪 LabDrop
### Instant, Zero-Login Laboratory File Transfer Vault & Live Code Playground

[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://reactjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Storage_%2B_Realtime-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Deploy_on-Vercel-black?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

<br />

**LabDrop** lets students and researchers transfer Jupyter Notebooks (`.ipynb`), Python (`.py`), Java (`.java`), C/C++, and lab files between shared/untrusted college lab computers and personal devices **without logging into personal email, Google Drive, or GitHub**—and includes a **live real-time Playground** for group chat and code sharing.

</div>

---

## ✨ Core Modes & Features

### 1. 📤 Upload (Lab) & 📥 Retrieve (Hostel)
* **Zero-Login Safety:** Drop files from public lab workstations using only a 6-digit PIN—no personal OAuth or cloud sign-in required.
* **Anti-Autofill PIN Masking:** Custom numeric masking (`-webkit-text-security`) with `data-lpignore`, `data-1p-ignore`, and `autoComplete="off"` prevents Chrome, 1Password, and Bitwarden from prompting or caching credentials on shared PCs.
* **Lab Notes & Comments:** Attach experiment notes or task descriptions during upload.
* **Liquid-Glass UI:** Full-viewport looping video background with poster fallback, top gradient fade, and frosted glass card (`backdrop-blur`).

### 2. ⚡ Live Playground (`/playground`)
* **Real-Time Group Chat & Code Sharing:** Powered by **Supabase Realtime** (Broadcast + Presence) with zero page reloads.
* **Live Online Users Panel:** See everyone currently active in the Playground in real time.
* **Dedicated Code Mode:** Switch between Chat and Code with language selection (`Python`, `Java`, `C++`, `JavaScript`, `TypeScript`, `JSON`, `SQL`, `Plain Text`), formatted dark monospace blocks, and one-click **Copy**.
* **Ephemeral & Frictionless:** Join with just a display name; messages stay live-only in memory for active participants.

### 3. 🛡️ Owner Dashboard (`/dashboard`)
* **Password-Gated on Every Visit:** Protected by a salted `scrypt` password check (`crypto.timingSafeEqual`) that prompts on every visit and never persists credentials in browser storage.
* **Audit & Manage:** View all uploaded files, uploader names, notes, exact/relative timestamps, search/filter logs, download files, or permanently delete old entries.

---

## 🔐 Security & Storage Architecture

* **HMAC-SHA256 PIN Hashing:** 6-digit PINs are keyed-hashed on the server (`USERS_ENCRYPTION_KEY`) before storing or querying—plaintext PINs are never returned by the API.
* **AES-256-GCM Encrypted User Directory:** Known lab user mappings are encrypted at rest on the backend and completely removed from the client JavaScript bundle.
* **Authorized Downloads & Deletes:** `GET /api/download/:fileKey` verifies either a matching 6-digit PIN or the dashboard password; `DELETE /api/files/:fileKey` requires the dashboard password.
* **Supabase Postgres + Storage:** File blobs live in Supabase Storage (`lab-notebooks` bucket) while metadata is indexed in `public.files_metadata` with **Row Level Security (RLS)** enabled (accessible only via `SUPABASE_SERVICE_ROLE_KEY`), with an automatic `.meta.json` fallback if the table migration has not been run yet.

---

## 🗂️ Project Structure

```text
LabDrop/
├── api/
│   └── index.ts                      # Express API + Vercel serverless entry point
├── server/
│   ├── app.ts                        # Local server app export
│   └── index.ts                      # Local Express server (port 3001)
├── src/
│   ├── components/
│   │   ├── Hero.tsx                  # Mode-aware hero headline & subtitle
│   │   ├── LiquidGlassCard.tsx       # Upload (Lab) & Retrieve (Hostel) card
│   │   ├── Navbar.tsx                # Navigation tabs & mode switcher
│   │   └── PlaygroundCard.tsx        # Live Realtime chat, code sharing & presence
│   ├── pages/
│   │   └── Dashboard.tsx             # Password-protected owner audit dashboard
│   ├── App.tsx                       # Routes (/, /playground, /dashboard)
│   └── types.ts                      # Shared TypeScript interfaces
├── supabase/
│   └── migrations/
│       └── 001_create_files_metadata.sql
├── .github/workflows/
│   └── keep-alive.yml                # 3-day cron to keep Supabase free tier active
└── vercel.json                       # Vercel SPA + /api rewrite rules
```

---

## 🚀 Quick Start

### 1. Clone & Install
```bash
git clone https://github.com/Pratyush-Panda-2006/LabDrop.git
cd LabDrop
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```

| Variable | Required | Description |
|---|---|---|
| `SUPABASE_URL` | Yes | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase Service Role key (used by backend to bypass RLS) |
| `SUPABASE_BUCKET` | No | Storage bucket name (defaults to `lab-notebooks`) |
| `USERS_ENCRYPTION_KEY` | Yes | 64-char hex key (32 bytes) for AES-256-GCM & HMAC-SHA256 |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public Supabase URL for Playground Realtime client |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Public/anon Supabase key for Playground Realtime client |
| `DASHBOARD_PASSWORD` | No | Optional plaintext override for `/dashboard` password |
| `PORT` | No | Local API server port (defaults to `3001`) |

### 3. Run the Supabase SQL Migration
Execute `supabase/migrations/001_create_files_metadata.sql` in your **Supabase Dashboard → SQL Editor** to create the `files_metadata` table and indexes.

### 4. Start Development Server
```bash
npm run dev
```
Runs the Express API (`http://localhost:3001`) and Vite frontend (`http://localhost:5173`) concurrently.

---

## 🛠️ API Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/upload` | 6-digit PIN | Uploads file to Supabase Storage & saves metadata |
| `GET` | `/api/files` | 6-digit PIN or Dashboard Password | Lists files for a PIN (or all files for `/dashboard`) |
| `GET` | `/api/download/:fileKey` | Matching PIN or Dashboard Password | Downloads file from Supabase Storage |
| `DELETE` | `/api/files/:fileKey` | Dashboard Password | Deletes file & metadata from Supabase |
| `POST` | `/api/dashboard/auth` | Dashboard Password | Verifies owner dashboard password |
| `GET` | `/api/health` | Public | Health check & Supabase connection status |

---

## ☁️ Deployment on Vercel

1. Push your repository to GitHub.
2. Import the project into **[Vercel](https://vercel.com/)**.
3. Add the environment variables from the table above under **Project Settings → Environment Variables** (for Production & Preview).
4. Deploy — `vercel.json` automatically routes `/api/*` to the Express serverless function and `/*` to the Vite SPA.
5. *(Optional)* Add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `APP_URL` as GitHub repository secrets to enable `.github/workflows/keep-alive.yml`.

---

## 📄 License
This project is licensed under the MIT License.
