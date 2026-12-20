# Progress

Phase 1B implementation includes Supabase email login, registration, verification, password recovery, protected dashboards, editable MLBB player profiles, private game identifiers, live public directories, squad creation, roster management and organization staffing.

The player and squad dashboards use persistent records. Organizer, tournament, referee and admin dashboards use scoped assignments. Tournament management and match assignments begin in Phase 2. Profile and squad media uploads, account claiming and account suspension controls remain open.

The local PostgreSQL migration and access checks pass. Live Supabase setup and email verification await a development project. See [Supabase setup](SUPABASE_SETUP.md).

One animated GhostFibers background runs behind every page, and page sections and surfaces are see-through. The homepage hero is centered, has no photo and enters in steps; its emerald eyebrow displays a rotating quote of the day (25 competitive quotes, cycling daily in Pakistan time), "Compete. Organize." and "Build your" are white while the final emerald word cycles through "legacy.", "passion.", "future." and "story." after each wobble, followed by a seamless looping esports marquee strip right below the hero (replacing the old live match strip). Scrolling is smoothed across the site. Lint, type check, production build, browser test and database checks pass. See [Motion system](MOTION_SYSTEM.md).

The site uses the approved black, charcoal and emerald theme on public pages, account pages and dashboards. Dashboards have a sidebar. See [Design system](DESIGN_SYSTEM.md). The competitor, merchandise and trophy artwork still shows gold. The theme was built from the written palette because the reference image had not arrived, so compare the two once it does.

The web app is set up for shadcn components through apps/web/components.json and the @/ import alias. Dashboard panels were restyled without a live account, so check them once Supabase is set up.

The person deploys the web app on Vercel from master with Root Directory apps/web. apps/web/vercel.json sets the framework to Next.js, which overrides the dashboard preset. Without it Vercel looked for a server file and failed with "No entrypoint found". The NestJS API is not part of that deployment.

The first working build on Vercel answered every page with 500 FUNCTION_INVOCATION_FAILED. A production build without any variables works locally, but a badly formed NEXT_PUBLIC_SUPABASE_URL crashed the proxy and so every page. Such a value is now ignored and the site shows its demo content. The Vercel runtime log has not been seen, so the live cause is not confirmed. The variables to add later are in [Supabase setup](SUPABASE_SETUP.md).

The header search covers squads, organizations and players with live results, and links to the rankings. It reads the demo records, or Supabase once configured.

The official Legacy Esports logo is now used across the site: the emblem mark appears in the sticky header, homepage marquee, Legacy Esports organization tile, header search results, dashboard sidebar and auth headers; the full lockup appears in the footer, About page, Legacy Esports organization page, account status panel and 404 page; and matching favicon, icon, apple-icon and Open Graph image files are generated under apps/web/app.
