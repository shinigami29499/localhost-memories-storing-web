---
name: mobile-location-search
description: Mobile location autocomplete input and search results.
---

`apps/mobile/src/places/MobileLocationSearch.tsx` uses the shared location-search controller for debounced queries, loading messages, retry, and result selection. Typing or focus opens suggestions; blur outside the section or Escape closes them. Result rows share the desktop category-icon label. Selecting a result updates the text and passes its coordinates to the owner.

The default presentation retains the existing map search control. Optional `appearance="bar"` reuses `MobileSearchBar`, including its search icon and visible animated placeholder. Disabled state, focus handling, and status description are passed to the shared input. The album location editor uses this presentation.
