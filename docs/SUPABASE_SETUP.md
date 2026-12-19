# Connect a development Supabase project

1. Use a dedicated Supabase development project. Set Email as an enabled sign-in provider and enable email confirmation. For development email delivery, use your own test inbox or a local Supabase mail catcher.
2. Copy `apps/web/.env.example` to `apps/web/.env.local`. Fill in the project URL and publishable key from Supabase Connect. Keep the service-role key out of the application. The web app uses the signed-in user's session and PostgreSQL policies.
3. Set `DATABASE_URL` in your shell to the direct or session-pooled PostgreSQL connection string for that development project. Verify the project reference and run `pnpm.cmd --filter @legacy/database exec prisma migrate deploy`. The versioned SQL migration uses Supabase's existing `auth` schema and API roles. Use a new project or review existing tables before applying. Prisma deploy is the authoritative migration command.
4. In Supabase Auth URL Configuration set Site URL to `http://127.0.0.1:3100`. Allow `http://127.0.0.1:3100/auth/confirm` and `http://127.0.0.1:3100/auth/confirm?type=recovery` as redirect URLs. Keep `LEGACY_SITE_URL` aligned with the browser origin used for login.
5. In the Supabase email templates, use these anchor targets. Token-hash links also support opening the email on a different device.
   - Confirm signup — `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - Reset password — `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
6. Restart the web app. Register two test accounts, confirm them, and create MLBB profiles with distinct player and server IDs. Create a squad as the first user and invite the second by handle. Accept from the second dashboard. Check the public squad page in a signed-out browser. Verify password recovery and sign-out with your test inbox.

The platform administrator role is provisioned by a trusted Supabase operator. Insert the verified user's Supabase UUID into `public.platform_staff` with role `super_admin` or `staff` through the development database console. Organization owners assign scoped staff roles from the organizer dashboard.

Fictional homepage and competition fixtures are disabled by default when Supabase is configured. You can explicitly opt in on a local environment with `LEGACY_DEMO=1`. The player, squad and organization directories use live records whenever Supabase is configured.

## Vercel environment variables

The site runs on Vercel without any variables. It shows the demo content, login and registration say that accounts aren't connected, and dashboards stay locked. A Supabase address that isn't a full `https://` URL is ignored in the same way, and the server log names the variable to fix.

Once the Supabase project is ready, add these under Settings → Environment Variables for Production, then create a new deployment. The `NEXT_PUBLIC_` values are built into the site, so an existing deployment does not pick them up.

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | The project URL, such as `https://your-project.supabase.co`. No quotes, and not the dashboard address. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The publishable key, which starts with `sb_publishable_`. Never the secret or service-role key. |
| `LEGACY_SITE_URL` | The live site address with `https://` and no slash at the end. Account emails link to it. |
| `LEGACY_DEMO` | Optional. `1` keeps the sample tournaments visible after Supabase is connected. |

Add the live address and its `/auth/confirm` page to the Supabase Site URL and redirect URLs as in step 4. Never put `DATABASE_URL` on the web project, because the site does not use it.

Run `node tests/accounts-db.mjs` for the isolated PostgreSQL migration and access checks. This test simulates Supabase database roles and does not contact a project or send email.

See [Supabase's Next.js Auth guide](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs).
