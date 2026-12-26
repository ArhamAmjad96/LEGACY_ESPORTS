-- Competition tools: groups and brackets, announcements, uploads, analytics,
-- support requests and rankings. See docs/COMPETITION_TOOLS.md.
-- Every write is a security definer function that checks the caller's scope;
-- row level security guards every read. Nothing here adds a role.

-- 1. Match structure for groups and brackets.
alter table public.matches alter column squad_a drop not null;
alter table public.matches alter column squad_b drop not null;
alter table public.matches drop constraint matches_status_check;
alter table public.matches add constraint matches_status_check
  check (status in ('scheduled','completed','cancelled','bye'));
alter table public.matches add column stage text not null default 'custom'
  check (stage in ('custom','group','bracket'));
alter table public.matches add column group_label text check (group_label ~ '^[A-P]$');
alter table public.matches add column bracket_round int check (bracket_round between 1 and 7);
alter table public.matches add column bracket_position int check (bracket_position >= 1);
alter table public.matches add column best_of int not null default 1 check (best_of in (1,3,5,7));
alter table public.matches add column winner uuid references public.squads(id);
alter table public.matches add column next_match uuid references public.matches(id) on delete set null;
alter table public.matches add column next_slot text check (next_slot in ('a','b'));
alter table public.matches add constraint matches_stage_shape check (
  (stage = 'custom' and group_label is null and bracket_round is null and bracket_position is null)
  or (stage = 'group' and group_label is not null and bracket_round is null and bracket_position is null)
  or (stage = 'bracket' and group_label is null and bracket_round is not null and bracket_position is not null)
);
alter table public.matches add constraint matches_winner_side
  check (winner is null or winner = squad_a or winner = squad_b);
-- Results published before this migration get their winner.
update public.matches
  set winner = case when score_a > score_b then squad_a when score_b > score_a then squad_b end
where result_published and winner is null;
create unique index bracket_slot on public.matches(tournament_id, bracket_round, bracket_position)
  where stage = 'bracket';

create table public.tournament_groups (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  squad_id uuid not null references public.squads(id) on delete cascade,
  group_label text not null check (group_label ~ '^[A-P]$'),
  seed int not null check (seed >= 1),
  primary key (tournament_id, squad_id)
);

-- 2. Announcements at platform, organization and tournament scope.
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('platform','organization','tournament')),
  organization_id uuid references public.organizations(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 120),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  pinned boolean not null default false,
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (scope = 'platform' and organization_id is null and tournament_id is null)
    or (scope = 'organization' and organization_id is not null and tournament_id is null)
    or (scope = 'tournament' and tournament_id is not null and organization_id is null)
  ),
  check (not published or published_at is not null)
);
create index announcements_feed on public.announcements(scope, published, pinned desc, published_at desc);
create index announcements_org on public.announcements(organization_id) where organization_id is not null;
create index announcements_tournament on public.announcements(tournament_id) where tournament_id is not null;

-- 3. Logos, banners and match evidence. Files live in Supabase Storage.
alter table public.organizations add column logo_path text not null default '';
alter table public.organizations add column banner_path text not null default '';
alter table public.organizations add constraint organizations_logo_path check (
  logo_path = '' or starts_with(logo_path, 'organizations/' || id::text || '/logo-'));
alter table public.organizations add constraint organizations_banner_path check (
  banner_path = '' or starts_with(banner_path, 'organizations/' || id::text || '/banner-'));
alter table public.squads add column logo_path text not null default '';
alter table public.squads add constraint squads_logo_path check (
  logo_path = '' or starts_with(logo_path, 'squads/' || id::text || '/logo-'));
alter table public.tournaments add column banner_path text not null default '';
alter table public.tournaments add constraint tournaments_banner_path check (
  banner_path = '' or starts_with(banner_path, 'tournaments/' || id::text || '/banner-'));

create table public.match_evidence (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  path text unique not null check (starts_with(path, 'matches/' || match_id::text || '/')),
  note text not null default '' check (char_length(note) <= 300),
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index match_evidence_match on public.match_evidence(match_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', true, 2097152, array['image/png','image/jpeg','image/webp']),
  ('evidence', 'evidence', false, 10485760, array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 4. Support requests.
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  requester_name text not null,
  requester_email text,
  subject text not null check (char_length(trim(subject)) between 3 and 120),
  category text not null check (category in ('account','tournament','squad','report','other')),
  status text not null default 'open' check (status in ('open','answered','closed')),
  tournament_id uuid references public.tournaments(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_inbox on public.support_tickets(status, updated_at desc);
create index support_requester on public.support_tickets(created_by);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  staff boolean not null default false,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index support_thread on public.support_messages(ticket_id, created_at);

-- 5. Rankings. No official formula is approved, so every season stores its
--    own versioned points rule.
create table public.ranking_seasons (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9][a-z0-9-]{2,49}$'),
  name text not null check (char_length(trim(name)) between 2 and 80),
  starts_on date not null,
  ends_on date check (ends_on is null or ends_on >= starts_on),
  points_win int not null default 3 check (points_win between 0 and 10),
  points_draw int not null default 1 check (points_draw between 0 and 10),
  points_loss int not null default 0 check (points_loss between 0 and 10),
  rules_version int not null default 1 check (rules_version >= 1),
  status text not null default 'draft' check (status in ('draft','active','closed')),
  published boolean not null default false,
  computed_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index one_active_season on public.ranking_seasons((true)) where status = 'active';

create table public.ranking_entries (
  season_id uuid not null references public.ranking_seasons(id) on delete cascade,
  squad_id uuid not null references public.squads(id) on delete cascade,
  played int not null default 0,
  wins int not null default 0,
  draws int not null default 0,
  losses int not null default 0,
  score_for int not null default 0,
  score_against int not null default 0,
  adjustment int not null default 0,
  points int not null default 0,
  rank int not null check (rank >= 1),
  primary key (season_id, squad_id)
);

create table public.ranking_adjustments (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.ranking_seasons(id) on delete cascade,
  squad_id uuid not null references public.squads(id) on delete cascade,
  points int not null check (points between -100 and 100 and points <> 0),
  reason text not null check (char_length(trim(reason)) between 5 and 300),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- 6. Scope checks for the new objects.
create function public.can_post_announcement(p_scope text, p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case p_scope
    when 'platform' then p_target is null and public.has_permission('content')
    when 'organization' then p_target is not null and public.can_manage_org(p_target)
    when 'tournament' then p_target is not null and public.can_manage_tournament(p_target)
    else false
  end
$$;

-- Storage object names: <folder>/<uuid>/<file>.
create function public.storage_target(p_name text, p_folder text)
returns uuid language plpgsql immutable set search_path = '' as $$
declare
  v_parts text[] := string_to_array(coalesce(p_name, ''), '/');
begin
  if coalesce(array_length(v_parts, 1), 0) <> 3 or v_parts[1] <> p_folder
     or v_parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return v_parts[2]::uuid;
end $$;

create function public.can_upload_media(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    case
      when p_name ~ '^organizations/[0-9a-f-]{36}/(logo|banner)-[a-z0-9-]{1,40}\.(png|jpg|jpeg|webp)$'
        then public.can_manage_org(public.storage_target(p_name, 'organizations'))
      when p_name ~ '^squads/[0-9a-f-]{36}/logo-[a-z0-9-]{1,40}\.(png|jpg|jpeg|webp)$'
        then public.can_manage_squad(public.storage_target(p_name, 'squads'))
      when p_name ~ '^tournaments/[0-9a-f-]{36}/banner-[a-z0-9-]{1,40}\.(png|jpg|jpeg|webp)$'
        then public.can_manage_tournament(public.storage_target(p_name, 'tournaments'))
    end,
    false)
$$;

create function public.can_handle_evidence(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    p_name ~ '^matches/[0-9a-f-]{36}/[a-z0-9-]{1,40}\.(png|jpg|jpeg|webp|pdf)$'
    and (
      public.is_match_referee(public.storage_target(p_name, 'matches'))
      or exists (
        select 1 from public.matches m
        where m.id = public.storage_target(p_name, 'matches')
          and public.can_manage_tournament(m.tournament_id)
      )
    ),
    false)
$$;

-- 7. Row level security.
alter table public.tournament_groups enable row level security;
alter table public.announcements enable row level security;
alter table public.match_evidence enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.ranking_seasons enable row level security;
alter table public.ranking_entries enable row level security;
alter table public.ranking_adjustments enable row level security;

revoke all on
  public.tournament_groups,
  public.announcements,
  public.match_evidence,
  public.support_tickets,
  public.support_messages,
  public.ranking_seasons,
  public.ranking_entries,
  public.ranking_adjustments
from anon, authenticated;
grant select on
  public.tournament_groups,
  public.announcements,
  public.ranking_seasons,
  public.ranking_entries
to anon, authenticated;
grant select on
  public.match_evidence,
  public.support_tickets,
  public.support_messages,
  public.ranking_adjustments
to authenticated;

create policy group_read on public.tournament_groups for select using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.published)
  or public.can_manage_tournament(tournament_id)
  or public.is_tournament_referee(tournament_id)
);
create policy announcement_read on public.announcements for select using (
  (published and (
    scope <> 'tournament'
    or exists (select 1 from public.tournaments t where t.id = tournament_id and t.published)
  ))
  or (scope = 'platform' and public.has_permission('content'))
  or (scope = 'organization' and public.can_manage_org(organization_id))
  or (scope = 'tournament' and public.can_manage_tournament(tournament_id))
);
create policy evidence_read on public.match_evidence for select to authenticated using (
  public.is_match_referee(match_id)
  or exists (
    select 1 from public.matches m
    where m.id = match_id and public.can_manage_tournament(m.tournament_id)
  )
);
create policy ticket_read on public.support_tickets for select to authenticated using (
  created_by = (select public.current_account()) or public.has_permission('support')
);
create policy ticket_message_read on public.support_messages for select to authenticated using (
  exists (
    select 1 from public.support_tickets t
    where t.id = ticket_id
      and (t.created_by = (select public.current_account()) or public.has_permission('support'))
  )
);
create policy season_read on public.ranking_seasons for select using (
  published or public.has_permission('rankings')
);
create policy ranking_entry_read on public.ranking_entries for select using (
  exists (select 1 from public.ranking_seasons s where s.id = season_id and s.published)
  or public.has_permission('rankings')
);
create policy ranking_adjustment_read on public.ranking_adjustments for select to authenticated using (
  public.has_permission('rankings')
);

-- Storage: only the right scope may upload; evidence is private.
create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.can_upload_media(name));
create policy media_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.can_upload_media(name))
  with check (bucket_id = 'media' and public.can_upload_media(name));
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.can_upload_media(name));
create policy evidence_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'evidence' and public.can_handle_evidence(name));
create policy evidence_select on storage.objects for select to authenticated
  using (bucket_id = 'evidence' and public.can_handle_evidence(name));

-- 8. Groups and brackets.
create function public.round_name(p_round int, p_rounds int)
returns text language sql immutable set search_path = '' as $$
  select case p_rounds - p_round
    when 0 then 'Final'
    when 1 then 'Semifinal'
    when 2 then 'Quarterfinal'
    else 'Round of ' || (2 ^ (p_rounds - p_round + 1))::int
  end
$$;

-- Moves a decided winner into the next bracket match.
create function public.advance_winner(p_match uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_winner uuid;
  v_next uuid;
  v_slot text;
begin
  select winner, next_match, next_slot into v_winner, v_next, v_slot
  from public.matches where id = p_match;
  if v_winner is null or v_next is null then return; end if;
  if v_slot = 'a' then
    update public.matches set squad_a = v_winner where id = v_next and not result_published;
  else
    update public.matches set squad_b = v_winner where id = v_next and not result_published;
  end if;
end $$;

create function public.group_standings(p_tournament uuid)
returns table (
  group_label text,
  squad_id uuid,
  squad_name text,
  squad_tag text,
  played int,
  wins int,
  draws int,
  losses int,
  score_for int,
  score_against int,
  points int,
  "position" int
)
language sql stable set search_path = '' as $$
  with games as (
    select m.group_label as grp, m.squad_a as squad, m.score_a as sf, m.score_b as sa
    from public.matches m
    where m.tournament_id = p_tournament and m.stage = 'group' and m.result_published
    union all
    select m.group_label, m.squad_b, m.score_b, m.score_a
    from public.matches m
    where m.tournament_id = p_tournament and m.stage = 'group' and m.result_published
  ),
  totals as (
    select g.group_label as grp, g.squad_id as squad, s.name, s.tag,
      count(x.squad)::int as played,
      (count(x.squad) filter (where x.sf > x.sa))::int as wins,
      (count(x.squad) filter (where x.sf = x.sa))::int as draws,
      (count(x.squad) filter (where x.sf < x.sa))::int as losses,
      coalesce(sum(x.sf), 0)::int as sf,
      coalesce(sum(x.sa), 0)::int as sa
    from public.tournament_groups g
    join public.squads s on s.id = g.squad_id
    left join games x on x.squad = g.squad_id and x.grp = g.group_label
    where g.tournament_id = p_tournament
    group by g.group_label, g.squad_id, s.name, s.tag
  )
  select t.grp, t.squad, t.name, t.tag, t.played, t.wins, t.draws, t.losses, t.sf, t.sa,
    3 * t.wins + t.draws,
    (row_number() over (
      partition by t.grp
      order by 3 * t.wins + t.draws desc, t.sf - t.sa desc, t.sf desc, t.name, t.squad
    ))::int
  from totals t
  order by 1, 12
$$;

create function public.generate_groups(p_tournament uuid, p_groups int, p_best_of int default 1)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_squads uuid[];
  v_members uuid[];
  v_rotation uuid[];
  v_n int;
  v_size int;
  v_group int;
  v_label text;
  v_count int := 0;
  v_round int;
  v_i int;
begin
  if not public.can_manage_tournament(p_tournament) then raise exception 'Tournament Admin access required'; end if;
  if p_groups is null or p_groups < 1 or p_groups > 16 then raise exception 'Pick between 1 and 16 groups'; end if;
  if coalesce(p_best_of, 0) not in (1,3,5,7) then raise exception 'Series length must be 1, 3, 5 or 7'; end if;
  perform 1 from public.tournaments where id = p_tournament for update;
  if exists (select 1 from public.matches where tournament_id = p_tournament and stage = 'group')
     or exists (select 1 from public.tournament_groups where tournament_id = p_tournament) then
    raise exception 'This tournament already has a group stage. Remove it first.';
  end if;
  select array_agg(r.squad_id order by r.created_at, s.name, s.id) into v_squads
  from public.tournament_registrations r
  join public.squads s on s.id = r.squad_id
  where r.tournament_id = p_tournament and r.status = 'approved';
  v_n := coalesce(array_length(v_squads, 1), 0);
  if v_n < p_groups * 2 then raise exception 'Each group needs at least 2 approved squads'; end if;

  -- Snake seeding in registration order: A B C, C B A, A B C ...
  for v_i in 1..v_n loop
    v_group := (v_i - 1) % p_groups;
    if ((v_i - 1) / p_groups) % 2 = 1 then v_group := p_groups - 1 - v_group; end if;
    insert into public.tournament_groups(tournament_id, squad_id, group_label, seed)
      values (p_tournament, v_squads[v_i], chr(65 + v_group), v_i);
  end loop;

  -- Round robin in each group (circle method; an odd group gets a rest slot).
  for v_group in 0..p_groups - 1 loop
    v_label := chr(65 + v_group);
    select array_agg(g.squad_id order by g.seed) into v_members
    from public.tournament_groups g
    where g.tournament_id = p_tournament and g.group_label = v_label;
    v_size := array_length(v_members, 1);
    if v_size % 2 = 1 then
      v_members := array_append(v_members, null::uuid);
      v_size := v_size + 1;
    end if;
    v_rotation := v_members;
    for v_round in 1..v_size - 1 loop
      for v_i in 1..v_size / 2 loop
        if v_rotation[v_i] is not null and v_rotation[v_size + 1 - v_i] is not null then
          insert into public.matches(tournament_id, round, squad_a, squad_b, stage, group_label, best_of, created_by)
          values (p_tournament, 'Group ' || v_label || ' · Round ' || v_round,
                  v_rotation[v_i], v_rotation[v_size + 1 - v_i], 'group', v_label, p_best_of, v_actor);
          v_count := v_count + 1;
        end if;
      end loop;
      v_rotation := array[v_rotation[1], v_rotation[v_size]] || v_rotation[2:v_size - 1];
    end loop;
  end loop;

  perform public.audit(public.tournament_capacity(p_tournament), 'stage:groups', p_tournament::text,
    p_groups || ' groups, ' || v_count || ' matches');
  return v_count;
end $$;

create function public.generate_bracket(
  p_tournament uuid,
  p_seeds uuid[] default null,
  p_best_of int default 3,
  p_advance int default null
)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_seeds uuid[];
  v_order int[] := array[1, 2];
  v_next_order int[];
  v_next_ids uuid[] := '{}';
  v_round_ids uuid[];
  v_n int;
  v_size int := 2;
  v_rounds int := 1;
  v_round int;
  v_pos int;
  v_seed int;
  v_id uuid;
  v_count int := 0;
begin
  if not public.can_manage_tournament(p_tournament) then raise exception 'Tournament Admin access required'; end if;
  if coalesce(p_best_of, 0) not in (1,3,5,7) then raise exception 'Series length must be 1, 3, 5 or 7'; end if;
  perform 1 from public.tournaments where id = p_tournament for update;
  if exists (select 1 from public.matches where tournament_id = p_tournament and stage = 'bracket') then
    raise exception 'This tournament already has a bracket. Remove it first.';
  end if;

  if p_seeds is not null then
    if exists (select 1 from unnest(p_seeds) x where x is null)
       or cardinality(p_seeds) <> (select count(distinct x) from unnest(p_seeds) x) then
      raise exception 'Seeds must be different squads';
    end if;
    if exists (
      select 1 from unnest(p_seeds) x
      where not exists (
        select 1 from public.tournament_registrations r
        where r.tournament_id = p_tournament and r.squad_id = x and r.status = 'approved'
      )
    ) then
      raise exception 'Every seed must be an approved squad';
    end if;
    v_seeds := p_seeds;
  elsif p_advance is not null then
    if p_advance < 1 or p_advance > 8 then raise exception 'Advance between 1 and 8 squads from each group'; end if;
    if not exists (select 1 from public.tournament_groups where tournament_id = p_tournament) then
      raise exception 'Generate and play the group stage first';
    end if;
    if exists (
      select 1 from public.matches
      where tournament_id = p_tournament and stage = 'group' and not result_published and status <> 'cancelled'
    ) then
      raise exception 'Publish every group match result first';
    end if;
    select array_agg(s.squad_id order by s."position", s.group_label) into v_seeds
    from public.group_standings(p_tournament) s
    where s."position" <= p_advance;
  else
    select array_agg(r.squad_id order by r.created_at, q.name, q.id) into v_seeds
    from public.tournament_registrations r
    join public.squads q on q.id = r.squad_id
    where r.tournament_id = p_tournament and r.status = 'approved';
  end if;

  v_n := coalesce(array_length(v_seeds, 1), 0);
  if v_n < 2 then raise exception 'A bracket needs at least 2 squads'; end if;

  -- Standard seeding order (1 v 8, 4 v 5, 2 v 7, 3 v 6 ...); byes go to top seeds.
  while v_size < v_n loop
    v_next_order := '{}';
    foreach v_seed in array v_order loop
      v_next_order := v_next_order || v_seed || (2 * v_size + 1 - v_seed);
    end loop;
    v_order := v_next_order;
    v_size := v_size * 2;
    v_rounds := v_rounds + 1;
  end loop;

  -- Build from the final backwards so each match can point to the next one.
  for v_round in reverse v_rounds..1 loop
    v_round_ids := '{}';
    for v_pos in 1..(v_size >> v_round) loop
      insert into public.matches(
        tournament_id, round, squad_a, squad_b, stage, bracket_round, bracket_position,
        best_of, next_match, next_slot, created_by
      ) values (
        p_tournament,
        public.round_name(v_round, v_rounds),
        case when v_round = 1 then v_seeds[v_order[2 * v_pos - 1]] end,
        case when v_round = 1 then v_seeds[v_order[2 * v_pos]] end,
        'bracket', v_round, v_pos, p_best_of,
        case when v_round < v_rounds then v_next_ids[(v_pos + 1) / 2] end,
        case when v_round < v_rounds then case when v_pos % 2 = 1 then 'a' else 'b' end end,
        v_actor
      ) returning id into v_id;
      v_round_ids := v_round_ids || v_id;
      v_count := v_count + 1;
    end loop;
    v_next_ids := v_round_ids;
  end loop;

  -- A squad without an opponent in the first round moves straight on.
  for v_id in
    select id from public.matches
    where tournament_id = p_tournament and stage = 'bracket' and bracket_round = 1
      and (squad_a is null or squad_b is null)
    order by bracket_position
  loop
    update public.matches set status = 'bye', winner = coalesce(squad_a, squad_b) where id = v_id;
    perform public.advance_winner(v_id);
  end loop;

  perform public.audit(public.tournament_capacity(p_tournament), 'stage:bracket', p_tournament::text,
    v_n || ' squads, ' || v_count || ' matches');
  return v_count;
end $$;

create function public.reset_stage(p_tournament uuid, p_stage text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_account();
  if not public.can_manage_tournament(p_tournament) then raise exception 'Tournament Admin access required'; end if;
  if p_stage not in ('group','bracket') then raise exception 'Invalid stage'; end if;
  perform 1 from public.tournaments where id = p_tournament for update;
  if exists (
    select 1 from public.matches m
    where m.tournament_id = p_tournament and m.stage = p_stage
      and (
        exists (select 1 from public.match_results r where r.match_id = m.id)
        or exists (select 1 from public.match_reports r where r.match_id = m.id)
        or exists (select 1 from public.match_evidence e where e.match_id = m.id)
      )
  ) then
    raise exception 'Results, reports or evidence already exist in this stage, so it cannot be removed';
  end if;
  delete from public.matches where tournament_id = p_tournament and stage = p_stage;
  if p_stage = 'group' then
    delete from public.tournament_groups where tournament_id = p_tournament;
  end if;
  perform public.audit(public.tournament_capacity(p_tournament), 'stage:reset', p_tournament::text, p_stage);
end $$;

create function public.schedule_match(p_match uuid, p_scheduled timestamptz, p_best_of int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tournament uuid;
  v_status text;
begin
  perform public.require_account();
  select tournament_id, status into v_tournament, v_status
  from public.matches where id = p_match for update;
  if not found then raise exception 'Match not found'; end if;
  if not public.can_manage_tournament(v_tournament) then raise exception 'Tournament Admin access required'; end if;
  if v_status in ('completed','bye') then raise exception 'This match is already completed'; end if;
  if coalesce(p_best_of, 0) not in (1,3,5,7) then raise exception 'Series length must be 1, 3, 5 or 7'; end if;
  update public.matches set scheduled_at = p_scheduled, best_of = p_best_of where id = p_match;
  perform public.audit(public.tournament_capacity(v_tournament), 'match:schedule', p_match::text,
    coalesce(p_scheduled::text, 'unscheduled') || ', best of ' || p_best_of);
end $$;

-- Custom matches only: group and bracket matches keep their pairings.
create or replace function public.save_match(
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
  if p_squad_a is null or p_squad_b is null or p_squad_a = p_squad_b or (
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
    where id = p_match and tournament_id = p_tournament and stage = 'custom' and not result_published
    returning id into v_id;
    if v_id is null then
      raise exception 'Match not found, part of a group or bracket, or its result is already published';
    end if;
  end if;
  perform public.audit(public.tournament_capacity(p_tournament), 'match:schedule', v_id::text, p_tournament::text);
  return v_id;
end $$;

-- Referees act only once both squads are known; brackets need a winner.
create or replace function public.referee_action(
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
  v_squad_a uuid;
  v_squad_b uuid;
  v_stage text;
  v_capacity text;
begin
  select tournament_id, result_published, squad_a, squad_b, stage
    into v_tournament, v_published, v_squad_a, v_squad_b, v_stage
  from public.matches where id = p_match for update;
  if not found then raise exception 'Match not found'; end if;
  if public.is_match_referee(p_match) then
    v_capacity := 'referee';
  elsif public.can_manage_tournament(v_tournament) then
    v_capacity := public.tournament_capacity(v_tournament);
  else
    raise exception 'Referee access required';
  end if;
  if p_action in ('checkin_a','checkin_b','submit') and (v_squad_a is null or v_squad_b is null) then
    raise exception 'This match is waiting for both squads';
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
    if v_stage = 'bracket' and p_score_a = p_score_b then
      raise exception 'A bracket match needs a winner';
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

-- Publishing sets the winner and moves them on in the bracket.
create or replace function public.review_match_result(p_match uuid, p_decision text)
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
      set score_a = v_a, score_b = v_b, result_published = true, status = 'completed',
          winner = case when v_a > v_b then squad_a when v_b > v_a then squad_b end
    where id = p_match;
    perform public.advance_winner(p_match);
  elsif p_decision = 'reject' then
    if v_status not in ('submitted','verified') then raise exception 'This result cannot be rejected'; end if;
    update public.match_results set status = 'rejected', verified_by = v_actor, verified_at = now()
    where match_id = p_match;
  else
    raise exception 'Invalid decision';
  end if;
  perform public.audit(public.tournament_capacity(v_tournament), 'result:' || p_decision, p_match::text, '');
end $$;

-- 9. Announcements.
create function public.save_announcement(
  p_id uuid,
  p_scope text,
  p_target uuid,
  p_title text,
  p_body text,
  p_pinned boolean default false,
  p_published boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_scope text := p_scope;
  v_target uuid := p_target;
  v_id uuid;
  v_publish boolean := coalesce(p_published, false);
begin
  if p_id is not null then
    select scope, coalesce(organization_id, tournament_id) into v_scope, v_target
    from public.announcements where id = p_id for update;
    if not found then raise exception 'Announcement not found'; end if;
  end if;
  if not public.can_post_announcement(v_scope, v_target) then
    raise exception 'You cannot post announcements here';
  end if;
  if p_id is null then
    insert into public.announcements(scope, organization_id, tournament_id, title, body, pinned, published, published_at, created_by)
    values (
      v_scope,
      case when v_scope = 'organization' then v_target end,
      case when v_scope = 'tournament' then v_target end,
      trim(coalesce(p_title, '')), trim(coalesce(p_body, '')), coalesce(p_pinned, false),
      v_publish, case when v_publish then now() end, v_actor
    ) returning id into v_id;
  else
    update public.announcements
      set title = trim(coalesce(p_title, '')), body = trim(coalesce(p_body, '')),
          pinned = coalesce(p_pinned, false), published = v_publish,
          published_at = case when v_publish then coalesce(published_at, now()) else published_at end,
          updated_at = now()
    where id = p_id returning id into v_id;
  end if;
  perform public.audit(
    case v_scope
      when 'platform' then public.platform_label()
      when 'organization' then public.org_capacity(v_target)
      else public.tournament_capacity(v_target)
    end,
    'announcement:' || case when p_id is null then 'create' else 'update' end,
    v_id::text,
    v_scope || case when v_publish then ', published' else ', draft' end);
  return v_id;
end $$;

create function public.delete_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_scope text;
  v_target uuid;
  v_published_at timestamptz;
begin
  perform public.require_account();
  select scope, coalesce(organization_id, tournament_id), published_at
    into v_scope, v_target, v_published_at
  from public.announcements where id = p_id for update;
  if not found or not public.can_post_announcement(v_scope, v_target) then
    raise exception 'Announcement not found';
  end if;
  if v_published_at is not null then
    raise exception 'Published announcements are kept. Unpublish it instead.';
  end if;
  delete from public.announcements where id = p_id;
  perform public.audit(
    case v_scope
      when 'platform' then public.platform_label()
      when 'organization' then public.org_capacity(v_target)
      else public.tournament_capacity(v_target)
    end,
    'announcement:delete', p_id::text, v_scope);
end $$;

-- 10. Uploads. The browser stores the file (Storage policies check scope),
--     then records it here, where the scope and path are checked again.
create function public.set_media(p_kind text, p_target uuid, p_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_path text := coalesce(trim(p_path), '');
  v_role text;
begin
  perform public.require_account();
  if v_path <> '' and not public.can_upload_media(v_path) then
    raise exception 'Invalid file path';
  end if;
  if p_kind in ('organization-logo','organization-banner') then
    if not public.can_manage_org(p_target) then raise exception 'Organization Admin access required'; end if;
    if v_path <> '' and not starts_with(v_path, 'organizations/' || p_target::text || '/'
        || case when p_kind = 'organization-logo' then 'logo-' else 'banner-' end) then
      raise exception 'Invalid file path';
    end if;
    if p_kind = 'organization-logo' then
      update public.organizations set logo_path = v_path where id = p_target;
    else
      update public.organizations set banner_path = v_path where id = p_target;
    end if;
    if not found then raise exception 'Organization not found'; end if;
    v_role := public.org_capacity(p_target);
  elsif p_kind = 'squad-logo' then
    if not public.can_manage_squad(p_target) then raise exception 'Squad Leader access required'; end if;
    if v_path <> '' and not starts_with(v_path, 'squads/' || p_target::text || '/logo-') then
      raise exception 'Invalid file path';
    end if;
    update public.squads set logo_path = v_path where id = p_target;
    if not found then raise exception 'Squad not found'; end if;
    v_role := public.squad_capacity(p_target);
  elsif p_kind = 'tournament-banner' then
    if not public.can_manage_tournament(p_target) then raise exception 'Tournament Admin access required'; end if;
    if v_path <> '' and not starts_with(v_path, 'tournaments/' || p_target::text || '/banner-') then
      raise exception 'Invalid file path';
    end if;
    update public.tournaments set banner_path = v_path where id = p_target;
    if not found then raise exception 'Tournament not found'; end if;
    v_role := public.tournament_capacity(p_target);
  else
    raise exception 'Invalid upload kind';
  end if;
  perform public.audit(v_role, 'media:' || p_kind, p_target::text,
    case when v_path = '' then 'removed' else v_path end);
end $$;

create function public.add_match_evidence(p_match uuid, p_path text, p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_tournament uuid;
  v_id uuid;
begin
  select tournament_id into v_tournament from public.matches where id = p_match;
  if not found then raise exception 'Match not found'; end if;
  if not starts_with(coalesce(p_path, ''), 'matches/' || p_match::text || '/')
     or not public.can_handle_evidence(p_path) then
    raise exception 'Referee or Tournament Admin access required for this file';
  end if;
  insert into public.match_evidence(match_id, path, note, uploaded_by)
    values (p_match, p_path, trim(coalesce(p_note, '')), v_actor)
  returning id into v_id;
  perform public.audit(
    case when public.is_match_referee(p_match) then 'referee' else public.tournament_capacity(v_tournament) end,
    'match:evidence', p_match::text, p_path);
  return v_id;
end $$;

-- 11. Analytics. Each checks scope first and returns one JSON object.
create function public.platform_analytics()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb := '{}'::jsonb;
begin
  if public.platform_label() is null then raise exception 'Platform access required'; end if;
  if public.has_permission('users') then
    v := v || jsonb_build_object('users', jsonb_build_object(
      'accounts', (select count(*) from public.accounts),
      'suspended', (select count(*) from public.accounts where suspended),
      'new_7_days', (select count(*) from public.accounts where created_at >= now() - interval '7 days'),
      'new_30_days', (select count(*) from public.accounts where created_at >= now() - interval '30 days'),
      'weekly_signups', (
        select coalesce(jsonb_agg(jsonb_build_object('week', w.week, 'count', w.n) order by w.week), '[]'::jsonb)
        from (
          select gs::date as week,
            (select count(*) from public.accounts a where a.created_at >= gs and a.created_at < gs + interval '7 days') as n
          from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') gs
        ) w
      )
    ));
  end if;
  if public.has_permission('organizations') then
    v := v || jsonb_build_object('organizations', jsonb_build_object(
      'total', (select count(*) from public.organizations),
      'without_admin', (
        select count(*) from public.organizations o
        where not exists (
          select 1 from public.organization_members m
          join public.accounts a on a.user_id = m.user_id
          where m.organization_id = o.id and not a.suspended
        )
      ),
      'unlimited_hosting', (select count(*) from public.organizations where unlimited_hosting)
    ));
  end if;
  if public.has_permission('tournaments') then
    v := v || jsonb_build_object('tournaments', jsonb_build_object(
      'by_status', (
        select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
        from (select status, count(*) as n from public.tournaments group by status) s
      ),
      'published', (select count(*) from public.tournaments where published),
      'registrations', (
        select jsonb_build_object(
          'pending', count(*) filter (where status = 'pending'),
          'approved', count(*) filter (where status = 'approved'),
          'rejected', count(*) filter (where status = 'rejected'),
          'withdrawn', count(*) filter (where status = 'withdrawn'))
        from public.tournament_registrations
      ),
      'matches', (
        select jsonb_build_object(
          'scheduled', count(*) filter (where status = 'scheduled'),
          'completed', count(*) filter (where status = 'completed'),
          'bye', count(*) filter (where status = 'bye'))
        from public.matches
      ),
      'results_to_review', (select count(*) from public.match_results where status in ('submitted','verified')),
      'reports_30_days', (select count(*) from public.match_reports where created_at >= now() - interval '30 days')
    ));
  end if;
  if public.has_permission('hosting') then
    v := v || jsonb_build_object('hosting', jsonb_build_object(
      'pending', (select count(*) from public.hosting_requests where status = 'pending'),
      'approved', (select count(*) from public.hosting_requests where status = 'approved'),
      'rejected', (select count(*) from public.hosting_requests where status = 'rejected'),
      'available', (select count(*) from public.hosting_entitlements where consumed_at is null),
      'used', (select count(*) from public.hosting_entitlements where consumed_at is not null)
    ));
  end if;
  if public.has_permission('players') then
    v := v || jsonb_build_object('players', jsonb_build_object(
      'profiles', (select count(*) from public.player_profiles),
      'linked_to_account', (select count(*) from public.player_profiles where user_id is not null),
      'squads', (select count(*) from public.squads),
      'active_members', (select count(*) from public.squad_memberships where left_at is null)
    ));
  end if;
  if public.has_permission('content') then
    v := v || jsonb_build_object('content', jsonb_build_object(
      'published', (select count(*) from public.announcements where scope = 'platform' and published),
      'drafts', (select count(*) from public.announcements where scope = 'platform' and not published)
    ));
  end if;
  if public.has_permission('support') then
    v := v || jsonb_build_object('support', jsonb_build_object(
      'open', (select count(*) from public.support_tickets where status = 'open'),
      'answered', (select count(*) from public.support_tickets where status = 'answered'),
      'closed', (select count(*) from public.support_tickets where status = 'closed')
    ));
  end if;
  if public.has_permission('rankings') then
    v := v || jsonb_build_object('rankings', jsonb_build_object(
      'seasons', (select count(*) from public.ranking_seasons),
      'active_season', (select name from public.ranking_seasons where status = 'active')
    ));
  end if;
  return v;
end $$;

create function public.organization_analytics(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_manage_org(p_org) then raise exception 'Organization Admin access required'; end if;
  return jsonb_build_object(
    'tournaments', jsonb_build_object(
      'total', (select count(*) from public.tournaments where organization_id = p_org),
      'by_status', (
        select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
        from (
          select status, count(*) as n from public.tournaments
          where organization_id = p_org group by status
        ) s
      )
    ),
    'registrations', (
      select jsonb_build_object(
        'pending', count(*) filter (where r.status = 'pending'),
        'approved', count(*) filter (where r.status = 'approved'),
        'rejected', count(*) filter (where r.status = 'rejected'),
        'withdrawn', count(*) filter (where r.status = 'withdrawn'))
      from public.tournament_registrations r
      join public.tournaments t on t.id = r.tournament_id
      where t.organization_id = p_org
    ),
    'matches', (
      select jsonb_build_object(
        'scheduled', count(*) filter (where m.status = 'scheduled'),
        'completed', count(*) filter (where m.status = 'completed'))
      from public.matches m
      join public.tournaments t on t.id = m.tournament_id
      where t.organization_id = p_org
    ),
    'squads_participated', (
      select count(distinct r.squad_id)
      from public.tournament_registrations r
      join public.tournaments t on t.id = r.tournament_id
      where t.organization_id = p_org and r.status = 'approved'
    ),
    'hosting', jsonb_build_object(
      'available', (select count(*) from public.hosting_entitlements where organization_id = p_org and consumed_at is null),
      'used', (select count(*) from public.hosting_entitlements where organization_id = p_org and consumed_at is not null),
      'pending', (select count(*) from public.hosting_requests where organization_id = p_org and status = 'pending'),
      'unlimited', (select unlimited_hosting from public.organizations where id = p_org)
    ),
    'announcements', (
      select jsonb_build_object(
        'published', count(*) filter (where published),
        'drafts', count(*) filter (where not published))
      from public.announcements where organization_id = p_org
    )
  );
end $$;

create function public.tournament_analytics(p_tournament uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_manage_tournament(p_tournament) then raise exception 'Tournament Admin access required'; end if;
  return jsonb_build_object(
    'registrations', (
      select jsonb_build_object(
        'pending', count(*) filter (where r.status = 'pending'),
        'approved', count(*) filter (where r.status = 'approved'),
        'rejected', count(*) filter (where r.status = 'rejected'),
        'withdrawn', count(*) filter (where r.status = 'withdrawn'),
        'capacity', (select max_squads from public.tournaments where id = p_tournament))
      from public.tournament_registrations r where r.tournament_id = p_tournament
    ),
    'matches', (
      select jsonb_build_object(
        'scheduled', count(*) filter (where status = 'scheduled'),
        'completed', count(*) filter (where status = 'completed'),
        'bye', count(*) filter (where status = 'bye'),
        'total', count(*))
      from public.matches where tournament_id = p_tournament
    ),
    'check_in_rate', (
      select case when count(*) = 0 then null
        else round(100.0 * count(*) filter (where squad_a_checked_in and squad_b_checked_in) / count(*))::int end
      from public.matches
      where tournament_id = p_tournament and status in ('scheduled','completed')
        and squad_a is not null and squad_b is not null
    ),
    'results', (
      select jsonb_build_object(
        'submitted', count(*) filter (where r.status = 'submitted'),
        'verified', count(*) filter (where r.status = 'verified'),
        'rejected', count(*) filter (where r.status = 'rejected'),
        'published', count(*) filter (where r.status = 'published'))
      from public.match_results r
      join public.matches m on m.id = r.match_id
      where m.tournament_id = p_tournament
    ),
    'reports', (
      select jsonb_build_object(
        'dispute', count(*) filter (where r.kind = 'dispute'),
        'incident', count(*) filter (where r.kind = 'incident'))
      from public.match_reports r
      join public.matches m on m.id = r.match_id
      where m.tournament_id = p_tournament
    ),
    'evidence_files', (
      select count(*) from public.match_evidence e
      join public.matches m on m.id = e.match_id
      where m.tournament_id = p_tournament
    )
  );
end $$;

create function public.squad_analytics(p_squad uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_played int;
  v_wins int;
  v_draws int;
  v_losses int;
begin
  if not public.can_manage_squad(p_squad) then raise exception 'Squad Leader access required'; end if;
  select count(*),
    count(*) filter (where g.sf > g.sa),
    count(*) filter (where g.sf = g.sa),
    count(*) filter (where g.sf < g.sa)
  into v_played, v_wins, v_draws, v_losses
  from (
    select case when m.squad_a = p_squad then m.score_a else m.score_b end as sf,
           case when m.squad_a = p_squad then m.score_b else m.score_a end as sa
    from public.matches m
    where m.result_published and m.status = 'completed' and p_squad in (m.squad_a, m.squad_b)
  ) g;
  return jsonb_build_object(
    'played', v_played,
    'wins', v_wins,
    'draws', v_draws,
    'losses', v_losses,
    'win_rate', case when v_played = 0 then null else round(100.0 * v_wins / v_played)::int end,
    'tournaments_entered', (
      select count(*) from public.tournament_registrations
      where squad_id = p_squad and status in ('pending','approved')
    ),
    'tournaments_approved', (
      select count(*) from public.tournament_registrations
      where squad_id = p_squad and status = 'approved'
    ),
    'starters', (
      select count(*) from public.squad_memberships
      where squad_id = p_squad and left_at is null and slot = 'starter'
    ),
    'substitutes', (
      select count(*) from public.squad_memberships
      where squad_id = p_squad and left_at is null and slot = 'substitute'
    )
  );
end $$;

-- 12. Support requests. In-app only: no email is sent.
create function public.open_ticket(
  p_subject text,
  p_category text,
  p_body text,
  p_tournament uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_name text;
  v_email text;
  v_id uuid;
begin
  if (select count(*) from public.support_tickets where created_by = v_actor and status <> 'closed') >= 5 then
    raise exception 'You already have 5 open support requests. Close one first.';
  end if;
  if coalesce(p_category, '') not in ('account','tournament','squad','report','other') then
    raise exception 'Pick a category';
  end if;
  if char_length(trim(coalesce(p_body, ''))) < 5 then raise exception 'Describe the problem'; end if;
  if p_tournament is not null and not exists (
    select 1 from public.tournaments where id = p_tournament and published
  ) then
    raise exception 'Tournament not found';
  end if;
  select display_name, email into v_name, v_email from public.accounts where user_id = v_actor;
  insert into public.support_tickets(created_by, requester_name, requester_email, subject, category, tournament_id)
    values (v_actor, v_name, v_email, trim(coalesce(p_subject, '')), p_category, p_tournament)
  returning id into v_id;
  insert into public.support_messages(ticket_id, author_id, author_name, staff, body)
    values (v_id, v_actor, v_name, false, trim(p_body));
  return v_id;
end $$;

create function public.reply_ticket(p_ticket uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_owner uuid;
  v_status text;
  v_staff boolean;
begin
  select created_by, status into v_owner, v_status
  from public.support_tickets where id = p_ticket for update;
  if not found then raise exception 'Support request not found'; end if;
  v_staff := public.has_permission('support') and v_owner is distinct from v_actor;
  if not v_staff and (v_owner is distinct from v_actor or v_status = 'closed') then
    raise exception 'Support request not found or closed';
  end if;
  insert into public.support_messages(ticket_id, author_id, author_name, staff, body)
    select p_ticket, v_actor, a.display_name, v_staff, trim(coalesce(p_body, ''))
    from public.accounts a where a.user_id = v_actor;
  update public.support_tickets
    set status = case when v_staff then 'answered' else 'open' end, updated_at = now()
  where id = p_ticket;
  if v_staff then
    perform public.audit(public.platform_label(), 'support:reply', p_ticket::text, '');
  end if;
end $$;

create function public.set_ticket_status(p_ticket uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_owner uuid;
  v_staff boolean := public.has_permission('support');
begin
  if coalesce(p_status, '') not in ('open','answered','closed') then raise exception 'Invalid status'; end if;
  select created_by into v_owner from public.support_tickets where id = p_ticket for update;
  if not found then raise exception 'Support request not found'; end if;
  if not v_staff and (v_owner is distinct from v_actor or p_status <> 'closed') then
    raise exception 'Support request not found';
  end if;
  update public.support_tickets set status = p_status, updated_at = now() where id = p_ticket;
  if v_staff and v_owner is distinct from v_actor then
    perform public.audit(public.platform_label(), 'support:' || p_status, p_ticket::text, '');
  end if;
end $$;

-- 13. Rankings.
create function public.save_ranking_season(
  p_id uuid,
  p_slug text,
  p_name text,
  p_starts date,
  p_ends date,
  p_win int,
  p_draw int,
  p_loss int,
  p_status text,
  p_published boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_old public.ranking_seasons;
  v_id uuid;
begin
  if not public.has_permission('rankings') then raise exception 'Rankings access required'; end if;
  if coalesce(p_status, '') not in ('draft','active','closed') then raise exception 'Invalid season status'; end if;
  if p_status = 'active' and exists (
    select 1 from public.ranking_seasons where status = 'active' and id is distinct from p_id
  ) then
    raise exception 'Close the current active season first';
  end if;
  if p_id is null then
    insert into public.ranking_seasons(slug, name, starts_on, ends_on, points_win, points_draw, points_loss, status, published, created_by)
      values (lower(trim(p_slug)), trim(p_name), p_starts, p_ends, p_win, p_draw, p_loss, p_status, coalesce(p_published, false), v_actor)
    returning id into v_id;
  else
    select * into v_old from public.ranking_seasons where id = p_id for update;
    if not found then raise exception 'Season not found'; end if;
    if v_old.status = 'closed' and (
      p_status <> 'closed' or p_starts is distinct from v_old.starts_on or p_ends is distinct from v_old.ends_on
      or p_win <> v_old.points_win or p_draw <> v_old.points_draw or p_loss <> v_old.points_loss
    ) then
      raise exception 'A closed season keeps its dates, points and final rankings';
    end if;
    update public.ranking_seasons
      set slug = lower(trim(p_slug)), name = trim(p_name), starts_on = p_starts, ends_on = p_ends,
          points_win = p_win, points_draw = p_draw, points_loss = p_loss,
          rules_version = rules_version + case
            when (p_win, p_draw, p_loss) is distinct from (v_old.points_win, v_old.points_draw, v_old.points_loss)
            then 1 else 0 end,
          status = p_status, published = coalesce(p_published, false)
    where id = p_id returning id into v_id;
  end if;
  perform public.audit(public.platform_label(), 'rankings:season', v_id::text,
    p_status || ', ' || p_win || '/' || p_draw || '/' || p_loss);
  return v_id;
end $$;

create function public.recompute_rankings(p_season uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_season public.ranking_seasons;
  v_count int;
begin
  perform public.require_account();
  if not public.has_permission('rankings') then raise exception 'Rankings access required'; end if;
  select * into v_season from public.ranking_seasons where id = p_season for update;
  if not found then raise exception 'Season not found'; end if;
  if v_season.status = 'closed' then raise exception 'Closed seasons keep their final rankings'; end if;
  delete from public.ranking_entries where season_id = p_season;
  insert into public.ranking_entries(
    season_id, squad_id, played, wins, draws, losses, score_for, score_against, adjustment, points, rank
  )
  with games as (
    select m.squad_a as squad, m.score_a as sf, m.score_b as sa,
      ((coalesce(m.scheduled_at, m.created_at) at time zone 'UTC') + interval '5 hours')::date as day
    from public.matches m
    join public.tournaments t on t.id = m.tournament_id
    where t.published and m.result_published and m.status = 'completed'
      and m.squad_a is not null and m.squad_b is not null
    union all
    select m.squad_b, m.score_b, m.score_a,
      ((coalesce(m.scheduled_at, m.created_at) at time zone 'UTC') + interval '5 hours')::date
    from public.matches m
    join public.tournaments t on t.id = m.tournament_id
    where t.published and m.result_published and m.status = 'completed'
      and m.squad_a is not null and m.squad_b is not null
  ),
  totals as (
    select g.squad,
      count(*)::int as played,
      (count(*) filter (where g.sf > g.sa))::int as wins,
      (count(*) filter (where g.sf = g.sa))::int as draws,
      (count(*) filter (where g.sf < g.sa))::int as losses,
      sum(g.sf)::int as sf,
      sum(g.sa)::int as sa
    from games g
    where g.day >= v_season.starts_on and g.day <= coalesce(v_season.ends_on, 'infinity'::date)
    group by g.squad
  ),
  adjustments as (
    select a.squad_id, sum(a.points)::int as pts
    from public.ranking_adjustments a where a.season_id = p_season
    group by a.squad_id
  ),
  merged as (
    select coalesce(t.squad, a.squad_id) as squad_id,
      coalesce(t.played, 0) as played, coalesce(t.wins, 0) as wins,
      coalesce(t.draws, 0) as draws, coalesce(t.losses, 0) as losses,
      coalesce(t.sf, 0) as sf, coalesce(t.sa, 0) as sa, coalesce(a.pts, 0) as adjustment
    from totals t
    full join adjustments a on a.squad_id = t.squad
  ),
  scored as (
    select m.*, q.name,
      m.wins * v_season.points_win + m.draws * v_season.points_draw
        + m.losses * v_season.points_loss + m.adjustment as points
    from merged m
    join public.squads q on q.id = m.squad_id
  )
  select p_season, s.squad_id, s.played, s.wins, s.draws, s.losses, s.sf, s.sa, s.adjustment, s.points,
    row_number() over (order by s.points desc, s.wins desc, s.sf - s.sa desc, s.name, s.squad_id)
  from scored s;
  get diagnostics v_count = row_count;
  update public.ranking_seasons set computed_at = now() where id = p_season;
  perform public.audit(public.platform_label(), 'rankings:recompute', p_season::text,
    v_count || ' squads, rules v' || v_season.rules_version);
  return v_count;
end $$;

create function public.adjust_ranking(p_season uuid, p_squad uuid, p_points int, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_status text;
begin
  if not public.has_permission('rankings') then raise exception 'Rankings access required'; end if;
  select status into v_status from public.ranking_seasons where id = p_season;
  if not found then raise exception 'Season not found'; end if;
  if v_status = 'closed' then raise exception 'Closed seasons keep their final rankings'; end if;
  if not exists (select 1 from public.squads where id = p_squad) then raise exception 'Squad not found'; end if;
  insert into public.ranking_adjustments(season_id, squad_id, points, reason, created_by)
    values (p_season, p_squad, p_points, trim(coalesce(p_reason, '')), v_actor);
  perform public.audit(public.platform_label(), 'rankings:adjust', p_squad::text,
    p_points || ' points: ' || trim(coalesce(p_reason, '')));
  perform public.recompute_rankings(p_season);
end $$;

-- 14. Function privileges.
revoke execute on function
  public.can_post_announcement(text,uuid),
  public.round_name(int,int),
  public.advance_winner(uuid)
from public, anon, authenticated;

revoke execute on function
  public.storage_target(text,text),
  public.can_upload_media(text),
  public.can_handle_evidence(text)
from public, anon;
grant execute on function
  public.storage_target(text,text),
  public.can_upload_media(text),
  public.can_handle_evidence(text)
to authenticated;

revoke execute on function public.group_standings(uuid) from public;
grant execute on function public.group_standings(uuid) to anon, authenticated;

revoke execute on function
  public.generate_groups(uuid,int,int),
  public.generate_bracket(uuid,uuid[],int,int),
  public.reset_stage(uuid,text),
  public.schedule_match(uuid,timestamptz,int),
  public.save_announcement(uuid,text,uuid,text,text,boolean,boolean),
  public.delete_announcement(uuid),
  public.set_media(text,uuid,text),
  public.add_match_evidence(uuid,text,text),
  public.platform_analytics(),
  public.organization_analytics(uuid),
  public.tournament_analytics(uuid),
  public.squad_analytics(uuid),
  public.open_ticket(text,text,text,uuid),
  public.reply_ticket(uuid,text),
  public.set_ticket_status(uuid,text),
  public.save_ranking_season(uuid,text,text,date,date,int,int,int,text,boolean),
  public.recompute_rankings(uuid),
  public.adjust_ranking(uuid,uuid,int,text)
from public, anon;

grant execute on function
  public.generate_groups(uuid,int,int),
  public.generate_bracket(uuid,uuid[],int,int),
  public.reset_stage(uuid,text),
  public.schedule_match(uuid,timestamptz,int),
  public.save_announcement(uuid,text,uuid,text,text,boolean,boolean),
  public.delete_announcement(uuid),
  public.set_media(text,uuid,text),
  public.add_match_evidence(uuid,text,text),
  public.platform_analytics(),
  public.organization_analytics(uuid),
  public.tournament_analytics(uuid),
  public.squad_analytics(uuid),
  public.open_ticket(text,text,text,uuid),
  public.reply_ticket(uuid,text),
  public.set_ticket_status(uuid,text),
  public.save_ranking_season(uuid,text,text,date,date,int,int,int,text,boolean),
  public.recompute_rankings(uuid),
  public.adjust_ranking(uuid,uuid,int,text)
to authenticated;
