# DATABASE PLAN

Supabase SQL migrations in `packages/database/migrations` are the source of truth. The Prisma 6 schema contains an initial organization model only and never changes the database. Once configured, use a separate local or development Supabase Postgres URL. Review generated migration SQL and add tenant policies in the same migration before application. Use UUIDs, UTC timestamptz and unique public slugs. Do not reset databases, and never edit a migration that has already been applied. Test backup restoration before a production rollout.

## Migrations

1. `202612190001_accounts` created the first private 3-role staff model, players with private IDs, squads, rosters, organizations and tournaments.
2. `202612270001_scoped_roles` replaces it with the scoped role model and migrates data in place, deleting nothing:
   - `staff_accounts` becomes `accounts` (one row per signed-up user, created by a trigger on `auth.users`). The old role stays in `legacy_staff_role` as history only. Existing auth users get accounts.
   - Old Super Admin → `platform_roles` super_admin. Old Admin → Platform Staff with the users, organizations, tournaments, players and audit modules.
   - Old Organizer and organization owner → Organization Admin of the organizations they created, Tournament Admin of the tournaments they created and Squad Leader of the squads they created. `organizations.owner_user_id` is renamed `created_by` and kept as history.
3. `202612280001_competition_tools` adds the competition tools without changing existing data. See [Competition tools](COMPETITION_TOOLS.md):
   - `matches` gains stage, group, bracket round and position, series length, winner and next-match links; its squads may be empty while a bracket slot waits, and its status adds `bye`. New table `tournament_groups`.
   - `announcements` for platform, organization and tournament news.
   - `logo_path` and `banner_path` columns on `organizations`, `logo_path` on `squads`, `banner_path` on `tournaments`, the `match_evidence` table, and the `media` and `evidence` Storage buckets with their policies.
   - `support_tickets` and `support_messages`.
   - `ranking_seasons`, `ranking_entries` and `ranking_adjustments`.
   - Analytics functions for the platform, organizations, tournaments and squads.

## Role and competition tables

`accounts`, `platform_roles` (exactly one super_admin), `organization_members` (Organization Admins), `tournament_staff` (Tournament Admins and Referees, optionally per match), `squad_leaders`, `squad_invites`, `tournament_registrations`, `matches`, `match_results` (private until published), `match_reports`, `hosting_requests` and `hosting_entitlements`. `player_profiles.user_id` links a profile to its player's account; profiles created by staff have none.

Competition tables: `tournament_groups`, `announcements`, `match_evidence`, `support_tickets`, `support_messages`, `ranking_seasons`, `ranking_entries` and `ranking_adjustments`.

Run `node tests/accounts-db.mjs` to apply every migration to an isolated in-memory PostgreSQL and check the data migration, every role boundary, organization isolation and visitor read-only access.
