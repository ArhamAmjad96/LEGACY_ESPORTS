# Legacy Esports

Read README.md, docs/PROGRESS.md and docs/DECISIONS.md first. MLBB only. Preserve approved layouts, tokens and user files. Keep fixtures isolated and never add payments, deploy, send notifications or reset databases without explicit scope and approval. Run checks and update progress after changes.

## Approved colors

Black, Charcoal Grey and Emerald Green are the approved global colors for Legacy Esports. Follow this look in every page and feature unless the person says otherwise. Aim for about 45% black, 35% charcoal grey, 15% emerald and 5% white.

- Page #111113, secondary page #222224, alternate sections #2D2D30, cards #363638, raised surfaces #414143, borders #48484D.
- Emerald #50C878 for primary actions, active states and focus. Put #111113 text on it.
- Headings #F5F5F5, descriptions #B8B8BC, muted text #A1A1AA.

Use the semantic tokens in apps/web/app/style.css, such as --card and --primary, and never hard-code brand hex values in components. No white, cream or ivory backgrounds, no gold or purple branding, no neon or glowing elements. See docs/DESIGN_SYSTEM.md.
