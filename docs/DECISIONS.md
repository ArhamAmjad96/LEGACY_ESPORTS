# DECISIONS

Confirmed MLBB only, local preview first, no deployment. Approved global colors since 2026-12-20 are Black, Charcoal Grey and Emerald Green at about 45/35/15 with 5% white. They replace the ivory and gold themes on every page. The GhostFibers animation is the only site background, and the homepage hero is centered without a photo, both since 2026-12-20. Squads, Organizations, Players and Rankings are found through the header search, not the menu. Alternate loopback ports 3100 and 4100 avoid another local project. Demo dates use Pakistan time. The official Legacy Esports logo (full lockup, emblem mark, app icons and Open Graph card) replaced the temporary vector mark across the site on 2026-12-20. Pending decisions include social links, ranking rules, legal content, retention and service credentials.

## Roles and permissions (2026-12-27)

- Confirmed by the person: the Organization Owner role is removed completely and merged into Organization Admin. Organizations are run by one or more Organization Admins; the creator is kept only as history (`organizations.created_by`). Never reintroduce an owner role.
- The private 3-role staff model (Super Admin, Admin, Organizer) is replaced by the scoped 8-role model: Super Admin, Platform Staff, Organization Admin, Tournament Admin, Referee, Squad Leader / Manager, Player and Visitor. The old Admin becomes Platform Staff with explicit modules, and the old Organizer becomes Organization Admin of their organizations, Tournament Admin of their tournaments and Squad Leader of their squads.
- Public player sign-up is now allowed and replaces the earlier decision of no player or squad self-registration. Every new account is a Player; roles can never be chosen at sign-up, and Super Admin and Platform Staff are granted only by the Super Admin.
- One account can hold several scoped roles and switches between their dashboards.
- Roles are enforced in PostgreSQL functions and row level security, not only in the interface.

## Competition tools (2026-12-27)

- No official ranking formula is approved, so each ranking season stores its own points for a win, draw and loss with a `rules_version` that rises whenever they change. Rankings staff set it, only published results from published tournaments count, and every manual adjustment needs a reason.
- Group stages score 3 points for a win, 1 for a draw and 0 for a loss, then score difference and score for. Bracket matches cannot end in a draw.
- Logos, banners and evidence upload straight from the browser to Supabase Storage. Storage policies and the database both check the fixed per-item path and the uploader's scope, and evidence stays private behind short-lived signed links.
- Support requests are handled inside the site only. No email or other notification is sent.
