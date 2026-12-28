import Link from "next/link";
import {
  dashboards,
  roleLabels,
  sidebarDashboardsFor,
  type Access,
  type DashboardKey,
} from "../../lib/access";
import { AccountForm } from "./form";
import { DashboardLink } from "./nav-link";
import { NameAndSlug } from "./slug-input";

export type Person = {
  user_id: string;
  display_name: string;
  email: string | null;
  role: string;
  match_id: string | null;
  suspended: boolean;
  detail: string;
};
export type AuditRow = {
  id: string;
  actor_role: string;
  action: string;
  target: string;
  details: string;
  created_at: string;
};
export const tournamentStatuses = [
  "Registration Open",
  "Upcoming",
  "Ongoing",
  "Completed",
];

export function Panel({
  title,
  path,
  access,
  onboardingPath,
  children,
}: {
  title: string;
  path?: string;
  access?: Access;
  onboardingPath?: string | null;
  children: React.ReactNode;
}) {
  const body = (
    <>
      <div className="heading">
        <h1>{title}</h1>
      </div>
      {children}
    </>
  );
  return path && access ? (
    <section className="section account dashboard">
      <DashboardNav
        path={path}
        access={access}
        onboardingPath={onboardingPath}
      />
      <div className="dashboard-main">{body}</div>
    </section>
  ) : (
    <section className="section account">{body}</section>
  );
}

/** Sidebar with a link to every dashboard relevant to this account's roles. */
function DashboardNav({
  path,
  access,
  onboardingPath,
}: {
  path: string;
  access: Access;
  onboardingPath?: string | null;
}) {
  const current = path.split("/")[1] as DashboardKey;
  const links: [string, string][] = sidebarDashboardsFor(
    access,
    onboardingPath,
  ).map((key) => [dashboards[key].label, "/" + key]);
  links.push(["Change password", "/reset-password"]);
  return (
    <nav className="account-nav" aria-label="Your dashboards">
      <Link href="/" className="account-brand">
        <img
          src="/logo-mark.webp"
          alt=""
          width={452}
          height={512}
          aria-hidden
        />
        <span>Legacy Esports</span>
      </Link>
      <div className="staff-meta">
        <strong>{access.display_name}</strong>
        <span className="role-badge">
          {dashboards[current]?.label ?? "Account"}
        </span>
      </div>
      {links.map(([label, href]) => (
        <DashboardLink key={href} href={href} active={path === href}>
          {label}
        </DashboardLink>
      ))}
      <div className="account-nav-footer">
        <AccountForm action="logout" label="Log out" />
      </div>
    </nav>
  );
}

export function Line({
  name,
  label,
  value = "",
  pattern,
  max = 50,
  required = true,
  placeholder,
  type = "text",
}: {
  name: string;
  label: string;
  value?: string;
  pattern?: string;
  max?: number;
  required?: boolean;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        pattern={pattern}
        maxLength={max}
        placeholder={placeholder}
      />
    </label>
  );
}

export function EmailLine({ label = "Account email" }: { label?: string }) {
  return (
    <Line
      name="email"
      label={label}
      type="email"
      max={120}
      placeholder="name@example.com"
    />
  );
}

export function Bio({
  value = "",
  label = "About",
  placeholder,
}: {
  value?: string;
  label?: string;
  placeholder?: string;
}) {
  return (
    <label>
      {label}
      <textarea
        name="bio"
        maxLength={500}
        defaultValue={value}
        placeholder={placeholder}
      />
    </label>
  );
}

export function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

export function Button({
  action,
  label,
  from,
  fields,
}: {
  action: string;
  label: string;
  from: string;
  fields: Record<string, string>;
}) {
  return (
    <AccountForm action={action} label={label}>
      <Hidden name="from" value={from} />
      {Object.entries(fields).map(([k, v]) => (
        <Hidden key={k} name={k} value={v} />
      ))}
    </AccountForm>
  );
}

export function Badge({
  children,
  muted,
}: {
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <span className={muted ? "role-badge suspended" : "role-badge"}>
      {children}
    </span>
  );
}

export function PeopleList({
  people,
  empty,
  remove,
}: {
  people: Person[];
  empty: string;
  remove?: (p: Person) => React.ReactNode;
}) {
  if (!people.length) return <p>{empty}</p>;
  return (
    <div className="staff-list">
      {people.map((p) => (
        <article
          key={p.user_id + p.role + (p.match_id ?? "")}
          className="account-tile staff-row"
        >
          <div>
            <h3>{p.display_name}</h3>
            <p>
              {p.email ?? "No email"} ·{" "}
              <Badge>{roleLabels[p.role] ?? p.role}</Badge>{" "}
              {p.match_id && <Badge>One match</Badge>}{" "}
              {p.suspended && <Badge muted>Suspended</Badge>}
              {p.detail ? ` · ${p.detail.replaceAll(",", ", ")}` : ""}
            </p>
          </div>
          {remove && <div className="actions">{remove(p)}</div>}
        </article>
      ))}
    </div>
  );
}

export function AuditList({ rows }: { rows: AuditRow[] }) {
  if (!rows.length) return <p>No activity recorded yet.</p>;
  return (
    <ul className="audit-list">
      {rows.map((row) => (
        <li key={row.id}>
          <strong>{row.action}</strong> ·{" "}
          {roleLabels[row.actor_role] ?? row.actor_role} → {row.target}
          {row.details ? ` (${row.details})` : ""}
        </li>
      ))}
    </ul>
  );
}

export function DataError() {
  return (
    <p role="alert">
      Could not load this data. Check your Supabase connection and database
      migrations, then try again.
    </p>
  );
}

export function Saved({ show, text = "Saved." }: { show: boolean; text?: string }) {
  return show ? <p role="status">{text}</p> : null;
}

export function WorkspaceSkeleton() {
  return (
    <div
      className="workspace-skeleton"
      role="status"
      aria-label="Loading workspace"
    >
      <div className="grid3 staff-stats">
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
      </div>
      <div className="skeleton sk-panel" />
      <div className="skeleton sk-row" />
      <div className="skeleton sk-row" />
    </div>
  );
}

export function Stat({
  label,
  value,
  href,
}: {
  label: string;
  value: React.ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <small>{label}</small>
      <h3>{value}</h3>
    </>
  );
  return href ? (
    <Link className="account-tile" href={href}>
      {body}
    </Link>
  ) : (
    <div className="account-tile">{body}</div>
  );
}

export function TournamentForm({
  from,
  orgs,
  allowUnassigned,
  tournament,
  selected,
  submitLabel,
}: {
  from: string;
  orgs: { id: string; name: string }[];
  allowUnassigned: boolean;
  tournament?: {
    id: string;
    slug: string;
    name: string;
    game: string;
    status: string;
    prize_pool: string;
    max_squads: number;
    starts_on: string | null;
    description: string;
    published: boolean;
    organization_id: string | null;
  };
  selected?: string;
  submitLabel?: string;
}) {
  const t = tournament;
  return (
    <AccountForm
      action="save-tournament"
      label={
        submitLabel ?? (t ? "Save tournament settings" : "Create tournament")
      }
    >
      <Hidden name="from" value={from} />
      {t && <Hidden name="id" value={t.id} />}
      {selected && <Hidden name="t" value={selected} />}
      {t ? (
        <div className="grid2">
          <Line name="name" label="Tournament name" max={80} value={t.name} />
          <Hidden name="slug" value={t.slug} />
        </div>
      ) : (
        <NameAndSlug
          nameLabel="Tournament name"
          nameMax={80}
          namePlaceholder="Winter Clash 2026"
          slugLabel="URL slug"
          slugPattern="[a-z0-9][a-z0-9\-]{2,49}"
          slugMax={50}
          slugPlaceholder="winter-clash-2026"
        />
      )}
      <div className="grid3">
        <Line
          name="game"
          label="Game title"
          value={t?.game ?? "Mobile Legends: Bang Bang"}
          max={60}
        />
        <label>
          Status
          <select name="status" defaultValue={t?.status ?? "Registration Open"}>
            {tournamentStatuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Organization
          <select name="org" defaultValue={t?.organization_id ?? orgs[0]?.id ?? ""}>
            {allowUnassigned && (
              <option value="">Legacy Esports (no organization)</option>
            )}
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid3">
        <Line
          name="prize"
          label="Prize pool (optional)"
          max={40}
          required={false}
          value={t?.prize_pool}
          placeholder="PKR 200,000"
        />
        <Line
          name="max_squads"
          label="Max squads"
          type="number"
          value={String(t?.max_squads ?? 16)}
          max={3}
        />
        <Line
          name="starts_on"
          label="Start date (optional)"
          type="date"
          required={false}
          value={t?.starts_on ?? ""}
        />
      </div>
      <label>
        Visibility
        <select name="published" defaultValue={String(t?.published ?? false)}>
          <option value="false">Private draft (staff only)</option>
          <option value="true">Published (publicly viewable)</option>
        </select>
      </label>
      <label>
        Description
        <textarea
          name="description"
          maxLength={1000}
          defaultValue={t?.description}
        />
      </label>
    </AccountForm>
  );
}
