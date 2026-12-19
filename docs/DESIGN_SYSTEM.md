# DESIGN SYSTEM

Black, Charcoal Grey and Emerald Green are the approved global colors. Aim for about 45% black, 35% charcoal grey, 15% emerald and 5% white. The palette lives in the @theme block of apps/web/app/style.css and the semantic tokens in its :root block. Change a color there and the whole site follows. Components use the semantic tokens only.

## Surfaces

| Token | Color | Use |
| --- | --- | --- |
| --background | #111113 | Page, header, footer, dashboard sidebar |
| --background-secondary | #222224 | Alternate sections, dashboard main area, table headers, dialogs |
| --background-tertiary | #2D2D30 | Alternate sections, every second table row |
| --card, --surface | #363638 | Cards, panels and forms |
| --surface-elevated | #414143 | First place, hovered rows, panels inside cards |
| --popover | #2D2D30 | Dropdowns and search results |
| --input | #222224 | Form fields |
| --border | #48484D | Card, section and row separators |

Give a Section the tone "secondary" or "tertiary" to separate it from its neighbours.

## Text and accents

| Token | Color | Use |
| --- | --- | --- |
| --foreground | #F5F5F5 | Headings and main text |
| --foreground-secondary | #B8B8BC | Descriptions and small print |
| --muted-foreground | #A1A1AA | Placeholders and quiet icons. Not on --surface-elevated |
| --primary, --accent, --ring | #50C878 | Primary buttons, active states, links, focus |
| --primary-hover | #73D899 | Hovered buttons and links |
| --primary-foreground | #111113 | Text on emerald |
| --destructive, --warning, --info, --success, --live | Red, amber, blue, light emerald, live red | Status only, never branding |

--input-border is lighter than --border because #48484D alone is too faint to outline a field. All text pairs meet 4.5:1, or 3:1 for large type.

Tailwind utilities such as bg-card, text-muted-foreground and border-border map to the same tokens.

## Type

- Promotional headings, the wordmark and the live score use Barlow Condensed ExtraBold Italic.
- Section headings, tournament titles and squad names use upright Barlow Condensed Bold in capitals.
- Body, navigation, forms, tables and everything inside dashboards use Inter.

## Components

.btn is the primary button and .btn.outline the secondary one. .event and .tile are cards, .filters holds filter buttons or underlined tabs, and .board is the ranking list. Plain table, dialog, progress and form elements are already themed, and .skeleton is the loading placeholder. Red stays reserved for errors and live status.

Squad crests come from public/crests, which are the s0–15 images with the white background removed. Keep mobile photo framing independent of desktop.
