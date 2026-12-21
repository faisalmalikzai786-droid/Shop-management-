# Supermarket Management System

Professional supermarket management application for daily commercial operations in Afghanistan. Default currency: **AFN (Afghan Afghani)**.

## Current status

**Phase 5 complete** — purchases, suppliers, and inventory management.

Included so far:

- Products, categories, auth/roles, POS/sales/receipts
- Suppliers (CRUD + soft deactivate)
- Purchase drafts, receive (stock in), cancel draft, purchase payments
- Inventory overview, low/out-of-stock filters, stock adjustments
- Immutable inventory movements (purchase, sale, adjustment, reversal)
- POS sales now also write inventory movement records

Later phases (customers/credit, expenses/reports, i18n, returns, etc.) are **not** implemented yet.

### MongoDB transactions note

This local MongoDB deployment is a **standalone** instance (not a replica set), so multi-document transactions are unavailable. Checkout uses **atomic per-product stock updates** (`findOneAndUpdate` with stock checks) and **rolls back earlier deductions** if a later line fails, plus an **idempotency key** to prevent duplicate sales on retries.

## Prerequisites

- Node.js 20+
- PostgreSQL running locally, or a PostgreSQL connection string in `DATABASE_URL`

On this computer, start the local PostgreSQL server before the API:

```powershell
powershell -File backend/scripts/start-local-postgres.ps1
```

## Setup

### 1. Backend

```bash
cd backend
copy .env.example .env
npm install
```

Edit `backend/.env`:

| Variable | Purpose |
|----------|---------|
| `PORT` | API port (default `5000`) |
| `DATABASE_URL` | PostgreSQL connection string. Used instead of the `PG*` values when set |
| `PGHOST` | PostgreSQL host (default `127.0.0.1`) |
| `PGPORT` | PostgreSQL port (default `5432`) |
| `PGUSER` | PostgreSQL user |
| `PGPASSWORD` | PostgreSQL password |
| `PGDATABASE` | PostgreSQL database name |
| `CLIENT_ORIGIN` | Frontend origin for CORS |
| `JWT_SECRET` | Long random secret (**min 32 chars**) |
| `JWT_EXPIRES_IN` | Token lifetime (default `8h`) |
| `ADMIN_USERNAME` | Used only by seed script |
| `ADMIN_PASSWORD` | Used only by seed script (min 8 chars) |
| `ADMIN_FULL_NAME` | Used only by seed script |

Create the first administrator (safe; will not overwrite an existing admin):

```bash
npm run seed:admin
npm run dev
```

### 2. Frontend

```bash
cd frontend
copy .env.example .env
npm install
npm run dev
```

`VITE_API_URL=/api` uses the Vite proxy so auth cookies stay same-origin in development.

- App: http://localhost:5173
- Login: http://localhost:5173/login
- POS: http://localhost:5173/pos
- Sales: http://localhost:5173/sales
- Suppliers: http://localhost:5173/suppliers
- Purchases: http://localhost:5173/purchases
- Inventory: http://localhost:5173/inventory
- Users (admin): http://localhost:5173/users

## Roles (summary)

| Role | View products/categories | Manage products/categories | Manage users |
|------|--------------------------|----------------------------|--------------|
| admin | Yes | Yes | Yes |
| cashier | Yes | No | No |
| stock_clerk | Yes | No | No |

Backend middleware enforces these rules. Hiding UI buttons is only for usability.

## Auth design note

- **Preferred:** HttpOnly `accessToken` cookie + readable `csrfToken` cookie (double-submit CSRF) for browser sessions.
- **Also supported:** `Authorization: Bearer <token>` for API scripts/Postman (no CSRF required for bearer).
- Login errors use a generic message so usernames are not enumerated.
- There is **no** public registration endpoint.

## Manual testing

```bash
cd backend
npm run test:health
npm run test:phase5
npm run test:phase4
```

### Main API endpoints

**Public**

- `GET /api/health`
- `POST /api/auth/login`
- `POST /api/auth/logout`

**Authenticated**

- `GET /api/auth/me`
- Product/category GETs (any logged-in role)
- Product/category writes (admin)
- `/api/users/*` (admin)
- `GET /api/pos/products` (admin, cashier)
- `POST/GET /api/sales`, `GET /api/sales/:id`, `GET /api/sales/:id/receipt` (admin, cashier)
- `/api/suppliers/*`, `/api/purchases/*`, `/api/inventory/*` (admin, stock_clerk)

## Project structure (auth-related)

```text
backend/src/
  models/User.js
  middleware/auth.js, rateLimiter.js
  controllers/authController.js, userController.js
  routes/authRoutes.js, userRoutes.js
  utils/jwt.js, sanitizeUser.js
backend/scripts/seedAdmin.js
frontend/src/
  context/AuthContext.jsx
  pages/LoginPage.jsx, UsersPage.jsx
  components/ProtectedRoute.jsx, RequireRole.jsx
  api/auth.js, users.js, client.js
```
