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

## Integration tests

The ledger integration suite truncates its database tables. Set `TEST_DATABASE_URL`
to a dedicated test database that is not the same as `DATABASE_URL`, apply the SQL
migrations to that database, then run:

```bash
npm run test:integration
```

For example, run `npm run db:migrate` with `DATABASE_URL` temporarily set to the
test database URL before running the suite.

## Endpoints

- `GET /api/health` - health check (includes DB ping)
- `GET /api/items` - list items
- `POST /api/items` - create item `{ "name": "..." }`
- `PATCH /api/items/:id` - update item `{ "name"?, "done"? }`
- `DELETE /api/items/:id` - delete item
