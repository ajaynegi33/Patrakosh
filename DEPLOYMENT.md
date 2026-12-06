# Patrakosh — Production Deployment & Real-Phone QA Guide

Stage 1 (Indian Motor Vehicle Insurance) runs cleanly on **Vercel Free Tier** (Next.js 100% static routes) + a **low-RAM Go container** (<40 MB idle RAM) + **Cloud PostgreSQL** + **Cloudflare R2** (10 GB free, ₹0 egress).

---

## 1. Cloud PostgreSQL Setup
1. Provision a PostgreSQL 15+ database (Neon, Supabase, Render, or Aiven) in an India/Singapore region (Mumbai / Singapore).
2. Copy the connection string with `?sslmode=require`.
3. Add `DATABASE_URL` locally via hidden input (never commit `.env`) and test migrations:
   ```bash
   cd backend && go run ./cmd/server -migrate-only
   ```
   *(Migrations also run automatically and idempotently every time the Go server boots.)*

---

## 2. Cloudflare R2 Private Bucket Setup
1. Create a **private** R2 bucket (e.g. `patrakosh-documents`) — do **not** enable public access.
2. Create an **Object Read & Write** API token scoped to that bucket.
3. Add this **CORS Policy** under *Bucket → Settings → CORS Policy* so browsers can upload WebP/PDF files directly to R2:
   ```json
   [
     {
       "AllowedOrigins": [
         "http://localhost:3000",
         "https://YOUR-PROJECT.vercel.app"
       ],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["Content-Type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

---

## 3. Deploy Go Backend

### Option A (Recommended Serverless): AWS Lambda (`provided.al2023`, ARM64 ZIP + Function URL)
1. **Run migrations once** against your **direct (non-pooled)** PostgreSQL URL before deploying (Lambda auto-skips migrations on cold start):
   ```bash
   cd backend && DATABASE_URL="postgres://DIRECT-HOST/patrakosh?sslmode=require" go run ./cmd/server -migrate-only
   ```
2. **Build the ARM64 Lambda ZIP** (single native `bootstrap` binary, zero Lambda layers):
   ```bash
   ./backend/scripts/build-lambda-zip.sh
   ```
   This produces `backend/bin/patrakosh-lambda-arm64.zip`.
3. **Create the Lambda Function** in AWS Console (**Region: `ap-south-1` Mumbai**):
   - **Runtime:** `Amazon Linux 2023` (`provided.al2023`)
   - **Architecture:** `arm64` (AWS Graviton2)
   - **Upload code:** Upload `backend/bin/patrakosh-lambda-arm64.zip` (Handler: `bootstrap`)
   - **Memory:** `512 MB` – `1024 MB` *(Argon2id login hashing uses 64 MiB RAM + 4 threads)*
   - **Timeout:** `60` – `120` seconds *(for bulk CSV imports and streaming CSV exports)*
   - **CloudWatch Logs retention:** Set log group retention to `7` or `14` days
4. **Enable Lambda Function URL** (*Configuration → Function URL → Create function URL*):
   - **Auth type:** `NONE` *(Patrakosh enforces Bearer session auth inside Go)*
   - **Invoke mode:** **`RESPONSE_STREAM`** *(required by `lambdaurl.Start` and streaming CSV exports)*
   - **Configure cross-origin resource sharing (CORS):** Leave **unchecked / OFF** *(Go's CORS middleware already sends the headers; enabling both duplicates headers and breaks browsers)*
5. **Set Lambda Environment Variables** (*Configuration → Environment variables*):
   - `APP_ENV=production`
   - `DATABASE_URL=postgres://...?sslmode=require` *(use your cloud Postgres **pooled** URL; Lambda auto-enables `SKIP_MIGRATIONS=true`, `DB_MAX_CONNS=2`, `DB_MIN_CONNS=0`, and `DB_SIMPLE_PROTOCOL=true`)*
   - `ALLOWED_ORIGINS=https://YOUR-PROJECT.vercel.app`
   - `SESSION_TTL_HOURS=168`
   - `R2_ACCOUNT_ID=...`
   - `R2_BUCKET_NAME=patrakosh-documents`
   - `R2_ACCESS_KEY_ID=...`
   - `R2_SECRET_ACCESS_KEY=...`
   - *(Only set `TRUSTED_PROXY_HEADER=CF-Connecting-IP` if you place Cloudflare in front of the Function URL; for a direct Function URL, leave it empty so Go uses AWS's verified `SourceIP`.)*
6. Verify `GET https://<your-id>.lambda-url.ap-south-1.on.aws/healthz` returns `{"database":"connected","service":"patrakosh-api","status":"ok"}`.

### Option B (Always-On Container): Docker (`backend/Dockerfile`)
Deploy `/backend` on Fly.io, Render, Railway, or any ₹450–₹700/mo Linux VPS using `backend/Dockerfile`.

Set these environment variables on your Go host:
- `APP_ENV=production`
- `SERVER_PORT=8080`
- `DATABASE_URL=postgres://...?sslmode=require`
- `ALLOWED_ORIGINS=https://YOUR-PROJECT.vercel.app`
- `SESSION_TTL_HOURS=168`
- `R2_ACCOUNT_ID=...`
- `R2_BUCKET_NAME=patrakosh-documents`
- `R2_ACCESS_KEY_ID=...`
- `R2_SECRET_ACCESS_KEY=...`

Verify `GET https://<your-go-backend>/healthz` returns `{"database":"connected","service":"patrakosh-api","status":"ok"}`.

---

## 4. Deploy Next.js Frontend (Vercel Free Tier)
1. Import the repository into Vercel and set **Root Directory** to `frontend`.
2. Add one environment variable:
   - `NEXT_PUBLIC_API_BASE_URL=https://<your-go-backend>`
3. Deploy. All routes (`/`, `/login`, `/clients`, `/clients/view`, `/policies/new`, `/staff`, `/import`) deploy as **`○ Static`**.
4. Visit `https://YOUR-PROJECT.vercel.app/login` to complete the one-time **Agency Owner Setup** (strong Argon2id `64 MiB, t=3, p=4`), then import your existing agency Excel sheet from **Staff → Open Importer** (`/import`).

---

## 5. Automated Daily PostgreSQL Backups to R2
Schedule `scripts/backup-postgres-to-r2.sh` daily at `02:30 IST` via VPS cron or GitHub Actions (with `pg_dump` + `aws` CLI installed), and add an R2 Lifecycle Rule on the `backups/` prefix to expire files older than 30 days.

---

## 6. Real-Phone Hardware QA Checklist (`/mobile-native`)
Before handing Patrakosh to staff, open your live Vercel URL on a real Android phone and iPhone:
- [ ] **320px width check:** Zero horizontal page scroll; tight `10px` body padding leaves comfortable reading room.
- [ ] **No iOS input zoom:** Tap email, phone, and premium inputs on iOS Safari — page stays locked at 100% zoom (`16px` inputs).
- [ ] **Android keyboard resize:** Open a form or `<dialog>` with the soft keyboard open — submit button remains reachable (`interactive-widget=resizes-content`).
- [ ] **Safe areas & PWA:** Install via *"Add to Home Screen"* — top header clears the notch and bottom navigation bar clears the home indicator.
- [ ] **Zero sticky hover & instant press:** Tap WhatsApp / Renew buttons — subtle `scale(0.97)` press feedback fires on touch-down with zero gray flash or stuck hover state.
- [ ] **Direct R2 photo compression:** Take a 3–5 MB phone camera photo of an RC card and upload it in Client 360° — verify Sonner toast reports compression down to ~120–250 KB WebP and 5-minute preview opens cleanly.
