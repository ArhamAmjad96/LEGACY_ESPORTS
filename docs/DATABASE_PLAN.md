# DATABASE PLAN

Supabase SQL migrations in `packages/database/migrations` are the source of truth. The Prisma 6 schema contains an initial organization model only and never changes the database. Once configured, use a separate local or development Supabase Postgres URL. Review generated migration SQL and add tenant policies in the same migration before application. Use UUIDs, UTC timestamptz and unique public slugs. Do not reset databases, and never edit a migration that has already been applied. Test backup restoration before a production rollout.

## Migrations

1. `202612190001_accounts` created the first private 3-role staff model, players with private IDs, squads, rosters, organizations and tournaments.
2. `202612270001_scoped_roles` replaces it with the scoped role model and migrates data in place, deleting nothing:
   - `staff_accounts` becomes `accounts` (one row per signed-up user, created by a trigger on `auth.users`). The old role stays in `legacy_staff_role` as history only. Existing auth users get accounts.
   - Old Super Admin → `platform_roles` super_admin. Old Admin → Platform Staff with the users, organizations, tournaments, players and audit modules.
   - Old Organizer and organization owner → Organization Admin of the organizations they created, Tournament Admin of the tournaments they created and Squad Leader of the squads they created. `organizations.owner_user_id` is renamed `created_by` and kept as history.

## Role and competition tables

`accounts`, `platform_roles` (exactly one super_admin), `organization_members` (Organization Admins), `tournament_staff` (Tournament Admins and Referees, optionally per match), `squad_leaders`, `squad_invites`, `tournament_registrations`, `matches`, `match_results` (private until published), `match_reports`, `hosting_requests` and `hosting_entitlements`. `player_profiles.user_id` links a profile to its player's account; profiles created by staff have none.

Run `node tests/accounts-db.mjs` to apply both migrations to an isolated in-memory PostgreSQL and check the data migration, every role boundary, organization isolation and visitor read-only access.
