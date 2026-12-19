create table public.player_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  display_name text not null check (char_length(trim(display_name)) between 2 and 50),
  ign text not null check (char_length(trim(ign)) between 2 and 40),
  role text not null check (role in ('Jungle','Gold lane','Mid lane','EXP lane','Roam')),
  bio text not null default '' check (char_length(bio) <= 500)
);
create table public.mlbb_accounts (
  user_id uuid primary key references public.player_profiles(id) on delete cascade,
  player_id text not null check (player_id ~ '^[0-9]{4,20}$'),
  server_id text not null check (server_id ~ '^[0-9]{2,10}$'),
  unique (player_id, server_id)
);
create table public.squads (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  name text not null check (char_length(trim(name)) between 2 and 50),
  tag text unique not null check (tag ~ '^[A-Z0-9]{2,6}$'),
  bio text not null default '' check (char_length(bio) <= 500),
  owner_id uuid not null references public.player_profiles(id),
  created_at timestamptz not null default now()
);
create table public.squad_memberships (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id),
  player_id uuid not null references public.player_profiles(id),
  role text not null check (role in ('owner','manager','captain','player')),
  slot text not null check (slot in ('starter','substitute')),
  joined_at timestamptz not null default now(),
  left_at timestamptz
);
create unique index one_active_mlbb_squad on public.squad_memberships(player_id) where left_at is null;
create index squad_roster on public.squad_memberships(squad_id) where left_at is null;
create table public.squad_invites (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id),
  player_id uuid not null references public.player_profiles(id),
  slot text not null check (slot in ('starter','substitute')),
  status text not null default 'pending' check (status in ('pending','accepted','declined','revoked')),
  created_at timestamptz not null default now()
);
create unique index one_pending_invite on public.squad_invites(squad_id,player_id) where status='pending';
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  name text not null check (char_length(trim(name)) between 2 and 50),
  bio text not null default '' check (char_length(bio) <= 500)
);
create table public.organization_memberships (
  organization_id uuid references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','tournament_admin','referee')),
  primary key (organization_id,user_id)
);
create table public.platform_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin','staff'))
);
alter table public.player_profiles enable row level security;
alter table public.mlbb_accounts enable row level security;
alter table public.squads enable row level security;
alter table public.squad_memberships enable row level security;
alter table public.squad_invites enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.platform_staff enable row level security;
revoke all on public.player_profiles, public.mlbb_accounts, public.squads, public.squad_memberships,
  public.squad_invites, public.organizations, public.organization_memberships, public.platform_staff from anon, authenticated;
grant select on public.player_profiles, public.squads, public.organizations, public.squad_memberships to anon, authenticated;
grant select on public.mlbb_accounts, public.squad_invites, public.organization_memberships, public.platform_staff to authenticated;
grant insert on public.player_profiles, public.mlbb_accounts to authenticated;
grant update(display_name,ign,role,bio) on public.player_profiles to authenticated;
grant update(player_id,server_id) on public.mlbb_accounts to authenticated;
create policy profile_public on public.player_profiles for select using (true);
create policy profile_insert on public.player_profiles for insert to authenticated with check (id=(select auth.uid()));
create policy profile_update on public.player_profiles for update to authenticated using (id=(select auth.uid()));
create policy own_game_account on public.mlbb_accounts for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy squad_public on public.squads for select using (true);
create policy roster_public on public.squad_memberships for select using (left_at is null or player_id=(select auth.uid()));
create policy invite_private on public.squad_invites for select to authenticated using (
  player_id=(select auth.uid()) or exists(
    select 1 from public.squad_memberships m where m.squad_id=squad_invites.squad_id
      and m.player_id=(select auth.uid()) and m.left_at is null and m.role in ('owner','manager')
  )
);
create policy organization_public on public.organizations for select using (true);
create policy own_org_roles on public.organization_memberships for select to authenticated using (user_id=(select auth.uid()));
create policy own_platform_role on public.platform_staff for select to authenticated using (user_id=(select auth.uid()));

create function public.save_player_profile(p_handle text,p_name text,p_ign text,p_role text,p_bio text,p_player text,p_server text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  insert into public.player_profiles(id,handle,display_name,ign,role,bio)
    values(auth.uid(),p_handle,p_name,p_ign,p_role,p_bio)
  on conflict(id) do update set display_name=excluded.display_name,ign=excluded.ign,role=excluded.role,bio=excluded.bio;
  insert into public.mlbb_accounts(user_id,player_id,server_id) values(auth.uid(),p_player,p_server)
  on conflict(user_id) do update set player_id=excluded.player_id,server_id=excluded.server_id;
end $$;

create function public.create_squad(p_slug text,p_name text,p_tag text,p_bio text)
returns uuid language plpgsql security definer set search_path='' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  insert into public.squads(slug,name,tag,bio,owner_id) values(p_slug,p_name,p_tag,p_bio,auth.uid()) returning id into new_id;
  insert into public.squad_memberships(squad_id,player_id,role,slot) values(new_id,auth.uid(),'owner','starter');
  return new_id;
end $$;

create function public.manage_squad(p_squad uuid,p_action text,p_target text,p_value text,p_extra text default '')
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); owner uuid; member_role text; target uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  select owner_id into owner from public.squads where id=p_squad for update;
  select role into member_role from public.squad_memberships
    where squad_id=p_squad and player_id=actor and left_at is null;
  if member_role is null then raise exception 'Squad access required'; end if;
  select id into target from public.player_profiles where handle=p_target;
  if p_action='leave' and actor<>owner then
    update public.squad_memberships set left_at=now() where squad_id=p_squad and player_id=actor and left_at is null;
  elsif p_action='invite' and member_role in ('owner','manager') and target is not null and not exists (
    select 1 from public.squad_memberships where player_id=target and left_at is null
  ) then
    insert into public.squad_invites(squad_id,player_id,slot) values(p_squad,target,p_value);
  elsif p_action='revoke' and member_role in ('owner','manager') then
    update public.squad_invites set status='revoked' where squad_id=p_squad and player_id=target and status='pending';
  elsif p_action='edit' and member_role in ('owner','manager') then
    update public.squads set name=p_target,tag=p_value,bio=p_extra where id=p_squad;
  elsif p_action in ('remove','role','slot','transfer') and actor=owner and target<>owner and exists(
    select 1 from public.squad_memberships where squad_id=p_squad and player_id=target and left_at is null
  ) then
    case p_action
      when 'remove' then update public.squad_memberships set left_at=now() where squad_id=p_squad and player_id=target and left_at is null;
      when 'role' then
        if p_value not in ('manager','captain','player') then raise exception 'Invalid role'; end if;
        update public.squad_memberships set role=p_value where squad_id=p_squad and player_id=target and left_at is null;
      when 'slot' then update public.squad_memberships set slot=p_value where squad_id=p_squad and player_id=target and left_at is null;
      when 'transfer' then
        update public.squads set owner_id=target where id=p_squad;
        update public.squad_memberships set role=case when player_id=target then 'owner' else 'player' end
          where squad_id=p_squad and player_id in (actor,target) and left_at is null;
    end case;
  else raise exception 'Action unavailable for this roster or role';
  end if;
end $$;

create function public.respond_squad_invite(p_invite uuid,p_accept boolean)
returns void language plpgsql security definer set search_path='' as $$
declare invitation public.squad_invites; team uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select squad_id into team from public.squad_invites where id=p_invite and player_id=auth.uid();
  perform 1 from public.squads where id=team for update;
  select * into invitation from public.squad_invites where id=p_invite and player_id=auth.uid() and status='pending' for update;
  if not found then raise exception 'Invitation unavailable'; end if;
  if p_accept then
    insert into public.squad_memberships(squad_id,player_id,role,slot)
      values(invitation.squad_id,auth.uid(),'player',invitation.slot);
  end if;
  update public.squad_invites set status=case when p_accept then 'accepted' else 'declined' end where id=p_invite;
end $$;

create function public.create_organization(p_slug text,p_name text,p_bio text)
returns uuid language plpgsql security definer set search_path='' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  insert into public.organizations(slug,name,bio) values(p_slug,p_name,p_bio) returning id into new_id;
  insert into public.organization_memberships(organization_id,user_id,role) values(new_id,auth.uid(),'owner');
  return new_id;
end $$;

revoke execute on function public.save_player_profile(text,text,text,text,text,text,text),
 public.create_squad(text,text,text,text), public.manage_squad(uuid,text,text,text,text),
 public.respond_squad_invite(uuid,boolean), public.create_organization(text,text,text) from public, anon;
grant execute on function public.save_player_profile(text,text,text,text,text,text,text),
 public.create_squad(text,text,text,text), public.manage_squad(uuid,text,text,text,text),
 public.respond_squad_invite(uuid,boolean), public.create_organization(text,text,text) to authenticated;

create function public.manage_organization(p_org uuid,p_action text,p_target text,p_role text,p_bio text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target uuid;
begin
  if actor is null then raise exception 'Sign in required'; end if;
  perform 1 from public.organizations where id=p_org for update;
  if not exists(select 1 from public.organization_memberships where organization_id=p_org and user_id=actor and role='owner')
    then raise exception 'Organization ownership required';
  end if;
  if p_action='edit' then
    update public.organizations set name=p_target,bio=p_bio where id=p_org;
    return;
  end if;
  select id into target from public.player_profiles where handle=p_target;
  if target is null or target=actor then raise exception 'Choose another player'; end if;
  if p_action='assign' and p_role in ('admin','tournament_admin','referee') then
    insert into public.organization_memberships(organization_id,user_id,role) values(p_org,target,p_role)
    on conflict(organization_id,user_id) do update set role=excluded.role where organization_memberships.role<>'owner';
  elsif p_action='revoke' then
    delete from public.organization_memberships where organization_id=p_org and user_id=target and role<>'owner';
  else raise exception 'Invalid organization action';
  end if;
end $$;
revoke execute on function public.manage_organization(uuid,text,text,text,text) from public,anon;
grant execute on function public.manage_organization(uuid,text,text,text,text) to authenticated;
