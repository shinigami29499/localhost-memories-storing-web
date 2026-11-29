---
name: mobile-mobileplacepage
description: "Mobile places and visits."
---

# Mobile places and visits

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

Saved-place covers and map preview images use `LoadingImage` while their images load. A failed saved-place cover reveals its marker fallback.

places/MobilePlacePage.tsx uses shared pages/place/usePlacePageController.tsx in places-only mode. `/location` and `/location/saved` use the shared mobile search to query saved places by name, address, or owner. The search-box filter button opens a minimum-rating selector; applying or clearing it updates the paginated saved-place query without changing search text. Matching places render as cards with empty, loading, error, and paginated loading states. There is no saved-places heading, Open map action, or view tabs. `/location/map` and `/location/history` remain available as direct routes, and visit history can open a place on the map. The Map route shows saved place markers and map-provider attribution.

MobilePlaceMap registers Add place with the mobile menu bar while its map is usable. Add opens a new-place editor using the current GPS fix. If GPS is unavailable, it asks the user to pick and confirm a map point. Contextual selection controls appear inside the map during selection and editing. Users can check in, and owners or admins can edit, move, and delete their places. Moves and deletes use confirmation.

The map panel owns one loading overlay across module import and renderer initialization. The overlay appears after 200 ms and remains visible at least 400 ms if shown. The renderer reports readiness or failure to the panel. Map marker pages load automatically for the active viewport. Visit history uses a delayed inline placeholder while its query runs.

The Map view mounts as soon as it is opened. Places and Travel reuse the TomTom renderer across route changes, and marker queries refresh after camera movement.
