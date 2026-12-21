# Legacy Esports

Read README.md, docs/PROGRESS.md and docs/DECISIONS.md first. MLBB only. Preserve approved layouts, tokens and user files. Keep fixtures isolated and never add payments, deploy, send notifications or reset databases without explicit scope and approval. Run checks and update progress after changes.

## Approved colors

Black, Charcoal Grey and Emerald Green are the approved global colors for Legacy Esports. Follow this look in every page and feature unless the person says otherwise. Aim for about 45% black, 35% charcoal grey, 15% emerald and 5% white.

- Page #111113, cards and panels #222224, the live strip #2D2D30, controls #363638, raised surfaces #414143. Surfaces are see-through, and borders are white at 8%, or emerald at 40% on hover.
- Emerald #50C878 for primary actions, active states and focus. Put #111113 text on it.
- Headings #F5F5F5, descriptions #B8B8BC, muted text #A1A1AA.

Use the semantic tokens in apps/web/app/style.css, such as --card and --primary, and never hard-code brand hex values in components. No white, cream or ivory backgrounds, no gold or purple branding, no neon or glowing elements. The animated background is the one approved exception. See docs/DESIGN_SYSTEM.md.

## Animated background and hero

- One GhostFibers animation runs behind the whole site. It is mounted once, through apps/web/components/effects/GlobalGhostFibers.tsx in the root layout. Never add a second one or mount it in a page, and keep it outside any element that scrolls or transforms.
- Leave page wrappers and sections transparent so it stays visible. Separate sections with spacing, headings and the thin divider. Put content that needs a surface on a translucent token such as --card or --panel.
- The background never takes clicks. Pulses skip the header, links, buttons and forms.
- The homepage hero is centered and has no photo, card or panel behind it. "Compete. Organize." and "Build your" are white, and the emerald word cycles through "legacy.", "passion.", "future." and "story." (static "legacy." under reduced motion).
- Keep reduced motion, the no-WebGL fallback and the lighter phone settings working. See docs/MOTION_SYSTEM.md.

## Performance

- Keep every page and dashboard transition fast. Avoid sequential Supabase round-trips: use React `cache()` and `getRequestStaff()` (`getClaims()` via local JWKS) on page renders, reserve `getUser()` for write actions, skip Supabase when no `sb-` session cookie is present, run independent queries in parallel, stream heavy dashboard data inside `<Suspense>`, and keep Vercel Functions co-located with the Supabase region (`bom1` in `apps/web/vercel.json` matching `ap-south-1`).
