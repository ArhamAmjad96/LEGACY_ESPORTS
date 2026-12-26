# PERMISSIONS MATRIX

| Role | Scope | How it is granted | Can do |
| --- | --- | --- | --- |
| Visitor | Published public data | No login | Browse published tournaments, approved registrations, matches, published results, groups, standings and brackets, published announcements, published ranking seasons, players, squads, organizations, logos and banners |
| Player | Own account and profile | Every account (sign-up at `/register`) | Edit own profile and private game IDs, accept or reject squad invites, leave a squad, view own matches and results, open support requests (up to 5 unclosed) and reply to or close their own |
| Squad Leader / Manager | One squad | Creating the squad, or added by a leader | Edit the squad and upload its logo, invite and remove players, set roles and starters or substitutes, register and withdraw the squad from open tournaments, add leaders, transfer leadership, see the roster's private game IDs and the squad's analytics |
| Referee | One tournament or one match | Assigned by a Tournament Admin or Organization Admin | See assigned matches and the rosters (with private game IDs) of registered squads, record check-ins and submit results once both squads are known, upload and view evidence files for their matches, report disputes and incidents |
| Tournament Admin | One tournament | Assigned by an Organization Admin or Platform Staff with tournaments | Edit tournament settings and upload its banner, approve or reject registrations, generate and reset groups and the bracket, schedule matches and set series length, assign Referees, verify, reject and publish results, read reports and evidence, post tournament announcements, see tournament analytics |
| Organization Admin | One organization | Creating the organization, or added by another of its admins | Edit the organization and upload its logo and banner, add or remove its admins, request hosting, create tournaments with an entitlement, everything a Tournament Admin can do on the organization's tournaments, assign Tournament Admins and Referees, post organization announcements, see organization analytics |
| Platform Staff | Granted modules only | Granted by the Super Admin | users: suspend or restore non-staff accounts · organizations: manage any organization, its admins, media and announcements · tournaments: manage any tournament, create Legacy tournaments · hosting: review hosting requests · players: manage player profiles, squads and rosters · content: post platform announcements (news) · support: read and answer every support request and change its status · rankings: manage ranking seasons, recompute tables and add adjustments · audit: read the audit log · platform analytics only for the modules held |
| Super Admin | Whole platform (one account) | Provisioned once in the database | Everything above, including every module and full platform analytics, plus grant and revoke Platform Staff modules, suspend Platform Staff, set unlimited hosting, and remove or suspend the last admin of an organization |

## Rules enforced in the database

- Deny by default. Every write goes through a security definer function that checks the caller's scope, and row level security guards every read. Clients have no insert, update or delete rights on any table, so nobody can promote themselves.
- Sign-up never accepts a role. Platform roles are granted only by the Super Admin, and nobody can change their own platform role or suspend their own account.
- An organization always keeps at least one active Organization Admin. Removing or suspending the last one needs the Super Admin.
- A squad always keeps at least one Squad Leader; leaders transfer leadership instead of leaving it empty.
- A result must be verified by someone other than the person who submitted it (the Super Admin excepted) before it can be published.
- Organization Admins and Tournament Admins only see and change their own organizations and tournaments.
- Private game IDs are visible only to the player, their squad leaders, Platform Staff with the players module, and the Tournament Admins and Referees of tournaments the squad entered.
- Suspended accounts lose every private read and write immediately.
- Every role change, suspension, hosting decision, registration review and result decision is written to `audit_logs`, and so are stage generation and resets, announcements, media changes, evidence, support status changes and ranking changes.
- Groups, brackets and announcements follow the tournament and organization scopes above. Platform announcements need the content module.
- Uploads are checked twice: Storage policies decide who can upload to each folder, and `set_media` and `add_match_evidence` check the path and scope again. Evidence is private to the match's Referees and tournament managers.
- Analytics functions return only data inside the caller's scope; platform analytics include only the sections for modules the caller holds.
- Support requests are visible only to the requester and to staff with the support module.
- Ranking adjustments and draft seasons are visible only to rankings staff. See [Competition tools](COMPETITION_TOOLS.md).
