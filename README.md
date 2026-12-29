# Splitz (Lunch Money)

A mobile-first shared-expense splitter for trips, roommates, and group outings — built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **Firebase Auth**, and **PostgreSQL via Drizzle ORM**.

## Features

- Google Sign-In powered by Firebase Auth (verified server-side with `firebase-admin`)
- Create trips/groups, invite friends via shareable link or QR code
- Log expenses, track splits, balances, and settlements in PostgreSQL
- Dark and light theme support

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS v4, `lucide-react`, `motion`
- **Auth:** Firebase Auth (client) + `firebase-admin` (server)
- **Database:** PostgreSQL with Drizzle ORM & Drizzle Kit migrations
- **Testing:** Vitest

## Local Setup

### 1. Prerequisites

- Node.js 20+
- npm
- A PostgreSQL database (local Postgres, [Neon](https://neon.tech), [Supabase](https://supabase.com), or [Railway](https://railway.app))
- A [Firebase](https://console.firebase.google.com) project with **Authentication -> Google** enabled

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your values:

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Option A | Single PostgreSQL connection string (recommended for Neon/Supabase/Railway). SSL is enabled automatically for non-localhost hosts or when `sslmode=require`. |
| `DATABASE_SSL` | Optional | Set to `true` or `false` to override automatic SSL detection. |
| `SQL_HOST` | Option B | Local Postgres host (used when `DATABASE_URL` is not set). |
| `SQL_USER` | Option B | Local Postgres user for the app. |
| `SQL_PASSWORD` | Option B | Local Postgres password for the app. |
| `SQL_DB_NAME` | Option B | Local Postgres database name. |
| `SQL_ADMIN_USER` | Optional | Admin user for Drizzle Kit (defaults to `SQL_USER`). |
| `SQL_ADMIN_PASSWORD` | Optional | Admin password for Drizzle Kit (defaults to `SQL_PASSWORD`). |
| `APP_URL` | Yes | Base URL of the app (e.g. `http://localhost:3000` or your production URL). Used for invite links and QR codes. |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Yes | Firebase web app API key. |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Yes | Firebase auth domain (`<project>.firebaseapp.com`). |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Yes | Firebase project ID. |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Yes | Firebase storage bucket. |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Yes | Firebase messaging sender ID. |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Yes | Firebase web app ID. |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | Optional | Firebase Analytics measurement ID. |
| `FIREBASE_PROJECT_ID` | Yes | Service account project ID (server-only). |
| `FIREBASE_CLIENT_EMAIL` | Yes | Service account client email (server-only). |
| `FIREBASE_PRIVATE_KEY` | Yes | Service account private key on one line with `\n` for newlines (server-only). |

> **Never commit `.env`, `.env.local`, or Firebase service-account JSON key files.**

### 4. Run database migrations

```bash
npm run db:migrate
```

Other helpful database commands:

- `npm run db:generate` — generate a new SQL migration from `src/db/schema.ts`
- `npm run db:studio` — open Drizzle Studio to inspect your tables

### 5. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the app for production |
| `npm run start` | Run the production build locally |
| `npm run lint` | Run ESLint |
| `npm test` | Run Vitest unit tests once |
| `npm run db:generate` | Generate Drizzle SQL migrations into `drizzle/` |
| `npm run db:migrate` | Apply pending migrations to the database |
| `npm run db:studio` | Launch Drizzle Studio |

## Deploying (Vercel + Neon or Railway)

1. **Create a Postgres database** on [Neon](https://neon.tech) or [Railway](https://railway.app) and copy its connection string (`DATABASE_URL`).
2. **Apply migrations** to your production database:
   ```bash
   DATABASE_URL="postgresql://..." npm run db:migrate
   ```
3. **Import the repo in Vercel** and set all environment variables from the table above (`DATABASE_URL`, `APP_URL`, `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`).
   - Make sure `FIREBASE_PRIVATE_KEY` keeps `\n` escapes (or paste the multiline key cleanly in Vercel's env editor).
4. **Authorize your domain in Firebase**: In Firebase Console -> **Authentication -> Settings -> Authorized domains**, add your Vercel deployment domain.
5. **Deploy.**
