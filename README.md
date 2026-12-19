# Legacy Esports · MLBB local preview

Tested on Windows with Node 26.13.0, pnpm 12.30.1 and Chrome. From the repository root run

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd dev
```

Open http://127.0.0.1:3100 and http://127.0.0.1:4100/docs. Use pnpm.cmd --filter web dev for just the website. Stop with Ctrl+C before switching between development and built previews. Use pnpm.cmd build followed by pnpm.cmd --filter web start for a local optimized preview.

The public demo runs without credentials. Real accounts and persistent player, squad and organization dashboards require a development Supabase project. Follow [Supabase setup](docs/SUPABASE_SETUP.md) for environment variables, migration, email templates and live verification.

Run pnpm.cmd lint, pnpm.cmd check, pnpm.cmd build, node tests/accounts-db.mjs and pnpm.cmd test. The browser test requires Chrome and the running unconfigured demo. The PostgreSQL test uses an isolated in-memory database.
