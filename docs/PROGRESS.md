# Progress

Phase 1B implementation includes Supabase email login, registration, verification, password recovery, protected dashboards, editable MLBB player profiles, private game identifiers, live public directories, squad creation, roster management and organization staffing.

The player and squad dashboards use persistent records. Organizer, tournament, referee and admin dashboards use scoped assignments. Tournament management and match assignments begin in Phase 2. Profile and squad media uploads, account claiming and account suspension controls remain open.

The local PostgreSQL migration and access checks pass. Live Supabase setup and email verification await a development project. See [Supabase setup](SUPABASE_SETUP.md).

The homepage headline animates the word Legacy with a wave and a shine, and scrolling is smoothed across the site. Lint, type check, production build, browser test and database checks pass. See [Motion system](MOTION_SYSTEM.md).

The site uses the approved black, charcoal and emerald theme on public pages, account pages and dashboards. Dashboards have a sidebar. See [Design system](DESIGN_SYSTEM.md). The hero, competitor, merchandise and trophy artwork still shows gold. The theme was built from the written palette because the reference image had not arrived, so compare the two once it does.

The web app is set up for shadcn components through apps/web/components.json and the @/ import alias. The Ghost Fibers background is installed but not placed on a page yet. See [Motion system](MOTION_SYSTEM.md).

The header search covers squads, organizations and players with live results, and links to the rankings. It reads the demo records, or Supabase once configured.
