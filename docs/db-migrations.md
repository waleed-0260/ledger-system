# DB migrations (domain source of truth)

The accounting/billing domain schema is managed by **raw SQL migration files** in `backend/db/migrations/` (applied in filename order, tracked by `schema_migrations`). These files are the source of truth for domain tables, views, constraints, triggers, and indexes.

## Current migrations
- `001_trader_billing_core.sql` - traders, bills/items base, audit_log + append-only trigger
- `002_deductions_net_engine.sql` - accounts, deduction types, journal, dues, posting/immutability/freeze triggers, ledger views
- `003_accounting_modules.sql` - read indexes and `v_bill_dues`
- `004_bill_net_constraints.sql` - conditional net-amount constraints for non-draft bills
- `005_payments.sql` - bill payments, cash journal posting, and payment reversals
- `006_inayat_sale.sql` - Inayat item totals and accounting support
- `007_inayat_total_defaults.sql` - Inayat total defaults
- `008_trader_marka.sql` - trader marka field
- `009_expense_ledger.sql` - expense categories and bill-linked expense entries
- `010_purchaser_ledger.sql` - purchasers and append-only purchaser ledger
- `011_stock_ledger.sql` - products, units, receiving batches, stock ledger, and stock settings

## Running migrations
From `backend/` with `DATABASE_URL` (or `DIRECT_URL`/test URL as appropriate) set:

```bash
npm run db:migrate
```

Use the **direct (non-pooled)** Neon connection string for schema changes. For test verification, use `TEST_DATABASE_URL` (see `docs/audit/ledger-boxes-verification.md`); the verification tooling refuses to run against a missing/unsafe/prod-looking URL.

## Prisma note
`backend/prisma/schema.prisma` currently models only the legacy `Item` table. Do not treat Prisma schema/migrations as the domain migration source of truth until they are explicitly aligned. Prisma client generation (`npm run prisma:generate`) is still used by the backend runtime.
