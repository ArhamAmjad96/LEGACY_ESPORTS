# TOURNAMENT ENGINE

The demo preview still shows final-four pairings from fixtures. With Supabase connected, the live engine lives in PostgreSQL (migration `202612280001_competition_tools`, see [Competition tools](COMPETITION_TOOLS.md)). Only Tournament Admins, the tournament's Organization Admins and Platform Staff with the tournaments module can run it.

## Built

- **Groups:** `generate_groups` splits approved squads into 1 to 16 groups (labels A to P) by snake seeding in registration order, then creates a round robin in each group. Each group needs at least 2 squads. Group standings give 3 points for a win, 1 for a draw and 0 for a loss, then rank by score difference, score for and squad name.
- **Single elimination:** `generate_bracket` pads the field to the next power of two and gives byes to the top seeds. Seeds come from an explicit list, from the top squads of each group by standings (A1, B1, C1, then A2, B2), or from approved squads in registration order. Standard seeding keeps the top seeds apart until the late rounds. Rounds are named Round of 16, Quarterfinal, Semifinal and Final.
- **Series:** every match has a best of 1, 3, 5 or 7, set when a stage is generated or later with `schedule_match`.
- **Advancement:** publishing a verified result records the winner and moves it into the linked next match automatically. Bracket results cannot be a draw, and referees can only check in and submit once both squads are known.
- **Reset:** `reset_stage` removes a group or bracket stage only while none of its matches has a submitted result. Matches made by hand with `save_match` stay separate as custom matches.

## Not built yet

Double elimination, Swiss, leagues and composed stages beyond groups then a bracket. Corrections after publishing are not supported: recomputing downstream fixtures after an approved correction, with review for matches already played, is still future work.
