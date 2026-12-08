# Backend

Simple Node.js + Express API using Prisma ORM with a Neon Postgres database.

## Setup

```bash
cd backend
npm install
copy .env.example .env
```

Fill in `.env` with your Neon connection strings:
- `DATABASE_URL`: pooled connection string (for app queries)
- `DIRECT_URL`: direct (non-pooled) connection string (for migrations)

Then generate the Prisma client and run migrations:

```bash
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run dev
```

Server runs on `http://localhost:3001` (or `PORT`).

## Endpoints

- `GET /api/health` - health check (includes DB ping)
- `GET /api/items` - list items
- `POST /api/items` - create item `{ "name": "..." }`
- `PATCH /api/items/:id` - update item `{ "name"?, "done"? }`
- `DELETE /api/items/:id` - delete item
