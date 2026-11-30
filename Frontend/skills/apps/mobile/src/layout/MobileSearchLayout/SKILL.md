---
name: mobile-search-layout
description: Shared mobile Place and User search and navigation handoff.
---

`Frontend/apps/mobile/src/layout/MobileSearchLayout.tsx` shares the controlled search query between the route and `MobileHeaderSearch`. Shared state and `useMobileSearch` live in `MobileSearchContext.ts`. The compact search is available on Saved Places and Users routes and is absent on map and visit-history views. Switching sections resets the search; pages still apply the query through their existing controllers.

Both sections share Album's left-expanding header field, 14px input and placeholder text, inline clear, and collapse on blur. The input retains a section-specific accessible name. Saved Places has no separate filter action or dialog.
