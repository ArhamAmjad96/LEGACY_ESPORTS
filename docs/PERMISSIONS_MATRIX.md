# PERMISSIONS MATRIX

| Role | Scope | How it is granted | Can do |
| --- | --- | --- | --- |
| Visitor | Published public data | No login | Browse published tournaments, approved registrations, matches and published results, rankings, players, squads, organizations and news |
| Player | Own account and profile | Every account (sign-up at `/register`) | Edit own profile and private game IDs, accept or reject squad invites, leave a squad, view own matches and results |
| Squad Leader / Manager | One squad | Creating the squad, or added by a leader | Edit the squad, invite and remove players, set roles and starters or substitutes, register and withdraw the squad from open tournaments, add leaders, transfer leadership, see the roster's private game IDs |
| Referee | One tournament or one match | Assigned by a Tournament Admin or Organization Admin | See assigned matches and the rosters (with private game IDs) of registered squads, record check-ins, submit results with https evidence links, report disputes and incidents |
| Tournament Admin | One tournament | Assigned by an Organization Admin or Platform Staff with tournaments | Edit tournament settings, approve or reject registrations, schedule matches, assign Referees, verify, reject and publish results, read reports |
| Organization Admin | One organization | Creating the organization, or added by another of its admins | Edit the organization, add or remove its admins, request hosting, create tournaments with an entitlement, everything a Tournament Admin can do on the organization's tournaments, assign Tournament Admins and Referees |
| Platform Staff | Granted modules only | Granted by the Super Admin | users: suspend or restore non-staff accounts · organizations: manage any organization and its admins · tournaments: manage any tournament, create Legacy tournaments · hosting: review hosting requests · players: manage player profiles, squads and rosters · audit: read the audit log · content, support, rankings: reserved for those tools |
| Super Admin | Whole platform (one account) | Provisioned once in the database | Everything above, plus grant and revoke Platform Staff modules, suspend Platform Staff, set unlimited hosting, and remove or suspend the last admin of an organization |

## Rules enforced in the database

- Deny by default. Every write goes through a security definer function that checks the caller's scope, and row level security guards every read. Clients have no insert, update or delete rights on any table, so nobody can promote themselves.
- Sign-up never accepts a role. Platform roles are granted only by the Super Admin, and nobody can change their own platform role or suspend their own account.
- An organization always keeps at least one active Organization Admin. Removing or suspending the last one needs the Super Admin.
- A squad always keeps at least one Squad Leader; leaders transfer leadership instead of leaving it empty.
- A result must be verified by someone other than the person who submitted it (the Super Admin excepted) before it can be published.
- Organization Admins and Tournament Admins only see and change their own organizations and tournaments.
- Private game IDs are visible only to the player, their squad leaders, Platform Staff with the players module, and the Tournament Admins and Referees of tournaments the squad entered.
- Suspended accounts lose every private read and write immediately.
- Every role change, suspension, hosting decision, registration review and result decision is written to `audit_logs`.
