// Scoped role model. One account can hold several roles at once, each tied
// to a scope: the platform, an organization, a tournament or match, a squad,
// or the account's own player profile. The database enforces every rule;
// these helpers only decide which dashboards and controls to show.

export const staffPermissions = [
  ["users", "Users and suspensions"],
  ["organizations", "Organizations"],
  ["tournaments", "Tournaments and registrations"],
  ["hosting", "Hosting requests"],
  ["players", "Players and squads"],
  ["content", "Website content"],
  ["support", "Support requests"],
  ["rankings", "Rankings and achievements"],
  ["audit", "Audit log"],
] as const;
export type StaffPermission = (typeof staffPermissions)[number][0];
export const staffPermissionKeys = staffPermissions.map(([key]) => key) as [
  StaffPermission,
  ...StaffPermission[],
];

export type PlatformRole = "super_admin" | "platform_staff";
export type TournamentRole = "tournament_admin" | "referee";
export type ScopeRef = { id: string; slug: string; name: string };

export type Access = {
  user_id: string;
  email: string | null;
  display_name: string;
  suspended: boolean;
  platform_role: PlatformRole | null;
  permissions: StaffPermission[];
  organizations: ScopeRef[];
  tournaments: (ScopeRef & { role: TournamentRole; match_id: string | null })[];
  squads: (ScopeRef & { tag: string })[];
  player: { id: string; handle: string; display_name: string } | null;
};

export const dashboards = {
  "super-admin": { label: "Super Admin", title: "Super Admin Dashboard" },
  admin: { label: "Platform Staff", title: "Platform Staff Dashboard" },
  "org-admin": {
    label: "Organization Admin",
    title: "Organization Admin Dashboard",
  },
  "tournament-admin": {
    label: "Tournament Admin",
    title: "Tournament Admin Dashboard",
  },
  referee: { label: "Referee", title: "Referee Dashboard" },
  squad: { label: "Squad", title: "Squad Dashboard" },
  player: { label: "Player", title: "Player Dashboard" },
} as const;
export type DashboardKey = keyof typeof dashboards;
export const dashboardPaths = Object.keys(dashboards).map(
  (key) => "/" + key,
) as [string, ...string[]];

export const roleLabels: Record<string, string> = {
  super_admin: "Super Admin",
  platform_staff: "Platform Staff",
  org_admin: "Organization Admin",
  tournament_admin: "Tournament Admin",
  referee: "Referee",
  squad_leader: "Squad Leader",
  player: "Player",
};

export function can(access: Access, permission: StaffPermission) {
  return (
    access.platform_role === "super_admin" ||
    (access.platform_role === "platform_staff" &&
      access.permissions.includes(permission))
  );
}

export function tournamentAdminIds(access: Access) {
  return access.tournaments
    .filter((t) => t.role === "tournament_admin")
    .map((t) => t.id);
}

/** Dashboards this account may switch between, most senior first. */
export function dashboardsFor(access: Access): DashboardKey[] {
  const list: DashboardKey[] = [];
  if (access.platform_role === "super_admin") list.push("super-admin");
  if (access.platform_role === "platform_staff") list.push("admin");
  // Any account can create an organization and becomes its admin.
  list.push("org-admin");
  if (
    access.organizations.length ||
    tournamentAdminIds(access).length ||
    can(access, "tournaments")
  )
    list.push("tournament-admin");
  if (access.tournaments.some((t) => t.role === "referee"))
    list.push("referee");
  list.push("squad", "player");
  return list;
}

/**
 * Dashboards shown in the sidebar for this account's active role(s) and
 * onboarding preference. Purely a UI display filter — dashboardsFor() and
 * Postgres RLS/RPCs enforce actual access.
 */
export function sidebarDashboardsFor(
  access: Access,
  onboardingPath?: string | null,
): DashboardKey[] {
  if (access.platform_role === "super_admin") return dashboardsFor(access);

  const isReferee = access.tournaments.some((t) => t.role === "referee");
  const isTournamentAdmin = tournamentAdminIds(access).length > 0;
  const list: DashboardKey[] = [];

  if (access.platform_role === "platform_staff") {
    list.push("admin");
    if (access.organizations.length > 0) list.push("org-admin");
    if (
      access.organizations.length > 0 ||
      isTournamentAdmin ||
      can(access, "tournaments")
    )
      list.push("tournament-admin");
    if (isReferee) list.push("referee");
    if (access.squads.length > 0) list.push("squad");
    if (access.player) list.push("player");
    return list;
  }

  const isOrgUser =
    access.organizations.length > 0 || onboardingPath === "/org-admin";
  if (isOrgUser) {
    list.push("org-admin");
    if (access.organizations.length > 0 || isTournamentAdmin)
      list.push("tournament-admin");
    if (isReferee) list.push("referee");
    if (access.squads.length > 0) list.push("squad");
    if (access.player) list.push("player");
    return list;
  }

  if (isTournamentAdmin) list.push("tournament-admin");
  if (isReferee) list.push("referee");
  list.push("squad", "player");
  return list;
}

export function primaryDashboard(access: Access): DashboardKey {
  if (access.platform_role === "super_admin") return "super-admin";
  if (access.platform_role === "platform_staff") return "admin";
  if (access.organizations.length) return "org-admin";
  if (tournamentAdminIds(access).length) return "tournament-admin";
  if (access.tournaments.some((t) => t.role === "referee")) return "referee";
  if (access.squads.length) return "squad";
  return "player";
}

export type AccountLink = { href: string; label: string };

export function dashboardLink(
  access: Access,
  onboardingPath?: string | null,
): AccountLink {
  const base = primaryDashboard(access);
  const key =
    base === "player" && onboardingPath === "/org-admin" ? "org-admin" : base;
  return { href: "/" + key, label: dashboards[key].label };
}
