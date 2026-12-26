# Competition tools

Migration `202612280001_competition_tools` adds groups and brackets, announcements, uploads, analytics, support requests and rankings. Every write is a security definer function that checks the caller's scope, and row level security guards every read, the same as the role model in [PERMISSIONS_MATRIX.md](PERMISSIONS_MATRIX.md). Nothing here adds a role, a payment or sample data.

## Groups and brackets

`matches` gains `stage` (`custom`, `group` or `bracket`), `group_label`, `bracket_round`, `bracket_position`, `best_of` (1, 3, 5 or 7), `winner`, `next_match` and `next_slot` (`a` or `b`). `squad_a` and `squad_b` may be empty while a bracket slot waits for a winner, and `status` adds `bye`. Matches made with `save_match` stay `custom`.

`tournament_groups(tournament_id, squad_id, group_label, seed)` records which approved squad plays in which group (labels `A` to `P`).

| Function | Who | What it does |
| --- | --- | --- |
| `generate_groups(p_tournament, p_groups, p_best_of = 1)` | Tournament managers | Splits approved squads into `p_groups` groups (1 to 16) by snake seeding in registration order, then creates a round robin in each group. Each group needs at least 2 squads. Returns the number of matches. Refuses while a group stage exists. |
| `generate_bracket(p_tournament, p_seeds = null, p_best_of = 3, p_advance = null)` | Tournament managers | Builds a single elimination bracket. Seeds come from `p_seeds` (approved squad ids, in order), or the top `p_advance` squads of each group by standings (A1, B1, C1, then A2, B2), or approved squads in registration order. Pads to the next power of two with byes for the top seeds, and links every match to the next one. Returns the number of matches. Refuses while a bracket exists. |
| `reset_stage(p_tournament, p_stage)` | Tournament managers | Removes a `group` or `bracket` stage, only while none of its matches has a submitted result. |
| `schedule_match(p_match, p_scheduled, p_best_of)` | Tournament managers | Sets the time and series length of any match that is not completed. |
| `group_standings(p_tournament)` | Anyone who can read the tournament | Returns `group_label, squad_id, squad_name, squad_tag, played, wins, draws, losses, score_for, score_against, points, position`. Group points are 3 for a win, 1 for a draw and 0 for a loss, then score difference, then score for. |

Publishing a result sets `winner` and moves the winner into `next_match`. Bracket results cannot be a draw. Referees can only check in and submit results once both squads are known.

Round names are `Group A · Round 1` in groups, and `Round of 16`, `Quarterfinal`, `Semifinal` and `Final` in the bracket.

## Announcements

`announcements(id, scope, organization_id, tournament_id, title, body, pinned, published, published_at, created_by, created_at, updated_at)`, where `scope` is `platform`, `organization` or `tournament`.

| Function | Who |
| --- | --- |
| `save_announcement(p_id, p_scope, p_target, p_title, p_body, p_pinned, p_published)` | Platform: Super Admin or staff with `content`. Organization: its admins or staff with `organizations`. Tournament: its managers. `p_target` is the organization or tournament id, and empty for platform. Scope and target never change after creation. Title 3 to 120 characters, body 1 to 4000. |
| `delete_announcement(p_id)` | The same people, and only for drafts that were never published. Published ones are hidden by saving them unpublished. |

Visitors read published announcements (tournament ones only when the tournament is published). Managers also read their drafts.

## Uploads

Two Supabase Storage buckets are created by the migration:

- `media`: public, 2 MB, PNG, JPEG or WebP. Paths are `organizations/<id>/logo-<name>.<ext>`, `organizations/<id>/banner-<name>.<ext>`, `squads/<id>/logo-<name>.<ext>` and `tournaments/<id>/banner-<name>.<ext>`.
- `evidence`: private, 10 MB, PNG, JPEG, WebP or PDF. Paths are `matches/<match id>/<name>.<ext>`.

`<name>` is 1 to 40 lowercase letters, digits or dashes. Storage policies let only the right scope upload: organization admins for their organization, squad leaders for their squad, tournament managers for their tournament, and the match's referees or tournament managers for evidence. Only those referees and managers can read evidence.

`organizations.logo_path`, `organizations.banner_path`, `squads.logo_path` and `tournaments.banner_path` hold the current file. The browser uploads straight to Storage, then calls:

- `set_media(p_kind, p_target, p_path)`, where `p_kind` is `organization-logo`, `organization-banner`, `squad-logo` or `tournament-banner`. The path must be a valid file name in the target's own folder, and the caller must manage that target. An empty `p_path` clears it.
- `add_match_evidence(p_match, p_path, p_note = '')`, which records a file from `evidence` under `match_evidence(id, match_id, path, note, uploaded_by, created_at)`.

Public file address: `<NEXT_PUBLIC_SUPABASE_URL>/storage/v1/object/public/media/<path>`. Evidence is shown with a 10 minute signed link.

## Analytics

Each function returns one JSON object and checks scope first.

- `platform_analytics()`: Super Admin or any Platform Staff. Only the sections for modules the caller holds are included:
  - `users`: `accounts`, `suspended`, `new_7_days`, `new_30_days`, `weekly_signups` (last 8 weeks, `[{week, count}]`)
  - `organizations`: `total`, `without_admin`, `unlimited_hosting`
  - `tournaments`: `by_status` (object of status to count), `published`, `registrations` (`pending`, `approved`, `rejected`, `withdrawn`), `matches` (`scheduled`, `completed`, `bye`), `results_to_review`, `reports_30_days`
  - `hosting`: `pending`, `approved`, `rejected`, `available`, `used`
  - `players`: `profiles`, `linked_to_account`, `squads`, `active_members`
  - `content`: `published`, `drafts`
  - `support`: `open`, `answered`, `closed`
  - `rankings`: `seasons`, `active_season` (name or null)
- `organization_analytics(p_org)`: its admins or staff with `organizations`. Keys `tournaments` (`by_status`), `registrations`, `matches` (`scheduled`, `completed`), `squads_participated`, `hosting` (`available`, `used`, `pending`), `announcements` (`published`, `drafts`).
- `tournament_analytics(p_tournament)`: tournament managers. Keys `registrations` (with `capacity`), `matches` (`scheduled`, `completed`, `bye`, `total`), `check_in_rate` (percent, or null), `results` (`submitted`, `verified`, `rejected`, `published`), `reports` (`dispute`, `incident`), `evidence_files`.
- `squad_analytics(p_squad)`: its leaders or staff with `players`. Keys `played`, `wins`, `draws`, `losses`, `win_rate` (percent, or null), `tournaments_entered`, `tournaments_approved`, `starters`, `substitutes`.

## Support requests

`support_tickets(id, created_by, requester_name, requester_email, subject, category, status, tournament_id, created_at, updated_at)` and `support_messages(id, ticket_id, author_id, author_name, staff, body, created_at)`. Categories are `account`, `tournament`, `squad`, `report` and `other`; statuses are `open`, `answered` and `closed`.

| Function | Who |
| --- | --- |
| `open_ticket(p_subject, p_category, p_body, p_tournament = null)` | Any active account, at most 5 unclosed requests at once. |
| `reply_ticket(p_ticket, p_body)` | The requester while not closed, or staff with `support`. A staff reply marks it `answered`, a requester reply marks it `open`. |
| `set_ticket_status(p_ticket, p_status)` | Staff with `support` (any status), or the requester (`closed` only). |

Requesters read their own requests and messages. Staff with `support` read all of them.

## Rankings

No official formula is approved, so each season stores its own versioned points rule and only counts published results from published tournaments.

- `ranking_seasons(id, slug, name, starts_on, ends_on, points_win, points_draw, points_loss, rules_version, status, published, computed_at, created_by, created_at)`, with `status` `draft`, `active` or `closed`. Only one season can be active.
- `ranking_entries(season_id, squad_id, played, wins, draws, losses, score_for, score_against, adjustment, points, rank)`.
- `ranking_adjustments(id, season_id, squad_id, points, reason, created_by, created_at)`.

| Function | Who |
| --- | --- |
| `save_ranking_season(p_id, p_slug, p_name, p_starts, p_ends, p_win, p_draw, p_loss, p_status, p_published)` | Super Admin or staff with `rankings`. Changing the points bumps `rules_version`. A closed season keeps its dates and points. |
| `recompute_rankings(p_season)` | The same. Rebuilds the season's entries from published results dated inside the season (Pakistan time), adds adjustments and ranks by points, wins, score difference and name. Refuses for closed seasons. Returns the number of squads. |
| `adjust_ranking(p_season, p_squad, p_points, p_reason)` | The same. Adds -100 to 100 points with a 5 to 300 character reason, then recomputes. |

Visitors read published seasons and their entries. Adjustments and drafts are visible only to rankings staff. Player rankings are not built.

## Where it shows

- Public live pages: `/news` (platform announcements), `/rankings` (the active published season), `/tournaments` and `/tournaments/<slug>/<tab>` with the tabs `overview`, `participants`, `groups`, `bracket`, `schedule` and `announcements`. Organization and squad pages show their logos and banners.
- Dashboards: stages, tournament announcements, banners, evidence and tournament analytics on `/tournament-admin`; evidence uploads on `/referee`; organization announcements, logo, banner and analytics on `/org-admin`; squad logo and analytics on `/squad`; support requests on `/player`; platform analytics, news, support and rankings tools on `/super-admin` and on `/admin` for staff holding those modules.

Run `node tests/accounts-db.mjs` to check every function and policy here against an isolated in-memory PostgreSQL.
