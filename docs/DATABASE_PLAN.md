# DATABASE PLAN

Prisma 6 schema contains an initial organization model only. Once configured, use a separate local or development Supabase Postgres URL. Review generated migration SQL and add tenant policies in the same migration before application. Use UUIDs, UTC timestamptz and unique public slugs. Do not reset databases. Test backup restoration before a production rollout.
