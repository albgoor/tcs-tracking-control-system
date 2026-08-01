# Tracking Control System (TCS)
# Hybrid TMS — Jordan SaaS for load permits + rule-based vehicle allocation

## Stack
- **Backend:** NestJS, Prisma, PostgreSQL, JWT + Refresh Tokens
- **Frontend:** React 19, Vite, Tailwind CSS, TanStack Query, React Hook Form + Zod

## Quick start

### 1. Database
Postgres runs on **host port 5433** (avoids clash with local Postgres on 5432).
```bash
docker compose up -d
```

### 2. Backend
```bash
cd backend
cp .env.example .env
npx prisma migrate dev
npx prisma db seed
npm run start:dev
```
API: http://localhost:3000/api/v1  
Swagger: http://localhost:3000/api/docs

### 3. Frontend
```bash
cd frontend
npm run dev
```
App: http://localhost:5173

## Default admin (seed)
- Email: `admin@tcs.local`
- Password: `Admin@12345`

## Roles (RBAC)

| Role | Capabilities |
|------|----------------|
| ADMIN | Users, config, audit, overrides |
| CONTROLLER | Review permits, final confirmation, objections |
| SUPERVISOR | Hazardous/special overrides |
| TRANSPORT_COMPANY | Create requests, assign company vehicles |
| DRIVER | Company-employed driver; company allocation assignment only |
| INDIVIDUAL_CARRIER | Own vehicles, available permits, queue join, preliminary confirm |

## Delivery slices
0. Foundation  
1. Auth / RBAC / Users  
2. Companies / Vehicles  
3. Transport Requests + Permit shell  
4. Queue / Allocation + documents + objections  

## API response envelope
```json
{ "success": true, "data": {}, "message": "", "errors": [] }
```
