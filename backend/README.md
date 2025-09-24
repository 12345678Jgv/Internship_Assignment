# Backend - SaaS Notes App

## Multi-tenancy approach
This project uses the **shared schema + tenant_slug column** approach.
All tables that hold tenant data (users, notes) include a `tenant_slug` column.
This enforces row-level tenant isolation in all queries.

## Setup
1. Install dependencies:
   ```
   cd backend
   npm install
   ```
2. Seed database:
   ```
   npm run seed
   ```
3. Start server:
   ```
   npm start
   ```
4. Environment variables:
   - Copy `.env.example` to `.env` and update `JWT_SECRET` if desired.

## Test accounts (password is `password`):
- admin@acme.test (Admin, tenant: acme)
- user@acme.test (Member, tenant: acme)
- admin@globex.test (Admin, tenant: globex)
- user@globex.test (Member, tenant: globex)

## Important endpoints
- `POST /login` { email, password } → { token }
- `GET /health` → { status: 'ok' }
- `POST /invite` (Admin only) → invite user to same tenant
- `POST /tenants/:slug/upgrade` (Admin only) → upgrades tenant to pro
- Notes CRUD (Auth required - Bearer token):
  - `POST /notes`
  - `GET /notes`
  - `GET /notes/:id`
  - `PUT /notes/:id`
  - `DELETE /notes/:id`
