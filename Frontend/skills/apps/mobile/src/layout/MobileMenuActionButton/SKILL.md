---
name: mobile-menu-action-button
description: "Mobile shell action and album position gesture."
---

`apps/mobile/src/layout/MobileMenuAction.tsx` provides the shell action and its page-owned callback. The shell makes the button inert while it is offscreen on Upload and Settings.

On the album list, `MobileAlbumsPage` supplies the selected date, one-based position of the top visible preview, loaded total, and return-to-first callback. The button keeps its 48 px fill and hit target. A segmented orange progress ring overlays the edge inside the button bounds. The ring draws clockwise on entry and retracts counterclockwise on exit over 500 ms, preserving segment brightness until each segment is masked. Returning to the album overview retracts the ring at a constant speed; the entry and detail handoff keep their easing. The button does not shrink or expand for the ring. Its accessible description reports the position. A normal activation opens Add album.

After the first album, an upward swipe, a 500 ms hold, or Arrow Up changes the action to Move up. Activating Move up returns to position one. The arrow expires after two seconds; date, position, total, and expanded-state changes also reset it. Gesture movement suppresses the subsequent click. The original shared transition still widens the circle into an eligible detail footer action, without a preliminary circle expansion. Motion settings and reduced motion control the ring and icon transitions.

While editing a description, the action saves the caption and the plus slides out as the save icon slides in, using the Move up transition. The position ring remains visible, but Move up gestures are disabled. The action shows a busy indicator while saving. Canceling or saving restores Add album. Motion off and reduced motion swap the icons immediately.

`tests/e2e/album-date-view.spec.ts` covers touch, hold, keyboard, expiry, creation, and both themes.

Both ring layers use solid orange (#ff5e00). Segments beyond the current index have 25% opacity; segments through the current index have 100% opacity.
When the selected date contains only one album, the ring is a continuous full circle without a segment gap.

During retained date-list/detail handoffs, Gallery registers its filter separately from the list action. The existing button swaps plus for the current filter icon with the 180 ms upward Move up transition, and reverses on Back. For an owner viewing a saved location, the same button stays in place and swaps the filter for the Edit location icon, accessible name, and callback. If Location has no edit action, the inert filter still slides off to the right and returns with Gallery. The list action remains registered for return. The ring animates separately and stays anchored to the 48 px button; its wrapper must not gain a transform that changes the SVG's containing block. Shared icon View Transitions capture the action-icons span, not the wrapper containing the ring. Browser tests cover the stable circle and the ring bounds.
