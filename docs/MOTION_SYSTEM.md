# MOTION SYSTEM

Lenis runs on fine pointers with normal motion preferences. Mobile uses native scrolling. HTML anchors retain their targets. CSS controls the hero, drawer, sticky header, hover feedback and scroll reveals. Check reduced motion and keyboard behavior when changing transitions.

The hero headline is static white except for the word Legacy, which is emerald. Its letters strike in, then repeat a wave and a white shine while small bubbles drift up inside them. A few bubbles leave the word, rise and pop. It has no glow. Each letter's --step sets its delay. Screen readers get the plain word from a hidden copy. With reduced motion the word is plain emerald and the bubbles are hidden.

Menus, the mobile drawer and search results stay in the page and switch visibility, so closing animates as well as opening. Shared timings are --fast (200ms) for color changes and --medium (240ms) for menus, tabs and underlines, with the --ease curve.

Headings, cards and rows reveal through CSS view timelines, and the hero photo drifts on a scroll timeline. Browsers without scroll timelines show the content without these effects. Scroll effects animate translate so hover states keep transform. Keep reveal ranges at 200px or less so content near the page end always finishes. The motion package is installed but no longer used.
