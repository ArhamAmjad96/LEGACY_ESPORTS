-- Performance covering indexes for hot foreign keys, RLS predicates, and
-- dashboard/public query filters. Additive and idempotent only.

create index if not exists tournaments_organization_idx
  on public.tournaments(organization_id);

create index if not exists tournaments_published_starts_idx
  on public.tournaments(starts_on)
  where published;

create index if not exists hosting_entitlements_org_avail_idx
  on public.hosting_entitlements(organization_id, granted_at)
  where consumed_at is null;

create index if not exists hosting_requests_org_created_idx
  on public.hosting_requests(organization_id, created_at desc);

create index if not exists tournament_registrations_squad_idx
  on public.tournament_registrations(squad_id);

create index if not exists tournament_registrations_tournament_status_idx
  on public.tournament_registrations(tournament_id, status);

create index if not exists squad_invites_player_idx
  on public.squad_invites(player_id)
  where status = 'pending';

create index if not exists matches_squad_a_idx
  on public.matches(squad_a)
  where squad_a is not null;

create index if not exists matches_squad_b_idx
  on public.matches(squad_b)
  where squad_b is not null;

create index if not exists matches_winner_idx
  on public.matches(winner)
  where winner is not null;

create index if not exists matches_next_match_idx
  on public.matches(next_match)
  where next_match is not null;

create index if not exists match_reports_match_idx
  on public.match_reports(match_id);

create index if not exists tournament_staff_match_idx
  on public.tournament_staff(match_id)
  where match_id is not null;

create index if not exists tournament_groups_squad_idx
  on public.tournament_groups(squad_id);

create index if not exists ranking_entries_squad_idx
  on public.ranking_entries(squad_id);

create index if not exists ranking_adjustments_season_idx
  on public.ranking_adjustments(season_id);

create index if not exists ranking_adjustments_squad_idx
  on public.ranking_adjustments(squad_id);

create index if not exists support_tickets_tournament_idx
  on public.support_tickets(tournament_id)
  where tournament_id is not null;

create index if not exists audit_logs_created_idx
  on public.audit_logs(created_at desc);

create index if not exists audit_logs_actor_idx
  on public.audit_logs(actor_id);

create index if not exists organizations_created_by_idx
  on public.organizations(created_by);

create index if not exists player_profiles_created_by_idx
  on public.player_profiles(created_by);

create index if not exists squads_created_by_idx
  on public.squads(created_by);

create index if not exists tournaments_created_by_idx
  on public.tournaments(created_by);

create index if not exists accounts_created_by_idx
  on public.accounts(created_by);
