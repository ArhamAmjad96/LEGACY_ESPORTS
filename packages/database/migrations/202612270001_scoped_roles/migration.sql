-- Scoped role model for Legacy Esports.
--
-- Roles: Super Admin and Platform Staff (platform level), Organization Admin
-- (organization level), Tournament Admin and Referee (tournament or match
-- level), Squad Leader / Manager (squad level) and Player (every account).
-- Visitors stay anonymous and only read published data.
--
-- Replaces the private 3-role staff model (super_admin, admin, organizer) and
-- the organization owner concept (organizations.owner_user_id). Existing data
-- is migrated in place: no users, organizations, tournaments, squads, players
-- or audit history are deleted, and the database is not reset.
--   super_admin           -> platform_roles 'super_admin'
--   admin                 -> platform_roles 'platform_staff' with the modules
--                            the old Admin role could use
--   organizer / org owner -> Organization Admin of the organizations they
--                            owned, Tournament Admin of the tournaments they
--                            created and Squad Leader of the squads they created
-- Every write goes through a security definer function that checks the
-- caller's scope, and every role change is written to audit_logs.

-- 0. Retire policies and functions that used the old role model.
drop policy roster_staff on public.squad_memberships;
drop policy tournament_staff on public.tournaments;
drop policy private_ids_staff on public.player_private_ids;
drop policy staff_read on public.staff_accounts;
drop policy audit_admin_read on public.audit_logs;
drop function public.manage_staff(text,uuid,text,text,text);
drop function public.save_player(text,text,text,text,text,text,text,text);
drop function public.create_squad(text,text,text,text);
drop function public.manage_squad(uuid,text,text,text,text);
drop function public.create_organization(text,text,text);
drop function public.manage_organization(uuid,text,text);
drop function public.save_tournament(text,text,uuid,text,text,text,int,date,text,boolean);
drop function public.current_staff_role();

-- 1. Accounts: one row per signed-up user. The old staff_accounts rows keep
--    their ids, names, emails, suspension and creator; the old role is kept
--    as history only and is never used for authorization.
alter table public.staff_accounts rename to accounts;
alter table public.accounts rename constraint staff_accounts_pkey to accounts_pkey;
alter table public.accounts rename constraint staff_accounts_email_key to accounts_email_key;
alter table public.accounts rename constraint staff_accounts_email_check to accounts_email_check;
alter table public.accounts rename constraint staff_accounts_display_name_check to accounts_display_name_check;
alter table public.accounts rename constraint staff_accounts_user_id_fkey to accounts_user_id_fkey;
alter table public.accounts rename constraint staff_accounts_created_by_fkey to accounts_created_by_fkey;
alter table public.accounts drop constraint staff_accounts_role_check;
alter table public.accounts rename column role to legacy_staff_role;
alter table public.accounts alter column legacy_staff_role drop not null;
alter table public.accounts alter column email drop not null;
drop index public.one_active_super_admin;
comment on column public.accounts.legacy_staff_role is
  'Role under the retired 3-role staff model (super_admin, admin, organizer). History only.';

create function public.account_name(p_email text, p_meta jsonb)
returns text language sql immutable set search_path = '' as $$
  select case when char_length(trim(n)) between 2 and 50 then trim(n) else 'Player' end
  from (
    select left(coalesce(
      nullif(trim(p_meta->>'display_name'), ''),
      nullif(trim(split_part(coalesce(p_email, ''), '@', 1)), ''),
      'Player'), 50) as n
  ) s
$$;

-- Accounts for people who already signed in through Supabase Auth.
insert into public.accounts(user_id, email, display_name)
select u.id,
       case when exists (select 1 from public.accounts a where a.email = lower(u.email))
            then null else lower(u.email) end,
       public.account_name(u.email, u.raw_user_meta_data)
from auth.users u
where not exists (select 1 from public.accounts a where a.user_id = u.id);

-- Every new sign-up gets an account, which makes them a Player. Sign-up
-- metadata only supplies a display name: roles can never be chosen there.
create function public.handle_new_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.accounts(user_id, email, display_name)
  values (
    new.id,
    case when exists (select 1 from public.accounts where email = lower(new.email))
         then null else lower(new.email) end,
    public.account_name(new.email, new.raw_user_meta_data)
  )
  on conflict (user_id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_account();

-- 2. Platform roles: Super Admin (exactly one) and Platform Staff with
--    explicitly granted modules.
create function public.staff_permission_keys()
returns text[] language sql immutable set search_path = '' as $$
  select array['users','organizations','tournaments','hosting','players','content','support','rankings','audit']::text[]
$$;

create table public.platform_roles (
  user_id uuid primary key references public.accounts(user_id) on delete cascade,
  role text not null check (role in ('super_admin','platform_staff')),
  permissions text[] not null default '{}'
    check (permissions <@ public.staff_permission_keys()),
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  check (role = 'platform_staff' or permissions = '{}')
);
create unique index one_super_admin on public.platform_roles((true)) where role = 'super_admin';

insert into public.platform_roles(user_id, role, permissions, granted_by, granted_at)
select user_id, 'super_admin', '{}', created_by, created_at
from public.accounts
where legacy_staff_role = 'super_admin' and not suspended;

insert into public.platform_roles(user_id, role, permissions, granted_by, granted_at)
select user_id, 'platform_staff',
       array['users','organizations','tournaments','players','audit'], created_by, created_at
from public.accounts
where legacy_staff_role = 'admin';

-- 3. Organizations: the owner column becomes creator history, and
--    Organization Admins are explicit memberships.
alter table public.organizations rename column owner_user_id to created_by;
alter table public.organizations rename constraint organizations_owner_user_id_fkey to organizations_created_by_fkey;
alter table public.organizations add column unlimited_hosting boolean not null default false;
comment on column public.organizations.created_by is
  'Account that created the organization. History only, never used for access.';

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  role text not null default 'org_admin' check (role = 'org_admin'),
  added_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user on public.organization_members(user_id);

insert into public.organization_members(organization_id, user_id, added_by, created_at)
select id, created_by, created_by, created_at
from public.organizations
where created_by is not null;

-- 4. Tournament and match assignments.
create table public.tournament_staff (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  role text not null check (role in ('tournament_admin','referee')),
  match_id uuid,
  assigned_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check (role = 'referee' or match_id is null),
  unique nulls not distinct (tournament_id, user_id, role, match_id)
);
create index tournament_staff_user on public.tournament_staff(user_id);

insert into public.tournament_staff(tournament_id, user_id, role, assigned_by, created_at)
select t.id, t.created_by, 'tournament_admin', t.created_by, t.created_at
from public.tournaments t
join public.accounts a on a.user_id = t.created_by
where a.legacy_staff_role = 'organizer';

-- 5. Squad Leaders / Managers and player accounts.
create table public.squad_leaders (
  squad_id uuid not null references public.squads(id) on delete cascade,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  added_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);
create index squad_leaders_user on public.squad_leaders(user_id);

insert into public.squad_leaders(squad_id, user_id, added_by, created_at)
select s.id, s.created_by, s.created_by, s.created_at
from public.squads s
join public.accounts a on a.user_id = s.created_by
where a.legacy_staff_role = 'organizer';

alter table public.player_profiles
  add column user_id uuid unique references public.accounts(user_id) on delete set null;

create table public.squad_invites (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  player_id uuid not null references public.player_profiles(id) on delete cascade,
  slot text not null default 'starter' check (slot in ('starter','substitute')),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled')),
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create unique index one_pending_invite on public.squad_invites(squad_id, player_id) where status = 'pending';

-- 6. Registrations, matches, results and reports.
create table public.tournament_registrations (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  squad_id uuid not null references public.squads(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  registered_by uuid references auth.users(id),
  reviewed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (tournament_id, squad_id)
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round text not null check (char_length(trim(round)) between 1 and 40),
  squad_a uuid not null references public.squads(id),
  squad_b uuid not null references public.squads(id),
  scheduled_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  squad_a_checked_in boolean not null default false,
  squad_b_checked_in boolean not null default false,
  score_a int check (score_a >= 0),
  score_b int check (score_b >= 0),
  result_published boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check (squad_a <> squad_b)
);
create index matches_tournament on public.matches(tournament_id);
alter table public.tournament_staff
  add constraint tournament_staff_match_id_fkey
  foreign key (match_id) references public.matches(id) on delete cascade;

create table public.match_results (
  match_id uuid primary key references public.matches(id) on delete cascade,
  score_a int not null check (score_a >= 0),
  score_b int not null check (score_b >= 0),
  evidence_url text not null default '' check (evidence_url = '' or evidence_url ~ '^https://'),
  status text not null default 'submitted' check (status in ('submitted','verified','rejected','published')),
  submitted_by uuid references auth.users(id),
  submitted_at timestamptz not null default now(),
  verified_by uuid references auth.users(id),
  verified_at timestamptz
);

create table public.match_reports (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  kind text not null check (kind in ('dispute','incident')),
  details text not null check (char_length(trim(details)) between 5 and 1000),
  evidence_url text not null default '' check (evidence_url = '' or evidence_url ~ '^https://'),
  reported_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- 7. Hosting requests and entitlements (one approved request per event).
create table public.hosting_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_name text not null check (char_length(trim(event_name)) between 2 and 80),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid references auth.users(id),
  reviewed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table public.hosting_entitlements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  request_id uuid unique references public.hosting_requests(id) on delete set null,
  event_name text not null,
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  tournament_id uuid unique references public.tournaments(id) on delete set null,
  consumed_at timestamptz
);

-- 8. Scope checks. Each returns false for visitors and suspended accounts.
create function public.current_account()
returns uuid language sql stable security definer set search_path = '' as $$
  select a.user_id from public.accounts a
  where a.user_id = (select auth.uid()) and not a.suspended
$$;

create function public.is_super_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_roles p
    join public.accounts a on a.user_id = p.user_id
    where p.user_id = (select auth.uid()) and p.role = 'super_admin' and not a.suspended
  )
$$;

create function public.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_roles p
    join public.accounts a on a.user_id = p.user_id
    where p.user_id = (select auth.uid()) and not a.suspended
      and (p.role = 'super_admin' or p_permission = any(p.permissions))
  )
$$;

create function public.is_org_admin(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    join public.accounts a on a.user_id = m.user_id
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and not a.suspended
  )
$$;

create function public.can_manage_org(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_permission('organizations') or public.is_org_admin(p_org)
$$;

create function public.can_manage_tournament(p_tournament uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_permission('tournaments')
    or exists (
      select 1 from public.tournaments t
      where t.id = p_tournament and t.organization_id is not null
        and public.is_org_admin(t.organization_id)
    )
    or exists (
      select 1 from public.tournament_staff s
      join public.accounts a on a.user_id = s.user_id
      where s.tournament_id = p_tournament and s.user_id = (select auth.uid())
        and s.role = 'tournament_admin' and not a.suspended
    )
$$;

create function public.is_tournament_referee(p_tournament uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tournament_staff s
    join public.accounts a on a.user_id = s.user_id
    where s.tournament_id = p_tournament and s.user_id = (select auth.uid())
      and s.role = 'referee' and not a.suspended
  )
$$;

create function public.is_match_referee(p_match uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.matches m
    join public.tournament_staff s on s.tournament_id = m.tournament_id
    join public.accounts a on a.user_id = s.user_id
    where m.id = p_match and s.user_id = (select auth.uid()) and s.role = 'referee'
      and (s.match_id is null or s.match_id = m.id) and not a.suspended
  )
$$;

create function public.can_manage_squad(p_squad uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_permission('players')
    or exists (
      select 1 from public.squad_leaders l
      join public.accounts a on a.user_id = l.user_id
      where l.squad_id = p_squad and l.user_id = (select auth.uid()) and not a.suspended
    )
$$;

create function public.can_view_private_ids(p_player uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.has_permission('players')
    or exists (
      select 1 from public.player_profiles p
      join public.accounts a on a.user_id = p.user_id
      where p.id = p_player and p.user_id = (select auth.uid()) and not a.suspended
    )
    or exists (
      select 1 from public.squad_memberships m
      where m.player_id = p_player and m.left_at is null and public.can_manage_squad(m.squad_id)
    )
    or exists (
      select 1 from public.squad_memberships m
      join public.tournament_registrations r
        on r.squad_id = m.squad_id and r.status in ('pending','approved')
      where m.player_id = p_player and m.left_at is null
        and (public.can_manage_tournament(r.tournament_id) or public.is_tournament_referee(r.tournament_id))
    )
$$;

-- Internal helpers, never callable by clients.
create function public.require_account()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  if not exists (select 1 from public.accounts where user_id = v_uid and not suspended) then
    raise exception 'Active account required';
  end if;
  return v_uid;
end $$;

create function public.find_account(p_email text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_target uuid;
begin
  select user_id into v_target from public.accounts
  where email = lower(trim(coalesce(p_email, '')));
  if v_target is null then
    raise exception 'No account uses that email. Ask the person to create an account first.';
  end if;
  return v_target;
end $$;

create function public.audit(p_role text, p_action text, p_target text, p_details text default '')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs(actor_id, actor_role, action, target, details)
  values ((select auth.uid()), coalesce(p_role, 'player'), p_action, p_target, coalesce(p_details, ''))
$$;

create function public.platform_label()
returns text language sql stable security definer set search_path = '' as $$
  select p.role from public.platform_roles p
  join public.accounts a on a.user_id = p.user_id
  where p.user_id = (select auth.uid()) and not a.suspended
$$;

create function public.org_capacity(p_org uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when public.is_org_admin(p_org) then 'org_admin' else public.platform_label() end
$$;

create function public.tournament_capacity(p_tournament uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when public.has_permission('tournaments') then public.platform_label()
    when exists (
      select 1 from public.tournaments t
      where t.id = p_tournament and t.organization_id is not null and public.is_org_admin(t.organization_id)
    ) then 'org_admin'
    else 'tournament_admin'
  end
$$;

create function public.squad_capacity(p_squad uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.squad_leaders where squad_id = p_squad and user_id = (select auth.uid()))
      then 'squad_leader'
    else public.platform_label()
  end
$$;

create function public.last_active_member_elsewhere(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  -- True when p_user is the only active Organization Admin of some organization.
  select exists (
    select 1 from public.organization_members m
    where m.user_id = p_user and not exists (
      select 1 from public.organization_members o
      join public.accounts a on a.user_id = o.user_id
      where o.organization_id = m.organization_id and o.user_id <> p_user and not a.suspended
    )
  )
$$;

-- 9. Row level security.
alter table public.platform_roles enable row level security;
alter table public.organization_members enable row level security;
alter table public.tournament_staff enable row level security;
alter table public.squad_leaders enable row level security;
alter table public.squad_invites enable row level security;
alter table public.tournament_registrations enable row level security;
alter table public.matches enable row level security;
alter table public.match_results enable row level security;
alter table public.match_reports enable row level security;
alter table public.hosting_requests enable row level security;
alter table public.hosting_entitlements enable row level security;

revoke all on
  public.accounts,
  public.platform_roles,
  public.organization_members,
  public.tournament_staff,
  public.squad_leaders,
  public.squad_invites,
  public.tournament_registrations,
  public.matches,
  public.match_results,
  public.match_reports,
  public.hosting_requests,
  public.hosting_entitlements
from anon, authenticated;

grant select on public.tournament_registrations, public.matches to anon, authenticated;
grant select on
  public.accounts,
  public.platform_roles,
  public.organization_members,
  public.tournament_staff,
  public.squad_leaders,
  public.squad_invites,
  public.match_results,
  public.match_reports,
  public.hosting_requests,
  public.hosting_entitlements
to authenticated;

create policy account_read on public.accounts for select to authenticated using (
  user_id = (select public.current_account()) or public.has_permission('users')
);
create policy platform_role_read on public.platform_roles for select to authenticated using (
  user_id = (select public.current_account()) or public.is_super_admin()
);
create policy org_member_read on public.organization_members for select to authenticated using (
  user_id = (select public.current_account()) or public.can_manage_org(organization_id)
);
create policy tournament_staff_read on public.tournament_staff for select to authenticated using (
  user_id = (select public.current_account()) or public.can_manage_tournament(tournament_id)
);
create policy squad_leader_read on public.squad_leaders for select to authenticated using (
  user_id = (select public.current_account()) or public.can_manage_squad(squad_id)
);
create policy invite_read on public.squad_invites for select to authenticated using (
  public.can_manage_squad(squad_id)
  or exists (
    select 1 from public.player_profiles p
    where p.id = player_id and p.user_id = (select public.current_account())
  )
);
create policy registration_read on public.tournament_registrations for select using (
  (status = 'approved' and exists (
    select 1 from public.tournaments t where t.id = tournament_id and t.published
  ))
  or public.can_manage_tournament(tournament_id)
  or public.is_tournament_referee(tournament_id)
  or public.can_manage_squad(squad_id)
);
create policy match_read on public.matches for select using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.published)
  or public.can_manage_tournament(tournament_id)
  or public.is_match_referee(id)
);
create policy match_result_read on public.match_results for select to authenticated using (
  public.is_match_referee(match_id)
  or exists (
    select 1 from public.matches m
    where m.id = match_id and public.can_manage_tournament(m.tournament_id)
  )
);
create policy match_report_read on public.match_reports for select to authenticated using (
  public.is_match_referee(match_id)
  or exists (
    select 1 from public.matches m
    where m.id = match_id and public.can_manage_tournament(m.tournament_id)
  )
);
create policy hosting_request_read on public.hosting_requests for select to authenticated using (
  public.has_permission('hosting') or public.can_manage_org(organization_id)
);
create policy hosting_entitlement_read on public.hosting_entitlements for select to authenticated using (
  public.has_permission('hosting') or public.can_manage_org(organization_id)
);
create policy audit_read on public.audit_logs for select to authenticated using (
  public.has_permission('audit')
);
create policy private_ids_read on public.player_private_ids for select to authenticated using (
  public.can_view_private_ids(player_id)
);
create policy roster_read on public.squad_memberships for select to authenticated using (
  left_at is null or public.can_manage_squad(squad_id)
);
create policy tournament_read on public.tournaments for select to authenticated using (
  published or public.can_manage_tournament(id) or public.is_tournament_referee(id)
);

-- 10. Who am I: one round trip for every scope of the signed-in account.
create function public.my_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when a.user_id is null then null else jsonb_build_object(
    'user_id', a.user_id,
    'email', a.email,
    'display_name', a.display_name,
    'suspended', a.suspended,
    'platform_role', p.role,
    'permissions', coalesce(to_jsonb(p.permissions), '[]'::jsonb),
    'organizations', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name) order by o.name)
      from public.organization_members m
      join public.organizations o on o.id = m.organization_id
      where m.user_id = a.user_id
    ), '[]'::jsonb),
    'tournaments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'slug', t.slug, 'name', t.name, 'role', s.role, 'match_id', s.match_id
      ) order by t.name)
      from public.tournament_staff s
      join public.tournaments t on t.id = s.tournament_id
      where s.user_id = a.user_id
    ), '[]'::jsonb),
    'squads', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'slug', q.slug, 'name', q.name, 'tag', q.tag) order by q.name)
      from public.squad_leaders l
      join public.squads q on q.id = l.squad_id
      where l.user_id = a.user_id
    ), '[]'::jsonb),
    'player', (
      select jsonb_build_object('id', pp.id, 'handle', pp.handle, 'display_name', pp.display_name)
      from public.player_profiles pp where pp.user_id = a.user_id
    )
  ) end
  from (select (select auth.uid()) as uid) x
  left join public.accounts a on a.user_id = x.uid
  left join public.platform_roles p on p.user_id = a.user_id
$$;

-- People holding a role in a scope the caller manages.
create function public.scope_people(p_kind text, p_id uuid default null)
returns table(user_id uuid, display_name text, email text, role text, match_id uuid, suspended boolean, detail text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if p_kind = 'platform' and public.is_super_admin() then
    return query
      select a.user_id, a.display_name, a.email, p.role, null::uuid, a.suspended,
             array_to_string(p.permissions, ',')
      from public.platform_roles p join public.accounts a on a.user_id = p.user_id
      order by p.role desc, a.display_name;
  elsif p_kind = 'organization' and public.can_manage_org(p_id) then
    return query
      select a.user_id, a.display_name, a.email, m.role, null::uuid, a.suspended, ''::text
      from public.organization_members m join public.accounts a on a.user_id = m.user_id
      where m.organization_id = p_id
      order by a.display_name;
  elsif p_kind = 'tournament' and public.can_manage_tournament(p_id) then
    return query
      select a.user_id, a.display_name, a.email, s.role, s.match_id, a.suspended, ''::text
      from public.tournament_staff s join public.accounts a on a.user_id = s.user_id
      where s.tournament_id = p_id
      order by s.role, a.display_name;
  elsif p_kind = 'squad' and public.can_manage_squad(p_id) then
    return query
      select a.user_id, a.display_name, a.email, 'squad_leader'::text, null::uuid, a.suspended, ''::text
      from public.squad_leaders l join public.accounts a on a.user_id = l.user_id
      where l.squad_id = p_id
      order by a.display_name;
  else
    raise exception 'Access denied';
  end if;
end $$;

-- 11. Platform: staff, suspension and hosting.
create function public.set_platform_staff(p_email text, p_permissions text[], p_action text default 'grant')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_target uuid;
  v_role text;
  v_permissions text[];
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required'; end if;
  v_target := public.find_account(p_email);
  if v_target = v_actor then raise exception 'You cannot change your own platform role'; end if;
  select role into v_role from public.platform_roles where user_id = v_target for update;
  if v_role = 'super_admin' then raise exception 'Super Admin account is protected'; end if;
  if p_action = 'grant' then
    select coalesce(array_agg(distinct x order by x), '{}') into v_permissions from unnest(p_permissions) x;
    if cardinality(v_permissions) = 0 then raise exception 'Choose at least one permission'; end if;
    if not (v_permissions <@ public.staff_permission_keys()) then raise exception 'Unknown permission'; end if;
    insert into public.platform_roles(user_id, role, permissions, granted_by)
      values (v_target, 'platform_staff', v_permissions, v_actor)
    on conflict (user_id) do update
      set permissions = excluded.permissions, granted_by = excluded.granted_by, granted_at = now();
    perform public.audit('super_admin', 'role:platform_staff:grant', v_target::text, array_to_string(v_permissions, ','));
  elsif p_action = 'revoke' then
    if v_role is null then raise exception 'This account is not Platform Staff'; end if;
    delete from public.platform_roles where user_id = v_target;
    perform public.audit('super_admin', 'role:platform_staff:revoke', v_target::text, '');
  else
    raise exception 'Invalid action';
  end if;
end $$;

create function public.set_account_suspension(p_email text, p_suspend boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_super boolean := public.is_super_admin();
  v_target uuid;
  v_role text;
begin
  if not public.has_permission('users') then raise exception 'Users permission required'; end if;
  v_target := public.find_account(p_email);
  if v_target = v_actor then raise exception 'You cannot suspend your own account'; end if;
  select role into v_role from public.platform_roles where user_id = v_target;
  if v_role = 'super_admin' then raise exception 'Super Admin account is protected'; end if;
  if v_role = 'platform_staff' and not v_super then
    raise exception 'Only the Super Admin can suspend Platform Staff';
  end if;
  if p_suspend and not v_super and public.last_active_member_elsewhere(v_target) then
    raise exception 'This account is the last active Organization Admin of an organization. Add another admin first, or ask the Super Admin.';
  end if;
  update public.accounts set suspended = p_suspend where user_id = v_target;
  perform public.audit(public.platform_label(),
    case when p_suspend then 'account:suspend' else 'account:unsuspend' end, v_target::text, '');
end $$;

create function public.review_hosting(p_request uuid, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_org uuid;
  v_event text;
  v_status text;
begin
  if not public.has_permission('hosting') then raise exception 'Hosting permission required'; end if;
  if p_decision not in ('approve','reject') then raise exception 'Invalid decision'; end if;
  select organization_id, event_name, status into v_org, v_event, v_status
  from public.hosting_requests where id = p_request for update;
  if not found then raise exception 'Hosting request not found'; end if;
  if v_status <> 'pending' then raise exception 'This request was already reviewed'; end if;
  update public.hosting_requests
    set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
        reviewed_by = v_actor, reviewed_at = now()
  where id = p_request;
  if p_decision = 'approve' then
    insert into public.hosting_entitlements(organization_id, request_id, event_name, granted_by)
      values (v_org, p_request, v_event, v_actor);
  end if;
  perform public.audit(public.platform_label(), 'hosting:' || p_decision, p_request::text, v_org::text);
end $$;

create function public.set_unlimited_hosting(p_org uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
begin
  if not public.is_super_admin() then raise exception 'Super Admin access required'; end if;
  update public.organizations set unlimited_hosting = p_enabled where id = p_org;
  if not found then raise exception 'Organization not found'; end if;
  perform public.audit('super_admin', 'hosting:unlimited:' || case when p_enabled then 'on' else 'off' end, p_org::text, '');
end $$;

-- 12. Organizations.
create function public.create_organization(p_slug text, p_name text, p_bio text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_id uuid;
begin
  insert into public.organizations(slug, name, bio, created_by)
    values (p_slug, trim(p_name), trim(coalesce(p_bio, '')), v_actor)
  returning id into v_id;
  insert into public.organization_members(organization_id, user_id, added_by)
    values (v_id, v_actor, v_actor);
  perform public.audit('org_admin', 'organization:create', v_id::text, p_slug);
  perform public.audit('org_admin', 'role:org_admin:add', v_actor::text, v_id::text);
  return v_id;
end $$;

create function public.update_organization(p_org uuid, p_name text, p_bio text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
begin
  if not public.can_manage_org(p_org) then raise exception 'Organization Admin access required'; end if;
  update public.organizations set name = trim(p_name), bio = trim(coalesce(p_bio, '')) where id = p_org;
  if not found then raise exception 'Organization not found'; end if;
  perform public.audit(public.org_capacity(p_org), 'organization:edit', p_org::text, trim(p_name));
end $$;

create function public.manage_org_admin(p_org uuid, p_email text, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_capacity text;
  v_target uuid;
  v_remaining int;
begin
  if not public.can_manage_org(p_org) then raise exception 'Organization Admin access required'; end if;
  perform 1 from public.organizations where id = p_org for update;
  if not found then raise exception 'Organization not found'; end if;
  v_capacity := public.org_capacity(p_org);
  v_target := public.find_account(p_email);
  if p_action = 'add' then
    if exists (select 1 from public.accounts where user_id = v_target and suspended) then
      raise exception 'That account is suspended';
    end if;
    insert into public.organization_members(organization_id, user_id, added_by)
      values (p_org, v_target, v_actor)
    on conflict do nothing;
    if not found then raise exception 'Already an Organization Admin of this organization'; end if;
  elsif p_action = 'remove' then
    if not exists (
      select 1 from public.organization_members where organization_id = p_org and user_id = v_target
    ) then
      raise exception 'Not an Organization Admin of this organization';
    end if;
    select count(*) into v_remaining
    from public.organization_members m
    join public.accounts a on a.user_id = m.user_id
    where m.organization_id = p_org and m.user_id <> v_target and not a.suspended;
    if v_remaining = 0 and not public.is_super_admin() then
      raise exception 'An organization must keep at least one active Organization Admin. Add a replacement first.';
    end if;
    delete from public.organization_members where organization_id = p_org and user_id = v_target;
  else
    raise exception 'Invalid action';
  end if;
  perform public.audit(v_capacity, 'role:org_admin:' || p_action, v_target::text, p_org::text);
end $$;

create function public.request_hosting(p_org uuid, p_event text, p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_id uuid;
begin
  if not public.can_manage_org(p_org) then raise exception 'Organization Admin access required'; end if;
  insert into public.hosting_requests(organization_id, event_name, note, requested_by)
    values (p_org, trim(p_event), trim(coalesce(p_note, '')), v_actor)
  returning id into v_id;
  perform public.audit(public.org_capacity(p_org), 'hosting:request', v_id::text, trim(p_event));
  return v_id;
end $$;

-- 13. Tournaments, staff assignments, registrations and matches.
create function public.save_tournament(
  p_id uuid,
  p_slug text,
  p_name text,
  p_org uuid,
  p_game text,
  p_status text,
  p_prize text,
  p_max int,
  p_starts date,
  p_desc text,
  p_published boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_capacity text;
  v_unlimited boolean;
  v_entitlement uuid;
  v_current_org uuid;
  v_id uuid;
begin
  if p_id is null then
    if public.has_permission('tournaments') then
      v_capacity := public.platform_label();
    elsif p_org is null then
      raise exception 'Only the Super Admin or Platform Staff can create Legacy Esports tournaments';
    elsif public.is_org_admin(p_org) then
      v_capacity := 'org_admin';
      select unlimited_hosting into v_unlimited from public.organizations where id = p_org;
      if not coalesce(v_unlimited, false) then
        select id into v_entitlement from public.hosting_entitlements
        where organization_id = p_org and consumed_at is null
        order by granted_at
        limit 1
        for update skip locked;
        if v_entitlement is null then
          raise exception 'No hosting entitlement left. Request hosting access and wait for approval.';
        end if;
      end if;
    else
      raise exception 'Organization Admin access required';
    end if;
    insert into public.tournaments(slug, name, organization_id, game, status, prize_pool, max_squads,
                                   starts_on, description, published, created_by)
      values (p_slug, trim(p_name), p_org, trim(p_game), p_status, trim(coalesce(p_prize, '')), p_max,
              p_starts, trim(coalesce(p_desc, '')), p_published, v_actor)
    returning id into v_id;
    if v_entitlement is not null then
      update public.hosting_entitlements set tournament_id = v_id, consumed_at = now() where id = v_entitlement;
    end if;
    perform public.audit(v_capacity, 'tournament:create', v_id::text,
      case when p_published then 'published' else 'draft' end);
  else
    if not public.can_manage_tournament(p_id) then raise exception 'Tournament access required'; end if;
    select organization_id into v_current_org from public.tournaments where id = p_id for update;
    if p_org is distinct from v_current_org and not public.has_permission('tournaments') then
      raise exception 'Only the Super Admin or Platform Staff can move a tournament to another organization';
    end if;
    v_capacity := public.tournament_capacity(p_id);
    update public.tournaments
      set name = trim(p_name),
          organization_id = p_org,
          game = trim(p_game),
          status = p_status,
          prize_pool = trim(coalesce(p_prize, '')),
          max_squads = p_max,
          starts_on = p_starts,
          description = trim(coalesce(p_desc, '')),
          published = p_published
    where id = p_id;
    v_id := p_id;
    perform public.audit(v_capacity, 'tournament:edit', v_id::text,
      case when p_published then 'published' else 'draft' end);
  end if;
  return v_id;
end $$;

create function public.assign_tournament_staff(
  p_tournament uuid,
  p_email text,
  p_role text,
  p_action text,
  p_match uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_org uuid;
  v_capacity text;
  v_target uuid;
begin
  select organization_id into v_org from public.tournaments where id = p_tournament for update;
  if not found then raise exception 'Tournament not found'; end if;
  if p_role = 'tournament_admin' then
    if p_match is not null then raise exception 'Tournament Admins are assigned to a whole tournament'; end if;
    if not (public.has_permission('tournaments') or (v_org is not null and public.is_org_admin(v_org))) then
      raise exception 'Only an Organization Admin of this organization can assign Tournament Admins';
    end if;
  elsif p_role = 'referee' then
    if not public.can_manage_tournament(p_tournament) then raise exception 'Tournament access required'; end if;
    if p_match is not null and not exists (
      select 1 from public.matches where id = p_match and tournament_id = p_tournament
    ) then
      raise exception 'Match not found in this tournament';
    end if;
  else
    raise exception 'Invalid tournament role';
  end if;
  v_capacity := public.tournament_capacity(p_tournament);
  v_target := public.find_account(p_email);
  if p_action = 'add' then
    if exists (select 1 from public.accounts where user_id = v_target and suspended) then
      raise exception 'That account is suspended';
    end if;
    insert into public.tournament_staff(tournament_id, user_id, role, match_id, assigned_by)
      values (p_tournament, v_target, p_role, p_match, v_actor)
    on conflict do nothing;
    if not found then raise exception 'Already assigned'; end if;
  elsif p_action = 'remove' then
    delete from public.tournament_staff
    where tournament_id = p_tournament and user_id = v_target and role = p_role
      and match_id is not distinct from p_match;
    if not found then raise exception 'Assignment not found'; end if;
  else
    raise exception 'Invalid action';
  end if;
  perform public.audit(v_capacity, 'role:' || p_role || ':' || p_action, v_target::text,
    p_tournament::text || coalesce('/' || p_match::text, ''));
end $$;

create function public.register_squad(p_tournament uuid, p_squad uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_published boolean;
  v_status text;
  v_members int;
  v_id uuid;
begin
  if not public.can_manage_squad(p_squad) then raise exception 'Squad Leader access required'; end if;
  select published, status into v_published, v_status from public.tournaments where id = p_tournament;
  if not found or not v_published then raise exception 'Tournament not found'; end if;
  if v_status <> 'Registration Open' then raise exception 'Registration is closed for this tournament'; end if;
  select count(*) into v_members from public.squad_memberships where squad_id = p_squad and left_at is null;
  if v_members < 5 then raise exception 'A squad needs at least 5 active players to register'; end if;
  insert into public.tournament_registrations(tournament_id, squad_id, registered_by)
    values (p_tournament, p_squad, v_actor)
  on conflict (tournament_id, squad_id) do update
    set status = 'pending', registered_by = excluded.registered_by,
        reviewed_by = null, reviewed_at = null, created_at = now()
    where public.tournament_registrations.status = 'withdrawn'
  returning id into v_id;
  if v_id is null then raise exception 'This squad is already registered for this tournament'; end if;
  perform public.audit(public.squad_capacity(p_squad), 'registration:submit', v_id::text, p_tournament::text);
  return v_id;
end $$;

create function public.withdraw_registration(p_registration uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_squad uuid;
  v_status text;
begin
  select squad_id, status into v_squad, v_status
  from public.tournament_registrations where id = p_registration for update;
  if not found then raise exception 'Registration not found'; end if;
  if not public.can_manage_squad(v_squad) then raise exception 'Squad Leader access required'; end if;
  if v_status not in ('pending','approved') then raise exception 'This registration is not active'; end if;
  update public.tournament_registrations set status = 'withdrawn' where id = p_registration;
  perform public.audit(public.squad_capacity(v_squad), 'registration:withdraw', p_registration::text, '');
end $$;

create function public.review_registration(p_registration uuid, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_tournament uuid;
  v_status text;
  v_max int;
  v_approved int;
begin
  select tournament_id, status into v_tournament, v_status
  from public.tournament_registrations where id = p_registration for update;
  if not found then raise exception 'Registration not found'; end if;
  if not public.can_manage_tournament(v_tournament) then raise exception 'Tournament Admin access required'; end if;
  if p_decision = 'approve' then
    if v_status <> 'pending' then raise exception 'Only pending registrations can be approved'; end if;
    select max_squads into v_max from public.tournaments where id = v_tournament for update;
    select count(*) into v_approved from public.tournament_registrations
    where tournament_id = v_tournament and status = 'approved';
    if v_approved >= v_max then raise exception 'This tournament is full'; end if;
  elsif p_decision = 'reject' then
    if v_status not in ('pending','approved') then raise exception 'This registration is not active'; end if;
  else
    raise exception 'Invalid decision';
  end if;
  update public.tournament_registrations
    set status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
        reviewed_by = v_actor, reviewed_at = now()
  where id = p_registration;
  perform public.audit(public.tournament_capacity(v_tournament), 'registration:' || p_decision,
    p_registration::text, v_tournament::text);
end $$;

create function public.save_match(
  p_tournament uuid,
  p_match uuid,
  p_round text,
  p_squad_a uuid,
  p_squad_b uuid,
  p_scheduled timestamptz
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_id uuid;
begin
  if not public.can_manage_tournament(p_tournament) then raise exception 'Tournament Admin access required'; end if;
  if p_squad_a = p_squad_b or (
    select count(*) from public.tournament_registrations
    where tournament_id = p_tournament and squad_id in (p_squad_a, p_squad_b) and status = 'approved'
  ) < 2 then
    raise exception 'Pick two different squads with approved registrations';
  end if;
  if p_match is null then
    insert into public.matches(tournament_id, round, squad_a, squad_b, scheduled_at, created_by)
      values (p_tournament, trim(p_round), p_squad_a, p_squad_b, p_scheduled, v_actor)
    returning id into v_id;
  else
    update public.matches
      set round = trim(p_round), squad_a = p_squad_a, squad_b = p_squad_b, scheduled_at = p_scheduled
    where id = p_match and tournament_id = p_tournament and not result_published
    returning id into v_id;
    if v_id is null then raise exception 'Match not found or its result is already published'; end if;
  end if;
  perform public.audit(public.tournament_capacity(p_tournament), 'match:schedule', v_id::text, p_tournament::text);
  return v_id;
end $$;

create function public.referee_action(
  p_match uuid,
  p_action text,
  p_score_a int default null,
  p_score_b int default null,
  p_evidence text default '',
  p_details text default ''
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_tournament uuid;
  v_published boolean;
  v_capacity text;
begin
  select tournament_id, result_published into v_tournament, v_published
  from public.matches where id = p_match for update;
  if not found then raise exception 'Match not found'; end if;
  if public.is_match_referee(p_match) then
    v_capacity := 'referee';
  elsif public.can_manage_tournament(v_tournament) then
    v_capacity := public.tournament_capacity(v_tournament);
  else
    raise exception 'Referee access required';
  end if;
  if p_action in ('checkin_a','checkin_b') then
    if v_published then raise exception 'This match is already completed'; end if;
    update public.matches
      set squad_a_checked_in = squad_a_checked_in or p_action = 'checkin_a',
          squad_b_checked_in = squad_b_checked_in or p_action = 'checkin_b'
    where id = p_match;
  elsif p_action = 'submit' then
    if v_published then raise exception 'This match is already completed'; end if;
    if p_score_a is null or p_score_b is null or p_score_a < 0 or p_score_b < 0 then
      raise exception 'Enter both scores';
    end if;
    insert into public.match_results(match_id, score_a, score_b, evidence_url, status, submitted_by, submitted_at)
      values (p_match, p_score_a, p_score_b, trim(coalesce(p_evidence, '')), 'submitted', v_actor, now())
    on conflict (match_id) do update
      set score_a = excluded.score_a, score_b = excluded.score_b, evidence_url = excluded.evidence_url,
          status = 'submitted', submitted_by = excluded.submitted_by, submitted_at = now(),
          verified_by = null, verified_at = null
      where public.match_results.status in ('submitted','rejected');
    if not found then raise exception 'This result is already verified'; end if;
  elsif p_action in ('dispute','incident') then
    insert into public.match_reports(match_id, kind, details, evidence_url, reported_by)
      values (p_match, p_action, trim(coalesce(p_details, '')), trim(coalesce(p_evidence, '')), v_actor);
  else
    raise exception 'Invalid referee action';
  end if;
  perform public.audit(v_capacity, 'match:' || p_action, p_match::text,
    case when p_action = 'submit' then p_score_a || '-' || p_score_b else '' end);
end $$;

create function public.review_match_result(p_match uuid, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_tournament uuid;
  v_status text;
  v_submitter uuid;
  v_a int;
  v_b int;
begin
  select tournament_id into v_tournament from public.matches where id = p_match for update;
  if not found then raise exception 'Match not found'; end if;
  if not public.can_manage_tournament(v_tournament) then raise exception 'Tournament Admin access required'; end if;
  select status, submitted_by, score_a, score_b into v_status, v_submitter, v_a, v_b
  from public.match_results where match_id = p_match for update;
  if not found then raise exception 'No result has been submitted yet'; end if;
  if p_decision = 'verify' then
    if v_status <> 'submitted' then raise exception 'Only submitted results can be verified'; end if;
    if v_submitter = v_actor and not public.is_super_admin() then
      raise exception 'Results need independent verification by someone other than the submitter';
    end if;
    update public.match_results set status = 'verified', verified_by = v_actor, verified_at = now()
    where match_id = p_match;
  elsif p_decision = 'publish' then
    if v_status <> 'verified' then raise exception 'Verify the result before publishing it'; end if;
    update public.match_results set status = 'published' where match_id = p_match;
    update public.matches
      set score_a = v_a, score_b = v_b, result_published = true, status = 'completed'
    where id = p_match;
  elsif p_decision = 'reject' then
    if v_status not in ('submitted','verified') then raise exception 'This result cannot be rejected'; end if;
    update public.match_results set status = 'rejected', verified_by = v_actor, verified_at = now()
    where match_id = p_match;
  else
    raise exception 'Invalid decision';
  end if;
  perform public.audit(public.tournament_capacity(v_tournament), 'result:' || p_decision, p_match::text, '');
end $$;

-- 14. Squads, rosters, invites and leadership.
create function public.create_squad(p_slug text, p_name text, p_tag text, p_bio text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_id uuid;
  v_player uuid;
begin
  insert into public.squads(slug, name, tag, bio, created_by)
    values (p_slug, trim(p_name), trim(p_tag), trim(coalesce(p_bio, '')), v_actor)
  returning id into v_id;
  insert into public.squad_leaders(squad_id, user_id, added_by) values (v_id, v_actor, v_actor);
  select id into v_player from public.player_profiles where user_id = v_actor;
  if v_player is not null and not exists (
    select 1 from public.squad_memberships where player_id = v_player and left_at is null
  ) then
    insert into public.squad_memberships(squad_id, player_id, role, slot)
      values (v_id, v_player, 'captain', 'starter');
  end if;
  perform public.audit('squad_leader', 'squad:create', v_id::text, p_slug);
  perform public.audit('squad_leader', 'role:squad_leader:add', v_actor::text, v_id::text);
  return v_id;
end $$;

create function public.update_squad(p_squad uuid, p_name text, p_tag text, p_bio text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
begin
  if not public.can_manage_squad(p_squad) then raise exception 'Squad Leader access required'; end if;
  update public.squads set name = trim(p_name), tag = trim(p_tag), bio = trim(coalesce(p_bio, ''))
  where id = p_squad;
  if not found then raise exception 'Squad not found'; end if;
  perform public.audit(public.squad_capacity(p_squad), 'squad:edit', p_squad::text, trim(p_name));
end $$;

create function public.manage_roster(
  p_squad uuid,
  p_action text,
  p_handle text,
  p_value text default '',
  p_slot text default 'starter'
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_player uuid;
begin
  if not public.can_manage_squad(p_squad) then raise exception 'Squad Leader access required'; end if;
  perform 1 from public.squads where id = p_squad for update;
  if not found then raise exception 'Squad not found'; end if;
  select id into v_player from public.player_profiles where handle = p_handle;
  if v_player is null then raise exception 'Player not found'; end if;
  if p_action = 'add' then
    if not public.has_permission('players') then
      raise exception 'Invite the player instead. They join once they accept.';
    end if;
    if coalesce(p_value, '') not in ('captain','manager','player') then raise exception 'Invalid squad role'; end if;
    if coalesce(p_slot, '') not in ('starter','substitute') then raise exception 'Invalid roster slot'; end if;
    insert into public.squad_memberships(squad_id, player_id, role, slot) values (p_squad, v_player, p_value, p_slot);
  elsif p_action = 'role' then
    if coalesce(p_value, '') not in ('captain','manager','player') then raise exception 'Invalid squad role'; end if;
    update public.squad_memberships set role = p_value
    where squad_id = p_squad and player_id = v_player and left_at is null;
    if not found then raise exception 'Active roster member not found'; end if;
  elsif p_action = 'slot' then
    if coalesce(p_value, '') not in ('starter','substitute') then raise exception 'Invalid roster slot'; end if;
    update public.squad_memberships set slot = p_value
    where squad_id = p_squad and player_id = v_player and left_at is null;
    if not found then raise exception 'Active roster member not found'; end if;
  elsif p_action = 'remove' then
    update public.squad_memberships set left_at = now()
    where squad_id = p_squad and player_id = v_player and left_at is null;
    if not found then raise exception 'Active roster member not found'; end if;
  else
    raise exception 'Invalid roster action';
  end if;
  perform public.audit(public.squad_capacity(p_squad), 'roster:' || p_action, p_squad::text, p_handle);
end $$;

create function public.invite_player(p_squad uuid, p_handle text, p_slot text default 'starter')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_player uuid;
  v_owner uuid;
  v_id uuid;
begin
  if not public.can_manage_squad(p_squad) then raise exception 'Squad Leader access required'; end if;
  if coalesce(p_slot, '') not in ('starter','substitute') then raise exception 'Invalid roster slot'; end if;
  select id, user_id into v_player, v_owner from public.player_profiles where handle = p_handle;
  if v_player is null then raise exception 'Player not found'; end if;
  if v_owner is null then raise exception 'This player has no account yet, so they cannot accept an invite'; end if;
  if exists (
    select 1 from public.squad_memberships where squad_id = p_squad and player_id = v_player and left_at is null
  ) then
    raise exception 'This player is already on the roster';
  end if;
  insert into public.squad_invites(squad_id, player_id, slot, invited_by)
    values (p_squad, v_player, p_slot, v_actor)
  on conflict (squad_id, player_id) where status = 'pending' do nothing
  returning id into v_id;
  if v_id is null then raise exception 'This player already has a pending invite'; end if;
  perform public.audit(public.squad_capacity(p_squad), 'invite:send', p_squad::text, p_handle);
  return v_id;
end $$;

create function public.cancel_invite(p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_squad uuid;
begin
  select squad_id into v_squad from public.squad_invites where id = p_invite and status = 'pending' for update;
  if v_squad is null then raise exception 'Pending invite not found'; end if;
  if not public.can_manage_squad(v_squad) then raise exception 'Squad Leader access required'; end if;
  update public.squad_invites set status = 'cancelled', responded_at = now() where id = p_invite;
  perform public.audit(public.squad_capacity(v_squad), 'invite:cancel', p_invite::text, '');
end $$;

create function public.respond_invite(p_invite uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_squad uuid;
  v_player uuid;
  v_slot text;
begin
  select i.squad_id, i.player_id, i.slot into v_squad, v_player, v_slot
  from public.squad_invites i
  join public.player_profiles p on p.id = i.player_id
  where i.id = p_invite and i.status = 'pending' and p.user_id = v_actor
  for update of i;
  if v_squad is null then raise exception 'Pending invite not found'; end if;
  if p_accept then
    begin
      insert into public.squad_memberships(squad_id, player_id, role, slot)
        values (v_squad, v_player, 'player', v_slot);
    exception when unique_violation then
      raise exception 'Leave your current squad before joining another one';
    end;
  end if;
  update public.squad_invites
    set status = case when p_accept then 'accepted' else 'rejected' end, responded_at = now()
  where id = p_invite;
  perform public.audit('player', case when p_accept then 'invite:accept' else 'invite:reject' end,
    p_invite::text, v_squad::text);
end $$;

create function public.leave_squad()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_squad uuid;
begin
  update public.squad_memberships m set left_at = now()
  from public.player_profiles p
  where p.id = m.player_id and p.user_id = v_actor and m.left_at is null
  returning m.squad_id into v_squad;
  if v_squad is null then raise exception 'You are not on a squad'; end if;
  perform public.audit('player', 'roster:leave', v_squad::text, '');
end $$;

create function public.manage_squad_leader(p_squad uuid, p_email text, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_capacity text;
  v_target uuid;
  v_remaining int;
begin
  if not public.can_manage_squad(p_squad) then raise exception 'Squad Leader access required'; end if;
  perform 1 from public.squads where id = p_squad for update;
  if not found then raise exception 'Squad not found'; end if;
  v_capacity := public.squad_capacity(p_squad);
  v_target := public.find_account(p_email);
  if p_action in ('add','transfer') then
    if exists (select 1 from public.accounts where user_id = v_target and suspended) then
      raise exception 'That account is suspended';
    end if;
  end if;
  if p_action = 'add' then
    insert into public.squad_leaders(squad_id, user_id, added_by) values (p_squad, v_target, v_actor)
    on conflict do nothing;
    if not found then raise exception 'Already a Squad Leader of this squad'; end if;
  elsif p_action = 'remove' then
    if not exists (select 1 from public.squad_leaders where squad_id = p_squad and user_id = v_target) then
      raise exception 'Not a Squad Leader of this squad';
    end if;
    select count(*) into v_remaining
    from public.squad_leaders l join public.accounts a on a.user_id = l.user_id
    where l.squad_id = p_squad and l.user_id <> v_target and not a.suspended;
    if v_remaining = 0 and not public.has_permission('players') then
      raise exception 'A squad needs at least one Squad Leader. Transfer leadership instead.';
    end if;
    delete from public.squad_leaders where squad_id = p_squad and user_id = v_target;
  elsif p_action = 'transfer' then
    if not exists (select 1 from public.squad_leaders where squad_id = p_squad and user_id = v_actor) then
      raise exception 'Only a current Squad Leader can transfer leadership';
    end if;
    if v_target = v_actor then raise exception 'Choose another account'; end if;
    insert into public.squad_leaders(squad_id, user_id, added_by) values (p_squad, v_target, v_actor)
    on conflict do nothing;
    delete from public.squad_leaders where squad_id = p_squad and user_id = v_actor;
  else
    raise exception 'Invalid action';
  end if;
  perform public.audit(v_capacity, 'role:squad_leader:' || p_action, v_target::text, p_squad::text);
end $$;

-- 15. Player profiles.
create function public.save_my_profile(
  p_handle text,
  p_name text,
  p_ign text,
  p_role text,
  p_bio text,
  p_game_id text,
  p_server_id text default '',
  p_contact text default ''
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_id uuid;
begin
  select id into v_id from public.player_profiles where user_id = v_actor for update;
  if v_id is null then
    insert into public.player_profiles(handle, display_name, ign, role, bio, created_by, user_id)
      values (p_handle, trim(p_name), trim(p_ign), trim(p_role), trim(coalesce(p_bio, '')), v_actor, v_actor)
    returning id into v_id;
  else
    update public.player_profiles
      set handle = p_handle, display_name = trim(p_name), ign = trim(p_ign),
          role = trim(p_role), bio = trim(coalesce(p_bio, ''))
    where id = v_id;
  end if;
  insert into public.player_private_ids(player_id, game_id, server_id, contact_note)
    values (v_id, trim(p_game_id), trim(coalesce(p_server_id, '')), trim(coalesce(p_contact, '')))
  on conflict (player_id) do update
    set game_id = excluded.game_id, server_id = excluded.server_id, contact_note = excluded.contact_note;
  perform public.audit('player', 'player:profile', v_id::text, p_handle);
  return v_id;
end $$;

-- Platform moderation of player profiles (Players permission).
create function public.save_player(
  p_handle text,
  p_name text,
  p_ign text,
  p_role text,
  p_bio text,
  p_game_id text,
  p_server_id text default '',
  p_contact text default ''
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_id uuid;
begin
  if not public.has_permission('players') then raise exception 'Players permission required'; end if;
  insert into public.player_profiles(handle, display_name, ign, role, bio, created_by)
    values (p_handle, trim(p_name), trim(p_ign), trim(p_role), trim(coalesce(p_bio, '')), v_actor)
  on conflict (handle) do update
    set display_name = excluded.display_name, ign = excluded.ign, role = excluded.role, bio = excluded.bio
  returning id into v_id;
  insert into public.player_private_ids(player_id, game_id, server_id, contact_note)
    values (v_id, trim(p_game_id), trim(coalesce(p_server_id, '')), trim(coalesce(p_contact, '')))
  on conflict (player_id) do update
    set game_id = excluded.game_id, server_id = excluded.server_id, contact_note = excluded.contact_note;
  perform public.audit(public.platform_label(), 'player:save', p_handle, trim(p_name));
  return v_id;
end $$;

-- 16. Function privileges. Scope checks are readable by visitors so that row
--     level security can evaluate them; internal helpers are not callable;
--     every write needs a signed-in account.
revoke execute on function
  public.account_name(text,jsonb),
  public.handle_new_account(),
  public.staff_permission_keys(),
  public.require_account(),
  public.find_account(text),
  public.audit(text,text,text,text),
  public.platform_label(),
  public.org_capacity(uuid),
  public.tournament_capacity(uuid),
  public.squad_capacity(uuid),
  public.last_active_member_elsewhere(uuid)
from public, anon, authenticated;

revoke execute on function
  public.current_account(),
  public.is_super_admin(),
  public.has_permission(text),
  public.is_org_admin(uuid),
  public.can_manage_org(uuid),
  public.can_manage_tournament(uuid),
  public.is_tournament_referee(uuid),
  public.is_match_referee(uuid),
  public.can_manage_squad(uuid),
  public.can_view_private_ids(uuid)
from public;
grant execute on function
  public.current_account(),
  public.is_super_admin(),
  public.has_permission(text),
  public.is_org_admin(uuid),
  public.can_manage_org(uuid),
  public.can_manage_tournament(uuid),
  public.is_tournament_referee(uuid),
  public.is_match_referee(uuid),
  public.can_manage_squad(uuid),
  public.can_view_private_ids(uuid)
to anon, authenticated;

revoke execute on function
  public.my_access(),
  public.scope_people(text,uuid),
  public.set_platform_staff(text,text[],text),
  public.set_account_suspension(text,boolean),
  public.review_hosting(uuid,text),
  public.set_unlimited_hosting(uuid,boolean),
  public.create_organization(text,text,text),
  public.update_organization(uuid,text,text),
  public.manage_org_admin(uuid,text,text),
  public.request_hosting(uuid,text,text),
  public.save_tournament(uuid,text,text,uuid,text,text,text,int,date,text,boolean),
  public.assign_tournament_staff(uuid,text,text,text,uuid),
  public.register_squad(uuid,uuid),
  public.withdraw_registration(uuid),
  public.review_registration(uuid,text),
  public.save_match(uuid,uuid,text,uuid,uuid,timestamptz),
  public.referee_action(uuid,text,int,int,text,text),
  public.review_match_result(uuid,text),
  public.create_squad(text,text,text,text),
  public.update_squad(uuid,text,text,text),
  public.manage_roster(uuid,text,text,text,text),
  public.invite_player(uuid,text,text),
  public.cancel_invite(uuid),
  public.respond_invite(uuid,boolean),
  public.leave_squad(),
  public.manage_squad_leader(uuid,text,text),
  public.save_my_profile(text,text,text,text,text,text,text,text),
  public.save_player(text,text,text,text,text,text,text,text)
from public, anon;

grant execute on function
  public.my_access(),
  public.scope_people(text,uuid),
  public.set_platform_staff(text,text[],text),
  public.set_account_suspension(text,boolean),
  public.review_hosting(uuid,text),
  public.set_unlimited_hosting(uuid,boolean),
  public.create_organization(text,text,text),
  public.update_organization(uuid,text,text),
  public.manage_org_admin(uuid,text,text),
  public.request_hosting(uuid,text,text),
  public.save_tournament(uuid,text,text,uuid,text,text,text,int,date,text,boolean),
  public.assign_tournament_staff(uuid,text,text,text,uuid),
  public.register_squad(uuid,uuid),
  public.withdraw_registration(uuid),
  public.review_registration(uuid,text),
  public.save_match(uuid,uuid,text,uuid,uuid,timestamptz),
  public.referee_action(uuid,text,int,int,text,text),
  public.review_match_result(uuid,text),
  public.create_squad(text,text,text,text),
  public.update_squad(uuid,text,text,text),
  public.manage_roster(uuid,text,text,text,text),
  public.invite_player(uuid,text,text),
  public.cancel_invite(uuid),
  public.respond_invite(uuid,boolean),
  public.leave_squad(),
  public.manage_squad_leader(uuid,text,text),
  public.save_my_profile(text,text,text,text,text,text,text,text),
  public.save_player(text,text,text,text,text,text,text,text)
to authenticated;
