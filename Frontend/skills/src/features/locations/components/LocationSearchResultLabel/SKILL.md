---
name: location-search-result-label
description: Shared category icons for TomTom search suggestions on desktop and mobile.
---

`src/features/locations/components/LocationSearchResultLabel.tsx` pairs each TomTom result label with a local Lucide icon. Recognized POI classification codes select a category glyph and background; addresses and unsupported categories use a generic map pin. Icons are decorative and never change selection, the accessible result name, or basemap labels. The component makes no external icon requests.
