# Discord Promotion Management Platform

Full-stack SaaS — Next.js + Express + PostgreSQL + Redis

## Quick Start

### Requirements
- Node.js 18+
- Docker (for local DB)
- Discord App credentials

### 1. Install
```bash
cd backend  && npm install
cd ../frontend && npm install
```

### 2. Environment
```bash
cp backend/.env.example backend/.env
# Fill in your Discord credentials in backend/.env
```

### 3. Start Database
```bash
docker run -d --name dpp-postgres \
  -e POSTGRES_DB=discord_promo \
  -e POSTGRES_PASSWORD=password \
  -p 5432:5432 postgres:15-alpine

docker run -d --name dpp-redis \
  -p 6379:6379 redis:7-alpine
```

### 4. Run Migrations
```bash
cd backend && npm run migrate
```

### 5. Seed Demo Data (optional)
```bash
# In Supabase SQL editor or psql:
psql -U postgres -d discord_promo -f db/seeds/demo_data.sql
```

### 6. Start Dev Servers
```bash
# Terminal 1
cd backend && npm run dev

# Terminal 2
cd frontend && npm run dev
```

Open http://localhost:3000

## Deploy
See `db/DEPLOYMENT.md` — Vercel + Railway + Supabase (free tier)
