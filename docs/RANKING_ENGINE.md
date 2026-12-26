# RANKING ENGINE

The demo preview's order and points are fixtures. No official ranking formula is approved, so the live engine (migration `202612280001_competition_tools`, see [Competition tools](COMPETITION_TOOLS.md)) lets Rankings staff set the rule per season instead of hard-coding one.

- **Seasons:** each season has dates, points for a win, a draw and a loss (0 to 10 each) and a `rules_version` that goes up whenever the points change. Seasons are draft, active or closed, and only one can be active. A closed season keeps its dates and points.
- **Eligible results:** only published results from published tournaments, dated inside the season in Pakistan time, and never byes.
- **Recompute:** `recompute_rankings` rebuilds the season's squad table (played, wins, draws, losses, score for and against, adjustment, points, rank) as its current snapshot. Ranking order is points, wins, score difference, then squad name. Closed seasons cannot be recomputed.
- **Adjustments:** `adjust_ranking` adds -100 to 100 points to a squad with a 5 to 300 character reason, then recomputes. Adjustments are visible to Rankings staff only and every change is audited.
- **Who:** the Super Admin and Platform Staff with the rankings module. Visitors see published seasons and their tables at `/rankings`.

Not built yet: player rankings (only squads are ranked), and an approved official formula.
