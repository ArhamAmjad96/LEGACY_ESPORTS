# Connect a Supabase project (3-role private staff auth)

Legacy Esports has **no public player or squad self-registration**. Only three staff roles can sign in via `/login`: **Super Admin** (1 active account), **Admin**, and **Organizer**.

## 1. Create and configure the Supabase project
1. Create a Supabase project. Enable **Email** under **Authentication → Providers**, and disable public signups (**Authentication → Providers → Email → disable "Allow new users to sign up"** or manage users strictly from **Authentication → Users**).
2. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `LEGACY_SITE_URL=http://127.0.0.1:3100`. Never put the service-role key or `DATABASE_URL` inside the web app.
3. Set `DATABASE_URL` in your local shell to the direct or session-pooled PostgreSQL connection string and run:
   ```powershell
   pnpm.cmd --filter @legacy/database exec prisma migrate deploy
   ```
4. In **Supabase → Authentication → URL Configuration**, set **Site URL** to `http://127.0.0.1:3100` (or your live Vercel URL) and allow:
   - `<origin>/auth/confirm`
   - `<origin>/auth/confirm?type=recovery`
   - `<origin>/auth/confirm?type=invite`
5. In Supabase email templates, use token-hash links:
   - Invite user — `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`
   - Reset password — `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`

## 2. Provision your single Super Admin account
1. In **Supabase → Authentication → Users**, create your owner account (email + password, email confirmed) and copy its **User UID**.
2. In the Supabase **SQL Editor**, insert your account as the single `super_admin`:
   ```sql
   insert into public.staff_accounts (user_id, email, display_name, role)
   values ('<YOUR-SUPABASE-USER-UUID>', '<your-email>', '<Your Name>', 'super_admin');
   ```
   *(The database enforces a partial unique index `one_active_super_admin` so only one active Super Admin can exist.)*
3. Restart the web app and sign in at `/login?role=super_admin` → you'll land on `/super-admin`.

## 3. Adding Admins and Organizers
1. Create the person's login in **Supabase → Authentication → Users** (or send them an invite from Supabase Auth) and copy their **User UID**.
2. Sign in to `/super-admin` (to add **Admins** or **Organizers**) or `/admin` (to add **Organizers**), paste their UUID, email, and display name, and save.
3. They can then sign in at `/login?role=admin` or `/login?role=organizer`. You can suspend, unsuspend, or revoke their access at any time from the dashboard — suspension immediately locks them out at both the session guard and PostgreSQL RLS layers.

## 4. Vercel environment variables

The site runs on Vercel without any variables (public demo mode; `/login` previews the 3 portals while private workspaces stay locked). Once Supabase is ready, add these under **Settings → Environment Variables** (Production) and redeploy:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Full project URL, e.g. `https://your-project.supabase.co` (no quotes, not the dashboard URL). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key starting with `sb_publishable_`. Never the secret/service-role key. |
| `LEGACY_SITE_URL` | Live site address with `https://` and no trailing slash. |
| `LEGACY_DEMO` | Optional. `1` keeps sample demo content visible alongside Supabase. |

Never put `DATABASE_URL` on Vercel.

Run `node tests/accounts-db.mjs` for isolated local PostgreSQL verification of the 3-role hierarchy, suspension lockout, private data isolation, and visitor read-only access.
