# Progress

Authentication and authorization use the scoped role model from 2026-12-27 (see [User roles](USER_ROLES.md) and [Permissions matrix](PERMISSIONS_MATRIX.md)). The Organization Owner role is gone and merged into Organization Admin, and the old private 3-role model (Super Admin, Admin, Organizer) is migrated in place by `202612270001_scoped_roles` without deleting users, organizations, tournaments or history.

Anyone can create a Player account at `/register`; no role can be chosen there. Everyone signs in through one form at `/login` (linked from the footer), and visitors still browse without a header Sign In link. One account can hold several roles, and the dashboard sidebar switches between them: Super Admin (`/super-admin`), Platform Staff (`/admin`, only granted modules), Organization Admin (`/org-admin`), Tournament Admin (`/tournament-admin`), Referee (`/referee`), Squad (`/squad`) and Player (`/player`). `/dashboard` opens the most senior one.

Squad Leaders create squads, invite players who accept or reject, and register for open tournaments. Organization Admins request hosting per event, which the Super Admin approves as a single entitlement, then create tournaments and assign Tournament Admins and Referees. Tournament Admins approve registrations, schedule matches and verify and publish results that Referees submit with evidence links, and Referees record check-ins and report disputes and incidents. Every rule is enforced by PostgreSQL functions and row level security, role changes are audited, the last Organization Admin and last Squad Leader are protected, and results need independent verification.

The local PostgreSQL migration and role checks pass (`node tests/accounts-db.mjs`). Live Supabase setup and email verification await a development project. See [Supabase setup](SUPABASE_SETUP.md).

On 2026-12-27 the competition tools were added by `202612280001_competition_tools` (see [Competition tools](COMPETITION_TOOLS.md)):
- Tournament managers generate round robin groups and a single elimination bracket with byes and seeding, and bracket winners advance automatically when a result is published. See [Tournament engine](TOURNAMENT_ENGINE.md).
- Platform, organization and tournament announcements, shown at `/news` and on tournament pages.
- Organization logos and banners, squad logos, tournament banners and match evidence files upload to Supabase Storage.
- Analytics for the platform (per granted module), organizations, tournaments and squads.
- Platform Staff tools: content staff post news, support staff answer support requests that players open from their dashboard, and rankings staff run seasons with a versioned points rule. See [Ranking engine](RANKING_ENGINE.md).
- Live public pages `/news`, `/rankings`, `/tournaments` and `/tournaments/<slug>/<tab>`.

Not built yet: player rankings, double elimination, Swiss and league formats, corrections after a result is published, the achievements engine, claiming a player profile that staff created, future tournament subscriptions, email notifications, and live Supabase verification (only local PGlite tests so far).

One animated GhostFibers background runs behind every page, and page sections and surfaces are see-through. The homepage hero is centered, has no photo and enters in steps; its emerald eyebrow displays a rotating quote of the day (25 competitive quotes, cycling daily in Pakistan time), "Compete. Organize." and "Build your" are white while the final emerald word cycles through "legacy.", "passion.", "future." and "story." after each wobble, followed by a seamless looping esports marquee strip right below the hero (replacing the old live match strip). Scrolling is smoothed across the site. Lint, type check, production build, browser test and database checks pass. See [Motion system](MOTION_SYSTEM.md).

The site uses the approved black, charcoal and emerald theme on public pages, account pages and dashboards. Dashboards have a sidebar. See [Design system](DESIGN_SYSTEM.md). The competitor, merchandise and trophy artwork still shows gold. The theme was built from the written palette because the reference image had not arrived, so compare the two once it does.

The web app is set up for shadcn components through apps/web/components.json and the @/ import alias. Dashboard panels were restyled without a live account, so check them once Supabase is set up.

The person deploys the web app on Vercel from master with Root Directory apps/web. apps/web/vercel.json sets the framework to Next.js, which overrides the dashboard preset. Without it Vercel looked for a server file and failed with "No entrypoint found". The NestJS API is not part of that deployment.

The first working build on Vercel answered every page with 500 FUNCTION_INVOCATION_FAILED. A production build without any variables works locally, but a badly formed NEXT_PUBLIC_SUPABASE_URL crashed the proxy and so every page. Such a value is now ignored and the site shows its demo content. The Vercel runtime log has not been seen, so the live cause is not confirmed. The variables to add later are in [Supabase setup](SUPABASE_SETUP.md).

The header search covers squads, organizations and players with live results, and links to the rankings. It reads the demo records, or Supabase once configured.

Navigation performance was optimized by removing duplicate auth/staff waterfalls (React `cache()`, local JWKS `getClaims()` for reads, skipping Supabase when no `sb-` cookie is present), streaming dashboard bodies inside `<Suspense>` with instant `useLinkStatus()` feedback, stopping `<main>` remounts across routes, and co-locating Vercel Functions in `bom1` (Mumbai) in `apps/web/vercel.json` to match the `ap-south-1` Supabase project.

The official Legacy Esports logo is now used across the site: the emblem mark appears in the sticky header, homepage marquee, Legacy Esports organization tile, header search results, dashboard sidebar and auth headers; the full lockup appears in the footer, About page, Legacy Esports organization page, account status panel and 404 page; and matching favicon, icon, apple-icon and Open Graph image files are generated under apps/web/app.
