---
name: mobile-search-layout
description: Shared mobile Place and User search and navigation handoff.
---

`Frontend/apps/mobile/src/layout/MobileSearchLayout.tsx` hosts one search form above the Place and User routes. Shared state and `useMobileSearch` live in `MobileSearchContext.ts` so Vite hot updates cannot split provider and consumer context identities. The layout stays mounted between routes and hides on the map and visit-history views. Place and User searches reset on section changes; their pages apply the text using their existing search controllers.

The placeholder uses SwappingText when interface motion is enabled and reduced motion is off. One stationary action button swaps between the Users joined-date icon, the Places sliders icon, and the Users clear icon for nonempty input. Icons crossfade and scale when motion is enabled; reduced motion swaps them immediately. Places keep a separate clear button inside the input while text is present, leaving the filter available. The Places filter opens the page-owned saved-place rating dialog. The Users page registers its date-sheet action and restores focus to the shared button on close. The input retains a localized accessible name, a native placeholder, and keyboard search behavior.

The search surface uses a capsule radius matching the mobile menu bar. The action icons use 18px visuals inside a 44px circular surface. The shared IconButton expands its touch target to 48px without enlarging the surface. Both sections use the same 48px action slot.
