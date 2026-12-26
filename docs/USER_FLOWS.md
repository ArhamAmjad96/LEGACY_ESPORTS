# USER FLOWS

Spectator → `/news` announcements → `/tournaments` → a tournament's overview, participants, groups and standings, bracket, schedule and announcements → published results → `/rankings`. No sign-in needed.

Player → Create account at `/register` (name, email, password; no role choice) → confirm email → Player dashboard → save profile and private game ID → accept or reject squad invites → see squad, schedule and match history → open a support request and follow the replies in the dashboard (no email is sent).

Squad Leader → Squad dashboard → create squad (becomes its leader, and its captain if they have a profile) → invite players by handle → players accept → reach five active players → register for a published tournament with Registration Open → track pending, approved or rejected status → see the schedule and squad analytics. Leaders upload the squad logo. Leadership can be shared with managers or transferred.

Organization Admin → Organization Admin dashboard → create organization (becomes its admin) → request hosting for an event → Super Admin approves → create the tournament, which uses that one entitlement → assign Tournament Admins and Referees → upload the organization logo and banner → post organization announcements → follow organization analytics → add or remove other Organization Admins (the last one stays).

Tournament Admin → Tournament Admin dashboard → pick a tournament → edit settings and upload the banner → approve or reject registrations → generate groups (round robin) and then a single elimination bracket, or schedule custom matches between approved squads → set match times and series length → assign Referees to the tournament or a single match → verify, then publish, results submitted by referees (bracket winners advance automatically) → review dispute and incident reports and evidence files → post tournament announcements → follow tournament analytics. A stage can be reset only before any of its results are submitted.

Referee → Referee dashboard → assigned match → verify both rosters and game IDs → record check-ins → submit the score with an evidence link or upload evidence files (PNG, JPEG, WebP or PDF up to 10 MB) → a different person (Tournament Admin or Organization Admin) verifies → published result.

Super Admin → Super Admin dashboard → platform analytics → grant Platform Staff modules → review hosting requests → suspend or restore accounts → post platform announcements → answer support requests → manage ranking seasons → read the audit log.

Platform Staff → `/admin` → only the granted modules: content staff post news to `/news`, support staff answer and close support requests, rankings staff create a season with its points rule, recompute the table from published results and add adjustments with a reason, then publish it to `/rankings`.
