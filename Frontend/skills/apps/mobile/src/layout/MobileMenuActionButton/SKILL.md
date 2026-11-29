---
name: mobile-menu-action-button
description: "Mobile shell action and album position gesture."
---

`apps/mobile/src/layout/MobileMenuAction.tsx` provides the shell action and its page-owned callback. Other pages retain the regular Add or expanded action.

On the album list, `MobileAlbumsPage` supplies the selected date, one-based position, total, and return-to-first callback. The button keeps its 56 px fill and hit target. A segmented orange progress ring overlays the edge inside the button bounds. The ring stays mounted and fades in or out over 200 ms when page or date changes affect its availability. The button does not shrink or expand for the ring. Its fill and Plus icon remain in the same render layers across main-page changes, avoiding transparent fill transitions and icon remounts. Its accessible description reports the position. A normal activation opens Add album.

After the first album, an upward swipe, a 500 ms hold, or Arrow Up changes the action to Move up. Activating Move up returns to position one. The arrow expires after two seconds; date, position, total, and expanded-state changes also reset it. Gesture movement suppresses the subsequent click. The original shared transition still widens the circle into an eligible detail footer action, without a preliminary circle expansion. Motion settings and reduced motion control the ring and icon transitions.

`tests/e2e/album-date-view.spec.ts` covers touch, hold, keyboard, expiry, creation, and both themes.

Both ring layers use solid orange (#ff5e00). Segments beyond the current index have 25% opacity; segments through the current index have 100% opacity.
When the selected date contains only one album, the ring is a continuous full circle without a segment gap.
