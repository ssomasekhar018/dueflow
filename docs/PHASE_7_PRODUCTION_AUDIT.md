# DueFlow Phase 7 Production Readiness Audit

**Date:** 2026-12-13  
**Scope:** Full-stack inspection prior to production deployment (Vercel + Railway + Supabase + Resend)

---

## Summary of Findings

| Severity | Count | Key Areas |
|---|---|---|
| **CRITICAL** | 4 | Missing Prisma migrations, missing live credentials, frontend `localhost:4000` prod fallback, missing Vercel SPA rewrite |
| **HIGH** | 5 | Missing HTTP security headers, missing `trust proxy` & `/api` rate limit, single `CLIENT_ORIGIN` CORS, no API graceful shutdown, no prod env startup validation |
| **MEDIUM** | 3 | Unstructured request logs, unconfigured JSON body size limit, missing Railway config |
| **LOW** | 2 | `oxlint` non-blocking warnings, Vite single-chunk bundle size warning |

---

## CRITICAL Issues

1. **Missing Prisma Migrations (`server/prisma/migrations/`):**  
   Production deployments must use `prisma migrate deploy`, not `prisma db push`. No initial migration SQL exists yet.
2. **Missing Live Environment Credentials (`server/.env`, `client/.env`):**  
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, and `RESEND_FROM_EMAIL` are placeholders, and `DATABASE_URL` points to unreachable `127.0.0.1:5432`.
3. **Production Frontend `localhost` Fallback (`client/src/api/client.ts`, `client/src/services/api.ts`):**  
   `getApiBaseUrl()` / `getApiUrl()` silently fall back to `http://localhost:4000` even in production builds (`import.meta.env.PROD`).
4. **Missing Vercel SPA Rewrite (`client/vercel.json`):**  
   Direct loads of `/invoice/:token`, `/dashboard`, `/login`, or `/signup` on Vercel would return `404` without rewriting to `/index.html`.

---

## HIGH Issues

1. **Missing HTTP Security Headers (`server/src/app.ts`):**  
   Express does not set `X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`, or `Referrer-Policy` headers (`helmet` not installed).
2. **Missing `trust proxy` & General `/api` Rate Limiting (`server/src/app.ts`):**  
   Railway sits behind a reverse proxy; without `app.set('trust proxy', 1)`, `express-rate-limit` cannot identify client IPs accurately. Authenticated `/api/*` routes also need rate limiting.
3. **CORS Configuration (`server/src/app.ts`, `server/src/config/env.ts`):**  
   Only `CLIENT_ORIGIN` is read (not `CLIENT_URL`), and comma-separated origins are not supported.
4. **Missing Graceful Shutdown in API Server (`server/src/server.ts`):**  
   The Express server does not close in-flight connections or call `prisma.$disconnect()` on `SIGINT`/`SIGTERM`.
5. **No Production Startup Env Validation (`server/src/config/env.ts`):**  
   In `NODE_ENV=production`, missing `DATABASE_URL`, `SUPABASE_URL`, or Supabase keys are not caught at startup.

---

## MEDIUM Issues

1. **Unstructured Request Logging (`server/src/middleware/requestLogger.ts`):**  
   Logs plain text rather than structured JSON lines suitable for Railway log aggregation.
2. **Missing Explicit JSON Body Limit (`server/src/app.ts`):**  
   `express.json()` should explicitly enforce a `1mb` payload limit.
3. **Missing Railway Deployment Manifest (`server/railway.toml`):**  
   No explicit Railway healthcheck (`/api/health`) or restart policy configuration exists.

---

## LOW Issues

1. **Client `oxlint` Warnings:** 0 errors, 18 non-blocking React compiler/fast-refresh warnings.
2. **Vite Bundle Size Notice:** ~629 kB JS (~176 kB gzipped) in a single chunk.
