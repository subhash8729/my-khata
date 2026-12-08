# Deploying My Khata Backend to Vercel

This backend uses **Vercel's zero-configuration native Express.js support** with TypeScript and ES Modules.

- **Vercel entrypoint:** `src/index.ts` (exports the Express `app` as default without calling `app.listen()`).
- **Local development entrypoint:** `src/local.ts` (imports `app` and starts the local HTTP server).
- **No `api/` wrapper, no manual `dist/` commits, and no `vercel.json` overrides are required.**

---

## 1. Initial Deployment

### Step 1: Push Your Code to GitHub

From the repository root:

```bash
git status
git add .
git commit -m "Standardize backend for zero-config Vercel deployment"
git push origin main
```

> Never commit `backend/.env` or `backend/dist/` (both are excluded in `backend/.gitignore`).

### Step 2: Import the Repository in Vercel

1. Go to [Vercel Dashboard](https://vercel.com/new) and click **Add New... -> Project**.
2. Select your GitHub repository (`my-khata`).
3. Configure **Project Settings**:
   - **Root Directory:** `backend` *(Click **Edit**, select `backend`, and confirm)*.
   - **Framework Preset:** `Express` *(auto-detected from `package.json` and `src/index.ts`)*.
   - **Build Command:** Leave as default *(or `npm run build` — Vercel natively compiles `src/index.ts`)*.
   - **Output Directory:** Leave as default / blank *(do not set `dist`)*.
   - **Install Command:** Leave as default (`npm install`).
   - **Node.js Version:** `22.x` *(automatically enforced via `engines.node` in `package.json`)*.

### Step 3: Configure Environment Variables

In Vercel under **Settings -> Environment Variables**, add the variables below (for **Production**, and optionally **Preview** / **Development**):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `SUPABASE_URL` | Yes | — | Your Supabase project URL (`https://<project-ref>.supabase.co`). |
| `SUPABASE_SECRET_KEY` | Yes | — | Supabase Service Role / Secret API key (server-side only; never expose to frontend). |
| `OTP_SECRET` | Yes | — | Long random HMAC secret used to hash OTPs and reset tokens. Do not use the example placeholder in production. |
| `CORS_ORIGIN` | Recommended | `http://localhost:5173` | Allowed frontend origin(s), comma-separated (for example: `https://my-khata-pi.vercel.app`). |
| `SMTP_HOST` | Required for email | — | SMTP server hostname used by Nodemailer to send OTP emails. |
| `SMTP_PORT` | Optional | `587` | SMTP server port (`587` for STARTTLS, `465` for SSL/TLS). |
| `SMTP_SECURE` | Optional | `false` | Set to `true` when using implicit TLS (`465`), `false` otherwise. |
| `SMTP_USER` | Required for email | — | SMTP authentication username. |
| `SMTP_PASS` | Required for email | — | SMTP authentication password or app password. |
| `SMTP_FROM` | Optional | `SMTP_USER` or `no-reply@mykhata.local` | Sender header shown on outgoing OTP emails (for example: `"My Khata <no-reply@example.com>"`). |
| `PORT` | Local only | `4000` | Port for local `npm run dev` / `npm start`. Ignored on Vercel. |

> Do **not** upload `.env` to Vercel. Vercel injects configured Environment Variables automatically at runtime.

### Step 4: Deploy and Verify

1. Click **Deploy**.
2. Once live, verify the health endpoint:
   ```bash
   curl https://<your-backend-domain>.vercel.app/api/health
   ```
   Expected response (`200 OK`):
   ```json
   {"status":"ok","service":"my-khata-auth"}
   ```

---

## 2. Future Deployments

After the initial GitHub connection:

- **Automatic Production Deploys:** Every push or merged PR to your production branch (`main`) automatically triggers a fresh Vercel build and deployment.
- **Preview Deploys:** Pushing to any feature branch or opening a Pull Request creates an isolated Preview URL without affecting production.
- **Updating Environment Variables:** If you add or change an environment variable in Vercel Project Settings, trigger a **Redeploy** from the Deployments tab for existing deployments to pick up the new values.

---

## 3. Local Development & Production Testing

From `backend/`:

```bash
# Install dependencies from lockfile
npm ci

# Start hot-reloading TypeScript dev server (uses src/local.ts)
npm run dev

# Run TypeScript type check
npm run typecheck

# Run automated tests
npm test

# Build compiled JS into dist/ and test locally
npm run build
npm start
```

---

## 4. Troubleshooting

### Invalid default export
- **Cause:** Vercel requires the Express entrypoint (`src/index.ts`) to default-export an initialized Express application (`export default app;`), and expects no competing entrypoint files (`src/app.ts`, `src/server.ts`, or `api/index.js`).
- **Fix:** Ensure `src/index.ts` exports `default app`, `createApp` lives in `src/createApp.ts` (not `src/app.ts`), local startup lives in `src/local.ts` (not `src/server.ts`), and no `api/` directory exists.

### Function not found
- **Cause:** Vercel could not locate a recognized Express entrypoint (`src/index.ts`), or `Root Directory` was left at repository root instead of `backend`.
- **Fix:** Confirm **Root Directory** is `backend`, `express` is listed under `dependencies` in `backend/package.json`, and `backend/src/index.ts` exists on the deployed branch.

### 404 on nested API endpoints (e.g., `/api/auth/password/forgot`)
- **Cause:** A stale `api/` directory or conflicting `vercel.json` rewrite is intercepting `/api/*` paths before Express receives them, or the request path does not match the router mount (`/api/auth/...`).
- **Fix:** Ensure `backend/api/` is deleted and no manual `vercel.json` rewrite rules override Express routing. Verify `/api/health` and `/api/auth/*` routes are registered in `src/createApp.ts` and `src/routes/authRoutes.ts`.

### CORS preflight (`OPTIONS`) errors
- **Cause:** `CORS_ORIGIN` does not include your deployed frontend URL (exact scheme + host + port, no trailing slash mismatch), or `OPTIONS` requests are blocked.
- **Fix:** Set `CORS_ORIGIN` in Vercel Environment Variables to your exact frontend origin (or comma-separated list, e.g., `https://my-khata-pi.vercel.app,http://localhost:5173`) and redeploy.

### Missing environment variables
- **Cause:** Required variables (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `OTP_SECRET`) are missing in Vercel Project Settings, or `OTP_SECRET` is still set to the `.env.example` placeholder in production.
- **Fix:** Check Vercel **Settings -> Environment Variables** for the active environment (Production vs Preview), ensure `OTP_SECRET` is a strong random secret, and redeploy.

### TypeScript build failures
- **Cause:** Incompatible `@types/*` versions, missing `.js` extensions on relative ESM imports (`NodeNext`), or `NODE_ENV=production` skipping `devDependencies` during install.
- **Fix:** Run `npm run typecheck` and `npm run build` locally before pushing. Ensure `@types/express` stays on `4.x` (matching `express` `4.x`), keep `.js` extensions on relative TS imports, and do **not** manually set `NODE_ENV=production` in Vercel's build environment variables if it prevents installing `devDependencies`.

### Incorrect Root Directory
- **Cause:** Deploying from the monorepo root (`/`) causes Vercel to detect the frontend or fail to find `backend/package.json` and `backend/src/index.ts`.
- **Fix:** In Vercel **Settings -> General -> Root Directory**, set it to `backend` and redeploy.
