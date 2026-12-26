# USER ROLES

Legacy Esports uses a scoped role model with eight categories. One account can hold several roles at once, each tied to a scope: the platform, an organization, a tournament or match, a squad, or the account's own player profile. Organization Owner no longer exists: it was merged into Organization Admin on 2026-12-27.

- **Super Admin** (platform, exactly one account) has full platform control: all users and organizations, hosting requests and entitlements, tournaments and registrations, Platform Staff and their permissions, rankings, achievements, website content, analytics, audit logs, and suspending or restricting accounts. Only the Super Admin grants platform roles.
- **Platform Staff** (platform) use a restricted admin dashboard with only the modules the Super Admin grants: users, organizations, tournaments, hosting, players, content, support, rankings and audit. Nothing is implied beyond those modules.
- **Organization Admin** (per organization) creates and manages an organization, its profile, hosting requests and entitlements, its authorized tournaments, other Organization Admins, Tournament Admins and Referees, registrations and organization analytics. Access covers only the organizations they administer, never the whole platform.
- **Tournament Admin** (per tournament) manages assigned tournaments: settings, registration approval, schedules and matches, referee assignments, and verifying and publishing results.
- **Referee** (per tournament or single match) works assigned matches: verifies squads and rosters, records check-ins, submits results with evidence links, and reports disputes and incidents.
- **Squad Leader / Manager** (per squad) creates and manages squads, invites and removes players, sets starters and substitutes, registers squads for tournaments, tracks registration status and schedules, and transfers leadership.
- **Player** (every account) manages their own profile and game IDs, accepts or rejects squad invites, plays in tournaments with their squad, and sees their match history, rankings and achievements.
- **Visitor / Spectator** browses published tournaments, squads, players, rankings, schedules, brackets, livestreams and news without signing in. Visitors are public access, not a database role.

## How people get roles

- Signing up at `/register` creates a Player account. Sign-up only collects a name, email and password; no role can be chosen there.
- Creating a squad makes you its Squad Leader. Creating an organization makes you its Organization Admin.
- Organization Admins (and Platform Staff with the tournaments module) assign Tournament Admins. Tournament Admins and Organization Admins assign Referees to a tournament or a single match.
- Only the Super Admin grants or revokes Platform Staff and chooses their modules.

## Hierarchy

Super Admin › Platform Staff; Organization Admin › Tournament Admin, Referee; Squad Leader / Manager › Players; Visitor. The hierarchy describes responsibility and scope only. A role never inherits another role's permissions automatically, except that the Super Admin holds every Platform Staff module.

## Dashboards

Six dashboards: Super Admin (`/super-admin`), Organization Admin (`/org-admin`), Tournament Admin (`/tournament-admin`), Referee (`/referee`), Squad (`/squad`) and Player (`/player`). Platform Staff use `/admin`, a restricted version showing only their granted modules. `/dashboard` opens the account's most senior dashboard, and the sidebar switches between every dashboard the account can open. Everyone signs in through one form at `/login`.
