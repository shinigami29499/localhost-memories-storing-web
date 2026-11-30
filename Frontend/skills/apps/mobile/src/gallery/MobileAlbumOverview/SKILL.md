---
name: mobile-album-overview
description: Mobile album year overview, daily heatmap, and rotating preview.
---

`apps/mobile/src/gallery/MobileAlbumOverview.tsx` shows the authenticated album feed above a calendar, defaulting to the current local year. It loads all feed pages and deduplicates album IDs. Daily counts use the same album-date grouping as the existing day carousel. The loading status appears after the shared 200 ms delay. It shows a retry action on load failure and disables date selection while counts are incomplete.

Year pills sit in a horizontally scrollable row below the shell header. They run from the current local year on the left through 2020 on the right, including years without albums. A horizontal swipe scrolls the row without selecting a year. Each pill selects its year directly and exposes its state through `aria-pressed`. The row stays in place when the search field expands in the header. One compact month appears below the full-width preview, with the heat legend below its dates. Horizontal swipes or the previous and next month buttons change the displayed month within the selected year. The current year starts at the current month; other years start in December. Changing years resets the displayed month. Vertical scrolling has no snap points; short screens can scroll to reveal the whole calendar. Search results and the dated album view retain their own scrolling behavior.

The month heading is not interactive. Selecting a day opens that date; future dates cannot be selected. Circular day cells retain heat levels and show a black or white dot when albums exist. Accessible labels include the count. Changing months crossfades the stationary month label, rolls date numbers within stable calendar positions, and fades heat colors. Weekday labels remain stationary. Interface motion off or reduced motion removes these animations.

The preview samples up to seven unique albums randomly from the selected calendar year, using the same grouping date as the heatmap. The sample stays unchanged during rotation and is rebuilt when the year or feed data changes. Changing years resets the carousel to its first slide. A year with no albums shows No albums yet after feed loading succeeds. Its cover frame fills the available width with a 3:2 width-to-height ratio. The existing Embla dependency provides a looping horizontal slider with touch swipes, mouse dragging, and arrow-key navigation. Only the active album button is exposed to keyboard and assistive technology. Non-clickable dots in a translucent blurred pill at the bottom center of the frame show the active slide as an elongated pill; there are no arrow buttons, numeric counter, or pause button. Automatic rotation advances every 4 seconds and stops while hovered, focused, or dragged, and when interface motion or system reduced motion disallows animation. Manual arrow-key navigation remains available without motion. Preview images skip the shared loading pulse and fade; Embla owns slide motion to prevent flashes during album selection. Tapping the active cover selects its grouping date and album in the dated carousel, matching search-result behavior; it does not open album detail.

Validate with the focused mobile album overview Playwright cases in `tests/e2e/album-date-view.spec.ts` and the existing frontend build. Cover descending year order, horizontal overflow, year selection, the seven-album cap, unique randomized sampling, wraparound, 3:2 width-to-height ratio, passive dots, manual navigation, and reduced motion.

The parent `MobileAlbumsPage` owns creation, navigation, permissions, and state. Its overview Add action creates an album for today. `mobile-album-overview.css` owns layout and heatmap styling.

Preview cover buttons opt out of shared press scaling with `data-press-motion="off"`. Covers keep their size while pressed or dragged.

The cover has no visible title, byline, or gradient shadow. The active button's accessible name includes the full title, owner, and localized creation date from `createdAt`, not the album's grouping date.

The shared mobile gallery scroll viewport ends 12 px above the bottom menu. Scrolling exposes the last calendar rows without drawing beneath the navigation.
