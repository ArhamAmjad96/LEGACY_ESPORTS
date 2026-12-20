# PERMISSIONS MATRIX

| Actor | Login | Allowed scope | Actions |
| --- | --- | --- | --- |
| Visitor | None | Published public data | Browse tournaments, rankings, public players, squads, organizations, and news |
| Organizer | `/login?role=organizer` | Managed content & own org/tournaments | Add/edit players + private IDs, create/manage squads & rosters, manage own org & tournaments |
| Admin | `/login?role=admin` | Platform ops & organizers | Everything Organizer can do across all orgs/tournaments + assign/suspend/revoke Organizers + view audit logs |
| Super Admin | `/login?role=super_admin` | Full platform (1 active account) | Everything Admin can do + assign/suspend/revoke Admins + full platform governance |

Deny unspecified permissions by default. Public player/squad sign-up is disabled, and suspended or non-staff accounts are rejected at both the application guard and PostgreSQL RLS layers.
