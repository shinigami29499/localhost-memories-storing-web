---
name: mobile-album-overview
description: Mobile album year overview, daily heatmap, and rotating preview.
---

`apps/mobile/src/gallery/MobileAlbumOverview.tsx` shows the authenticated album feed above a calendar, defaulting to the current local year. It loads all feed pages and deduplicates album IDs. Daily counts use the same album-date grouping as the existing day carousel. It shows a retry action on load failure and disables date selection while counts are incomplete.

Selecting a month opens its latest day with albums, or its latest available day when empty. Selecting a day opens that date; future dates cannot be selected. The preview cycles across all loaded albums every five seconds, links to album detail, and offers previous, next, and pause controls. It stops while hovered or focused and when interface motion or system reduced motion disallows animation.

The parent `MobileAlbumsPage` owns creation, navigation, permissions, and state. Its overview Add action creates an album for today. `mobile-album-overview.css` owns layout and heatmap styling.

The shared mobile gallery scroll viewport ends 12 px above the bottom menu. Scrolling exposes the last calendar rows without drawing beneath the navigation.
