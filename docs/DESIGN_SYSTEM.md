# DESIGN SYSTEM

Black, Charcoal Grey and Emerald Green are the approved global colors. Aim for about 45% black, 35% charcoal grey, 15% emerald and 5% white. The palette lives in the @theme block of apps/web/app/style.css and the semantic tokens in its :root block. Change a color there and the whole site follows. Components use the semantic tokens only.

## Surfaces

| Token | Color | Use |
| --- | --- | --- |
| --background | #111113 | Base color under the animated background |
| --bar-top, --bar | #111113 at 45% and 82% | Header at the top of the page, then header after scrolling and footer |
| --card | #222224 at 78% | Cards, rankings, public forms |
| --panel, --sidebar | #222224 at 88% | Dashboard panels and sidebar |
| --strip | #2D2D30 at 78% | Live match strip |
| --surface | #363638 at 80% | Filter buttons and other controls |
| --surface-elevated | #414143 at 88% | First place, hovered rows, panels inside cards |
| --popover | rgb(29 29 32) at 95% | Dropdowns, search results, mobile drawer |
| --modal | #222224 at 96% | Dialogs |
| --input | #111113 at 85% | Form fields |
| --stripe | White at 3.5% | Every second row, table headers |
| --border, --border-hover | White at 8%, emerald at 40% | Separators and card outlines, hovered cards |

The animated background shows between and behind these surfaces, so page wrappers and sections have no background of their own. A thin divider separates neighbouring sections.

Blur is 16px on the scrolled header, 12px on the live strip, 10px on cards and 8px on dashboard panels. Phones keep it on the header and strip only. Panels inside panels have none. Browsers without blur get nearly solid surfaces. Windows PCs with transparency effects turned off still get the see-through look, because the site does not follow that setting.

Text placed straight on the background keeps at least 4.5:1 against 99.9% of the pixels behind it. Single bright dots can fall below that. A #111113 veil at 35% quiets the fibers behind page content. In the hero it starts at 0 and fades in with scrolling, and a soft radial shade sits behind the text.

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

- The hero headline is 90 to 120px on desktop, 64 to 84px on tablets and 41 to 60px on phones. It breaks into three lines at 700px and below.
- Promotional headings, the wordmark and the live score use Barlow Condensed ExtraBold Italic.
- Section headings, tournament titles and squad names use upright Barlow Condensed Bold in capitals.
- Body, navigation, forms, tables and everything inside dashboards use Inter.

## Components

.btn is the primary button and .btn.outline the secondary one. .event and .tile are cards, .filters holds filter buttons or underlined tabs, and .board is the ranking list. Plain table, dialog, progress and form elements are already themed, and .skeleton is the loading placeholder. Red stays reserved for errors and live status.

Squad crests come from public/crests, which are the s0–15 images with the white background removed. The hero has no photo. hero.webp stays in public but is not shown.
