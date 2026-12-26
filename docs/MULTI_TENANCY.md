# MULTI TENANCY

Derive organization access from verified membership in `organization_members`, never from who created the organization. Scope queries by authenticated principal and organization, then tournament and match assignment in `tournament_staff`, then squad leadership in `squad_leaders`. PostgreSQL policies and security definer functions enforce every scope, and `tests/accounts-db.mjs` checks that one organization's admins cannot read or change another organization, its members, hosting requests or tournaments. Public projections exclude private documents, contacts and IDs.
