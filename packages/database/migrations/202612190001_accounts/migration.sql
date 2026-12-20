-- Private 3-role staff authorization: super_admin (1 active), admin, organizer.
-- Visitors browse published data read-only and have no player or squad logins.

create table public.staff_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (position('@' in email) > 1),
  display_name text not null check (char_length(trim(display_name)) between 2 and 50),
  role text not null check (role in ('super_admin','admin','organizer')),
  suspended boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index one_active_super_admin
  on public.staff_accounts((true))
  where role = 'super_admin' and not suspended;

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  actor_role text not null,
  action text not null,
  target text not null,
  details text not null default '',
  created_at timestamptz not null default now()
);

create table public.player_profiles (
  id uuid primary key default gen_random_uuid(),
  handle text unique not null check (handle ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  display_name text not null check (char_length(trim(display_name)) between 2 and 50),
  ign text not null check (char_length(trim(ign)) between 2 and 40),
  role text not null check (char_length(trim(role)) between 2 and 40),
  bio text not null default '' check (char_length(bio) <= 500),
  created_by uuid references public.staff_accounts(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.player_private_ids (
  player_id uuid primary key references public.player_profiles(id) on delete cascade,
  game_id text not null check (char_length(trim(game_id)) between 2 and 40),
  server_id text not null default '' check (char_length(server_id) <= 20),
  contact_note text not null default '' check (char_length(contact_note) <= 120),
  unique (game_id, server_id)
);

create table public.squads (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  name text not null check (char_length(trim(name)) between 2 and 50),
  tag text unique not null check (tag ~ '^[A-Z0-9]{2,6}$'),
  bio text not null default '' check (char_length(bio) <= 500),
  created_by uuid references public.staff_accounts(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.squad_memberships (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  player_id uuid not null references public.player_profiles(id) on delete cascade,
  role text not null check (role in ('captain','manager','player')),
  slot text not null check (slot in ('starter','substitute')),
  joined_at timestamptz not null default now(),
  left_at timestamptz
);
create unique index one_active_squad on public.squad_memberships(player_id) where left_at is null;
create index squad_roster on public.squad_memberships(squad_id) where left_at is null;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  name text not null check (char_length(trim(name)) between 2 and 50),
  bio text not null default '' check (char_length(bio) <= 500),
  owner_user_id uuid references public.staff_accounts(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,49}$'),
  name text not null check (char_length(trim(name)) between 2 and 80),
  organization_id uuid references public.organizations(id) on delete set null,
  game text not null default 'Mobile Legends: Bang Bang' check (char_length(trim(game)) between 2 and 60),
  status text not null default 'Registration Open' check (status in ('Registration Open','Upcoming','Ongoing','Completed')),
  prize_pool text not null default '' check (char_length(prize_pool) <= 40),
  max_squads int not null default 16 check (max_squads between 2 and 128),
  starts_on date,
  description text not null default '' check (char_length(description) <= 1000),
  published boolean not null default false,
  created_by uuid references public.staff_accounts(user_id) on delete set null,
  created_at timestamptz not null default now()
);

create function public.current_staff_role()
returns text language sql stable security definer set search_path = '' as $$
  select role from public.staff_accounts
  where user_id = (select auth.uid()) and not suspended
$$;

alter table public.staff_accounts enable row level security;
alter table public.audit_logs enable row level security;
alter table public.player_profiles enable row level security;
alter table public.player_private_ids enable row level security;
alter table public.squads enable row level security;
alter table public.squad_memberships enable row level security;
alter table public.organizations enable row level security;
alter table public.tournaments enable row level security;

revoke all on
  public.staff_accounts,
  public.audit_logs,
  public.player_profiles,
  public.player_private_ids,
  public.squads,
  public.squad_memberships,
  public.organizations,
  public.tournaments
from anon, authenticated;

-- Visitors see published public directories only.
grant select on
  public.player_profiles,
  public.squads,
  public.squad_memberships,
  public.organizations,
  public.tournaments
to anon, authenticated;

-- Private tables are accessible only to authenticated active staff via RLS.
grant select on
  public.staff_accounts,
  public.audit_logs,
  public.player_private_ids
to authenticated;

create policy profile_public on public.player_profiles for select using (true);
create policy squad_public on public.squads for select using (true);
create policy organization_public on public.organizations for select using (true);
create policy roster_public on public.squad_memberships for select to anon using (
  left_at is null
);
create policy roster_staff on public.squad_memberships for select to authenticated using (
  left_at is null or public.current_staff_role() in ('super_admin','admin','organizer')
);
create policy tournament_public on public.tournaments for select to anon using (
  published
);
create policy tournament_staff on public.tournaments for select to authenticated using (
  published or public.current_staff_role() in ('super_admin','admin','organizer')
);
create policy private_ids_staff on public.player_private_ids for select to authenticated using (
  public.current_staff_role() in ('super_admin','admin','organizer')
);
create policy staff_read on public.staff_accounts for select to authenticated using (
  user_id = (select auth.uid()) or public.current_staff_role() in ('super_admin','admin')
);
create policy audit_admin_read on public.audit_logs for select to authenticated using (
  public.current_staff_role() in ('super_admin','admin')
);

create function public.manage_staff(
  p_action text,
  p_user_id uuid,
  p_email text default '',
  p_name text default '',
  p_role text default ''
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  target_role text;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into actor_role from public.staff_accounts where user_id = actor and not suspended;
  if coalesce(actor_role, '') not in ('super_admin','admin') then raise exception 'Admin access required'; end if;
  if p_user_id = actor then raise exception 'Cannot modify your own staff account'; end if;

  select role into target_role from public.staff_accounts where user_id = p_user_id for update;
  if target_role = 'super_admin' then raise exception 'Super admin account is protected'; end if;
  if actor_role = 'admin' and target_role = 'admin' then
    raise exception 'Only super admin can modify admin accounts';
  end if;

  if p_action = 'assign' then
    if coalesce(p_role, '') not in ('admin','organizer') then raise exception 'Invalid staff role'; end if;
    if actor_role = 'admin' and p_role <> 'organizer' then
      raise exception 'Only super admin can assign admin accounts';
    end if;
    insert into public.staff_accounts(user_id, email, display_name, role, suspended, created_by)
      values (p_user_id, lower(trim(p_email)), trim(p_name), p_role, false, actor)
    on conflict(user_id) do update
      set email = excluded.email,
          display_name = excluded.display_name,
          role = excluded.role,
          suspended = false;
  elsif p_action = 'suspend' then
    if target_role is null then raise exception 'Staff account not found'; end if;
    update public.staff_accounts set suspended = true where user_id = p_user_id;
  elsif p_action = 'unsuspend' then
    if target_role is null then raise exception 'Staff account not found'; end if;
    update public.staff_accounts set suspended = false where user_id = p_user_id;
  elsif p_action = 'revoke' then
    if target_role is null then raise exception 'Staff account not found'; end if;
    delete from public.staff_accounts where user_id = p_user_id;
  else
    raise exception 'Invalid staff action';
  end if;

  insert into public.audit_logs(actor_id, actor_role, action, target, details)
    values (actor, actor_role, 'staff:' || p_action, p_user_id::text, coalesce(nullif(p_role,''), coalesce(target_role,'')));
end $$;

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
  actor uuid := auth.uid();
  actor_role text;
  pid uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into actor_role from public.staff_accounts where user_id = actor and not suspended;
  if coalesce(actor_role, '') not in ('super_admin','admin','organizer') then
    raise exception 'Organizer access required';
  end if;

  insert into public.player_profiles(handle, display_name, ign, role, bio, created_by)
    values (p_handle, trim(p_name), trim(p_ign), trim(p_role), trim(p_bio), actor)
  on conflict(handle) do update
    set display_name = excluded.display_name,
        ign = excluded.ign,
        role = excluded.role,
        bio = excluded.bio
  returning id into pid;

  insert into public.player_private_ids(player_id, game_id, server_id, contact_note)
    values (pid, trim(p_game_id), trim(p_server_id), trim(p_contact))
  on conflict(player_id) do update
    set game_id = excluded.game_id,
        server_id = excluded.server_id,
        contact_note = excluded.contact_note;

  insert into public.audit_logs(actor_id, actor_role, action, target, details)
    values (actor, actor_role, 'player:save', p_handle, trim(p_name));
  return pid;
end $$;

create function public.create_squad(p_slug text, p_name text, p_tag text, p_bio text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  new_id uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into actor_role from public.staff_accounts where user_id = actor and not suspended;
  if coalesce(actor_role, '') not in ('super_admin','admin','organizer') then
    raise exception 'Organizer access required';
  end if;

  insert into public.squads(slug, name, tag, bio, created_by)
    values (p_slug, trim(p_name), trim(p_tag), trim(p_bio), actor)
  returning id into new_id;

  insert into public.audit_logs(actor_id, actor_role, action, target, details)
    values (actor, actor_role, 'squad:create', p_slug, trim(p_name));
  return new_id;
end $$;

create function public.manage_squad(
  p_squad uuid,
  p_action text,
  p_target text,
  p_value text default '',
  p_extra text default ''
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  target uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into actor_role from public.staff_accounts where user_id = actor and not suspended;
  if coalesce(actor_role, '') not in ('super_admin','admin','organizer') then
    raise exception 'Organizer access required';
  end if;
  perform 1 from public.squads where id = p_squad for update;
  if not found then raise exception 'Squad not found'; end if;

  if p_action = 'edit' then
    update public.squads set name = trim(p_target), tag = trim(p_value), bio = trim(p_extra) where id = p_squad;
  else
    select id into target from public.player_profiles where handle = p_target;
    if target is null then raise exception 'Player not found'; end if;
    if p_action = 'add' then
      if coalesce(p_value, '') not in ('captain','manager','player') then raise exception 'Invalid squad role'; end if;
      if coalesce(p_extra, '') not in ('starter','substitute') then raise exception 'Invalid roster slot'; end if;
      insert into public.squad_memberships(squad_id, player_id, role, slot)
        values (p_squad, target, p_value, p_extra);
    elsif p_action = 'role' then
      if coalesce(p_value, '') not in ('captain','manager','player') then raise exception 'Invalid squad role'; end if;
      update public.squad_memberships set role = p_value
        where squad_id = p_squad and player_id = target and left_at is null;
      if not found then raise exception 'Active roster member not found'; end if;
    elsif p_action = 'slot' then
      if coalesce(p_value, '') not in ('starter','substitute') then raise exception 'Invalid roster slot'; end if;
      update public.squad_memberships set slot = p_value
        where squad_id = p_squad and player_id = target and left_at is null;
      if not found then raise exception 'Active roster member not found'; end if;
    elsif p_action = 'remove' then
      update public.squad_memberships set left_at = now()
        where squad_id = p_squad and player_id = target and left_at is null;
      if not found then raise exception 'Active roster member not found'; end if;
    else
      raise exception 'Invalid squad action';
    end if;
  end if;

  insert into public.audit_logs(actor_id, actor_role, action, target, details)
    values (actor, actor_role, 'squad:' || p_action, p_squad::text, p_target);
end $$;

create function public.create_organization(p_slug text, p_name text, p_bio text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  new_id uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into actor_role from public.staff_accounts where user_id = actor and not suspended;
  if coalesce(actor_role, '') not in ('super_admin','admin','organizer') then
    raise exception 'Organizer access required';
  end if;

  insert into public.organizations(slug, name, bio, owner_user_id)
    values (p_slug, trim(p_name), trim(p_bio), actor)
  returning id into new_id;

  insert into public.audit_logs(actor_id, actor_role, action, target, details)
    values (actor, actor_role, 'organization:create', p_slug, trim(p_name));
  return new_id;
end $$;

create function public.manage_organization(p_org uuid, p_name text, p_bio text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  org_owner uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into actor_role from public.staff_accounts where user_id = actor and not suspended;
  if coalesce(actor_role, '') not in ('super_admin','admin','organizer') then
    raise exception 'Organizer access required';
  end if;
  select owner_user_id into org_owner from public.organizations where id = p_org for update;
  if not found then raise exception 'Organization not found'; end if;
  if actor_role = 'organizer' and org_owner is distinct from actor then
    raise exception 'Organization access required';
  end if;

  update public.organizations set name = trim(p_name), bio = trim(p_bio) where id = p_org;
  insert into public.audit_logs(actor_id, actor_role, action, target, details)
    values (actor, actor_role, 'organization:edit', p_org::text, trim(p_name));
end $$;

create function public.save_tournament(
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
  actor uuid := auth.uid();
  actor_role text;
  existing_owner uuid;
  tid uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select role into actor_role from public.staff_accounts where user_id = actor and not suspended;
  if coalesce(actor_role, '') not in ('super_admin','admin','organizer') then
    raise exception 'Organizer access required';
  end if;

  select created_by into existing_owner from public.tournaments where slug = p_slug for update;
  if found and actor_role = 'organizer' and existing_owner is distinct from actor then
    raise exception 'Tournament access required';
  end if;

  insert into public.tournaments(slug, name, organization_id, game, status, prize_pool, max_squads, starts_on, description, published, created_by)
    values (p_slug, trim(p_name), p_org, trim(p_game), p_status, trim(p_prize), p_max, p_starts, trim(p_desc), p_published, actor)
  on conflict(slug) do update
    set name = excluded.name,
        organization_id = excluded.organization_id,
        game = excluded.game,
        status = excluded.status,
        prize_pool = excluded.prize_pool,
        max_squads = excluded.max_squads,
        starts_on = excluded.starts_on,
        description = excluded.description,
        published = excluded.published
  returning id into tid;

  insert into public.audit_logs(actor_id, actor_role, action, target, details)
    values (actor, actor_role, 'tournament:save', p_slug, case when p_published then 'published' else 'draft' end);
  return tid;
end $$;

revoke execute on function
  public.current_staff_role(),
  public.manage_staff(text,uuid,text,text,text),
  public.save_player(text,text,text,text,text,text,text,text),
  public.create_squad(text,text,text,text),
  public.manage_squad(uuid,text,text,text,text),
  public.create_organization(text,text,text),
  public.manage_organization(uuid,text,text),
  public.save_tournament(text,text,uuid,text,text,text,int,date,text,boolean)
from public, anon;

grant execute on function
  public.current_staff_role(),
  public.manage_staff(text,uuid,text,text,text),
  public.save_player(text,text,text,text,text,text,text,text),
  public.create_squad(text,text,text,text),
  public.manage_squad(uuid,text,text,text,text),
  public.create_organization(text,text,text),
  public.manage_organization(uuid,text,text),
  public.save_tournament(text,text,uuid,text,text,text,int,date,text,boolean)
to authenticated;
