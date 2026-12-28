# MOTION SYSTEM

Native browser GPU-composited scrolling is used everywhere for zero input delay (no Lenis scroll hijacking). HTML anchors retain their targets. CSS controls the drawer, sticky header, hover feedback and tight scroll reveals (55–71px entry range). Check reduced motion and keyboard behavior when changing transitions.

The hero enters once per page load with Motion for React, on cubic-bezier(0.22, 1, 0.36, 1). The quote of the day starts at 150ms, "Compete. Organize." slides up from behind a mask at 300ms, "Build your" follows at 450ms, the buttons at 620 and 700ms and the scroll arrow at 780ms. Scrolling back does not replay it. The code is in apps/web/app/hero.tsx.

"Compete. Organize." and "Build your" are white, and the final emerald word cycles through "legacy.", "passion.", "future." and "story." inside a fixed-width slot sized to the widest word so "Build your" never shifts. Its letters strike in (starting at 500ms on first load, immediately on swaps), run a fast wobble and white shine, then lift out to trigger the next word. It has no glow. Each letter's --step sets its delay. Screen readers get the plain word "legacy." from a hidden copy. With reduced motion the slot collapses and "legacy." stays static in plain emerald.

Menus, the mobile drawer and search results stay in the page and switch visibility, so closing animates as well as opening. Shared timings are --fast (200ms) for color changes and --medium (240ms) for menus, tabs and underlines, with the --ease curve.

A continuous marquee ticker runs right below the homepage hero using two duplicated groups inside a CSS transform loop (32s linear infinite), pausing on hover and staying still (single copy) with reduced motion.

Headings, cards and rows reveal through CSS view timelines, and the veil over the background fades in on a scroll timeline. Browsers without scroll timelines show the content without these effects. Scroll effects animate translate so hover states keep transform. Keep reveal ranges at 200px or less so content near the page end always finishes.

## Animated background

apps/web/components/GhostFibers.tsx is the official React Bits component, installed with shadcn. GlobalGhostFibers in components/effects holds the approved settings and is mounted once in the root layout, so it keeps running between pages. It listens on the window, which lets the canvas ignore clicks.

- Phones, touch devices and windows under 768px use 2 layers, 30 threads, less dust and no pointer effects.
- The pixel ratio is capped at 1.5. The canvas runs 5% past each edge to soften the component's own dark border.
- Four seconds in, it times up to 60 frames. Slower than about 42 fps switches to the phone level of detail at a pixel ratio of 1. If that still runs under 20 fps, it stops on a still frame.
- It pauses in hidden tabs and draws one still frame with reduced motion. Without WebGL 2 a soft emerald gradient takes its place. After a graphics driver reset it starts again on a new canvas.
- Colors must be resolved values, because the canvas cannot read CSS variables. They repeat emerald 500, 200 and 700.

GhostFibers.tsx carries three edits marked "Local change". Pulses skip the header, forms, menus and dialogs, a still background ignores the pointer, and a changed pixel ratio applies at once. Put them back if the component is ever reinstalled.
