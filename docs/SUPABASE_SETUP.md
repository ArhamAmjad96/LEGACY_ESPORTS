# Connect a Supabase project (scoped roles)

Anyone can create a **Player** account at `/register`. Every other role is scoped and granted inside the site: creating a squad or an organization makes you its Squad Leader or Organization Admin, Organization Admins assign Tournament Admins and Referees, and only the **Super Admin** grants Platform Staff. No role can be picked at sign-up. See [User roles](USER_ROLES.md).

## 1. Create and configure the Supabase project
1. Create a Supabase project. Enable **Email** under **Authentication → Providers** and keep **Allow new users to sign up** turned on, so players can register. (This replaces the old step that turned sign-ups off.)
2. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `LEGACY_SITE_URL=http://127.0.0.1:3100`. Never put the service-role key or `DATABASE_URL` inside the web app.
3. Set `DATABASE_URL` in your local shell to the direct or session-pooled PostgreSQL connection string and run:
   ```powershell
   pnpm.cmd --filter @legacy/database exec prisma migrate deploy
   ```
   This applies `202612190001_accounts`, `202612270001_scoped_roles` and `202612280001_competition_tools`, skipping any already applied. The role migration converts the old Super Admin, Admin and Organizer accounts in place and deletes nothing. Never reset the database.
4. In **Supabase → Authentication → URL Configuration**, set **Site URL** to `http://127.0.0.1:3100` (or your live Vercel URL) and allow:
   - `<origin>/auth/confirm`
   - `<origin>/auth/confirm?type=recovery`
   - `<origin>/auth/confirm?type=invite`
5. In Supabase email templates, use token-hash links:
   - Confirm signup — `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - Invite user — `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
   - Reset password — `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`

## 2. Check the Storage buckets
The competition tools migration creates two buckets and their access policies, so there is nothing to click:

| Bucket | Access | Limit | File types |
| --- | --- | --- | --- |
| `media` | Public (logos and banners) | 2 MB | PNG, JPEG, WebP |
| `evidence` | Private (match evidence) | 10 MB | PNG, JPEG, WebP, PDF |

To check them, open **Supabase → Storage**: both buckets should be listed, `media` marked public. Under **Storage → Policies** you should see the upload and read policies on `storage.objects` for each bucket. Files go straight from the browser to Storage and the site then records the path, so Vercel and Next.js need no larger request body limit. Evidence is opened through signed links that expire after 10 minutes.

## 3. Make yourself the Super Admin
If you provisioned a Super Admin before the role migration, that account stays Super Admin and you can skip this. Otherwise:
1. Create your account at `/register` and confirm the email.
2. In **Supabase → Authentication → Users**, copy your **User UID**.
3. In the Supabase **SQL Editor**, run:
   ```sql
   insert into public.platform_roles (user_id, role)
   values ('<YOUR-SUPABASE-USER-UUID>', 'super_admin');
   ```
   The database allows exactly one Super Admin.
4. Sign in at `/login`. You land on `/super-admin`.

## 4. Adding Platform Staff and other roles
1. The person creates their own account at `/register` first.
2. **Platform Staff:** on `/super-admin`, enter their account email and tick the modules they may use (users, organizations, tournaments, hosting, players, content, support, rankings, audit). They then see only those modules on `/admin`.
3. **Organization Admins, Tournament Admins, Referees and Squad Leaders** are added by email from the Organization Admin, Tournament Admin and Squad dashboards by people who already manage that organization, tournament or squad.
4. The Super Admin, or Platform Staff with the users module, can suspend or restore accounts. Suspension locks the account out at both the session check and PostgreSQL row level security. Only the Super Admin can suspend Platform Staff or the last active admin of an organization.

## 5. Vercel environment variables

The site runs on Vercel without any variables (public demo mode; `/login` and `/register` show the forms while private dashboards stay locked). Once Supabase is ready, add these under **Settings → Environment Variables** (Production) and redeploy:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Full project URL, e.g. `https://your-project.supabase.co` (no quotes, not the dashboard URL). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key starting with `sb_publishable_`. Never the secret/service-role key. |
| `LEGACY_SITE_URL` | Live site address with `https://` and no trailing slash. |
| `LEGACY_DEMO` | Optional. `1` keeps sample demo content visible alongside Supabase. |

Never put `DATABASE_URL` on Vercel.

Run `node tests/accounts-db.mjs` for isolated local PostgreSQL verification of every migration, including the competition tools (groups, brackets, announcements, uploads, analytics, support and rankings), the role migration, sign-up as Player, self-promotion blocking, organization isolation, hosting entitlements, last-admin protection, tournament, referee, squad and player permissions, private ID visibility and visitor read-only access.
