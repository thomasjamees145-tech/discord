# 🚀 Discord Promo Platform — Complete Deployment Guide
# Stack: Next.js Frontend → Vercel | Express Backend → Railway | PostgreSQL + Redis → Supabase/Railway

================================================================
PART 10 — HOSTING & DEPLOYMENT
================================================================

All 3 services are FREE tier friendly:
  ✅ Vercel    — Frontend (Free forever)
  ✅ Railway   — Backend + Redis (Free $5 credit/month)
  ✅ Supabase  — PostgreSQL (Free 500MB)

================================================================
STEP 1 — PREPARE YOUR DISCORD APP
================================================================

1. Go to https://discord.com/developers/applications
2. Click "New Application" → name it "Discord Promo Platform"
3. Go to "OAuth2" tab:
   - Copy CLIENT ID and CLIENT SECRET
   - Add Redirect URIs:
     Development: http://localhost:5000/api/auth/discord/callback
     Production:  https://your-backend.railway.app/api/auth/discord/callback
4. Go to "Bot" tab:
   - Click "Add Bot"
   - Copy BOT TOKEN
   - Enable "MESSAGE CONTENT INTENT"
   - Enable "SERVER MEMBERS INTENT"
5. Invite bot to your test server:
   https://discord.com/api/oauth2/authorize
   ?client_id=YOUR_CLIENT_ID
   &permissions=2048
   &scope=bot

================================================================
STEP 2 — SET UP SUPABASE (PostgreSQL)
================================================================

1. Go to https://supabase.com → "New Project"
2. Choose a region close to your users
3. Set a strong database password — SAVE IT
4. Wait ~2 minutes for project to spin up

5. Get your connection string:
   Dashboard → Settings → Database → Connection string → URI
   Looks like:
   postgresql://postgres:[PASSWORD]@db.[ref].supabase.co:5432/postgres

6. Run migrations:
   a. Go to Supabase Dashboard → SQL Editor
   b. Paste contents of: db/migrations/001_initial_schema.sql → Run
   c. Paste contents of: db/migrations/002_seed_plans.sql    → Run
   d. Paste contents of: db/migrations/003_views.sql         → Run
   e. Optional demo data:
      Paste contents of: db/seeds/demo_data.sql              → Run

7. Verify tables created:
   SELECT tablename FROM pg_tables WHERE schemaname = 'public';
   -- Should show 14 tables

================================================================
STEP 3 — DEPLOY BACKEND TO RAILWAY
================================================================

1. Go to https://railway.app → Login with GitHub
2. Click "New Project" → "Deploy from GitHub repo"
3. Select your backend repository

4. Add environment variables (Settings → Variables):

   NODE_ENV=production
   PORT=5000
   FRONTEND_URL=https://your-app.vercel.app

   # Database (from Supabase Step 2)
   DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[ref].supabase.co:5432/postgres
   DB_SSL=true

   # JWT (generate strong random strings)
   JWT_SECRET=generate_64_char_random_string_here
   JWT_REFRESH_SECRET=another_64_char_random_string_here
   JWT_EXPIRES_IN=15m
   JWT_REFRESH_EXPIRES_IN=7d

   # Discord (from Step 1)
   DISCORD_CLIENT_ID=your_discord_client_id
   DISCORD_CLIENT_SECRET=your_discord_client_secret
   DISCORD_REDIRECT_URI=https://your-backend.railway.app/api/auth/discord/callback
   DISCORD_BOT_TOKEN=your_discord_bot_token

   # Tracking
   TRACKING_BASE_URL=https://your-backend.railway.app/t

5. Add Redis to Railway:
   Dashboard → "New" → "Database" → "Add Redis"
   Copy the REDIS_URL it generates
   Add to variables: REDIS_URL=redis://...

6. Add to package.json scripts:
   "start": "node dist/index.js"
   "build": "tsc"

7. Railway auto-detects Node.js and runs build + start
   Your backend URL will be: https://your-backend.railway.app

8. Test it:
   curl https://your-backend.railway.app/health
   # Should return: {"status":"ok",...}

================================================================
STEP 4 — DEPLOY FRONTEND TO VERCEL
================================================================

1. Go to https://vercel.com → Login with GitHub
2. Click "New Project" → Import your frontend repo
3. Framework: Next.js (auto-detected)
4. Add environment variables:

   NEXT_PUBLIC_API_URL=https://your-backend.railway.app
   NEXT_PUBLIC_APP_URL=https://your-app.vercel.app
   NEXTAUTH_SECRET=random_secret_string
   NEXTAUTH_URL=https://your-app.vercel.app

5. Click "Deploy" — Vercel builds and deploys automatically
6. Your frontend URL: https://your-app.vercel.app

7. Update FRONTEND_URL in Railway:
   FRONTEND_URL=https://your-app.vercel.app

8. Update Discord OAuth redirect:
   Discord Developer Portal → OAuth2 → Redirects
   Add: https://your-backend.railway.app/api/auth/discord/callback

================================================================
STEP 5 — CONNECT FRONTEND TO BACKEND
================================================================

Create frontend/src/lib/api.ts:

  const API_BASE = process.env.NEXT_PUBLIC_API_URL

  export async function apiRequest(
    endpoint: string,
    options: RequestInit = {}
  ) {
    const token = localStorage.getItem('access_token')
    const res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    })
    if (!res.ok) throw new Error(await res.text())
    return res.json()
  }

  // Auth helpers
  export const login = () =>
    window.location.href = `${API_BASE}/api/auth/discord`

  export const getMe = () =>
    apiRequest('/api/auth/me')

  export const getServers = () =>
    apiRequest('/api/servers')

  export const getCampaigns = () =>
    apiRequest('/api/campaigns')

  export const getAnalytics = () =>
    apiRequest('/api/analytics/overview')

Handle callback in frontend/src/app/auth/callback/page.tsx:

  'use client'
  import { useEffect } from 'react'
  import { useRouter, useSearchParams } from 'next/navigation'

  export default function AuthCallback() {
    const router = useRouter()
    const params = useSearchParams()

    useEffect(() => {
      const accessToken  = params.get('access_token')
      const refreshToken = params.get('refresh_token')

      if (accessToken && refreshToken) {
        localStorage.setItem('access_token',  accessToken)
        localStorage.setItem('refresh_token', refreshToken)
        router.push('/dashboard')
      } else {
        router.push('/auth?error=failed')
      }
    }, [])

    return <div>Signing you in...</div>
  }

================================================================
STEP 6 — CUSTOM DOMAIN (Optional)
================================================================

Vercel (Frontend):
  Dashboard → Domains → Add domain
  Add CNAME record: app.yourdomain.com → cname.vercel-dns.com

Railway (Backend):
  Dashboard → Settings → Networking → Custom Domain
  Add CNAME: api.yourdomain.com → your-backend.railway.app

Update environment variables after domain change:
  FRONTEND_URL=https://app.yourdomain.com
  DISCORD_REDIRECT_URI=https://api.yourdomain.com/api/auth/discord/callback
  TRACKING_BASE_URL=https://api.yourdomain.com/t

================================================================
STEP 7 — PRODUCTION CHECKLIST
================================================================

Security:
  ✅ JWT_SECRET is 64+ random characters
  ✅ DB password is strong (20+ chars)
  ✅ DB_SSL=true for Supabase
  ✅ DISCORD_CLIENT_SECRET is never in frontend code
  ✅ Redis has password set
  ✅ All env vars set — no .env file in production

Performance:
  ✅ Redis caching active (check /health endpoint)
  ✅ DB connection pooling (max: 20 in database.ts)
  ✅ Rate limiting enabled
  ✅ Compression middleware active

Discord Bot:
  ✅ Bot invited to all servers you manage
  ✅ Bot has SEND_MESSAGES permission
  ✅ Bot has READ_MESSAGE_HISTORY permission
  ✅ MESSAGE CONTENT INTENT enabled in dev portal

Monitoring:
  ✅ Health check: GET /health
  ✅ Railway logs: railway logs --tail
  ✅ Supabase has query performance monitoring built in

================================================================
STEP 8 — LOCAL DEVELOPMENT SETUP
================================================================

# 1. Clone and install
git clone https://github.com/you/discord-promo-platform
cd discord-promo-platform/backend
npm install

# 2. Copy environment
cp .env.example .env
# Fill in your Discord credentials

# 3. Start PostgreSQL (Docker)
docker run -d \
  --name discord-promo-postgres \
  -e POSTGRES_DB=discord_promo \
  -e POSTGRES_PASSWORD=password \
  -p 5432:5432 \
  postgres:15-alpine

# 4. Start Redis (Docker)
docker run -d \
  --name discord-promo-redis \
  -p 6379:6379 \
  redis:7-alpine

# 5. Run migrations
npm run migrate

# 6. Seed demo data (optional)
psql -U postgres -d discord_promo -f ../db/seeds/demo_data.sql

# 7. Start backend
npm run dev
# → Running on http://localhost:5000

# 8. Start frontend (separate terminal)
cd ../frontend
npm install
npm run dev
# → Running on http://localhost:3000

================================================================
STEP 9 — USEFUL COMMANDS
================================================================

# Generate secure JWT secrets (run in terminal)
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Check backend health
curl https://your-backend.railway.app/health

# Test Discord OAuth URL
curl https://your-backend.railway.app/api/auth/discord

# View Railway logs
railway logs --tail

# Connect to Supabase DB
psql "postgresql://postgres:[PASSWORD]@db.[ref].supabase.co:5432/postgres"

# Clear Redis cache
redis-cli -u $REDIS_URL FLUSHDB

# Check all tables and row counts
psql $DATABASE_URL -c "
  SELECT relname AS table, n_live_tup AS rows
  FROM pg_stat_user_tables ORDER BY n_live_tup DESC;
"

================================================================
PRICING SUMMARY (Monthly)
================================================================

  Service     Free Tier          Paid (if needed)
  ─────────────────────────────────────────────────
  Vercel      Unlimited deploys  $20/mo (Pro)
  Railway     $5 credit/month    $20/mo (Developer)
  Supabase    500MB DB, 2GB BW   $25/mo (Pro)
  ─────────────────────────────────────────────────
  TOTAL       ~$0/month          ~$65/month

  Free tier handles:
  ✅ Up to ~500 users
  ✅ Up to ~50k messages/day
  ✅ Full feature set

================================================================
🎉 YOUR SAAS IS LIVE!
================================================================

  Frontend:  https://your-app.vercel.app
  Backend:   https://your-backend.railway.app
  Health:    https://your-backend.railway.app/health
  API Docs:  See API_REFERENCE.md

  Login flow:
  1. User visits your-app.vercel.app
  2. Clicks "Login with Discord"
  3. Redirected to Discord OAuth
  4. Returns with JWT tokens
  5. Dashboard loads with their servers
  6. Create campaigns → go live!
