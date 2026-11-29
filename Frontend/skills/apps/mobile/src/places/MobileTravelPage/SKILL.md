---
name: mobile-mobiletravelpage
description: "Mobile travel photo map."
---

# Mobile travel photo map

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

places/MobileTravelPage.tsx uses shared pages/locations/useTravelPageController.tsx with phone editing enabled. Users inspect located and unlocated media. Owners and admins can draft and confirm photo relocation, refreshing media and album queries. Home can be chosen or moved. The map links to Albums for new uploads.

The map area waits only for initial renderer setup. Photo data updates the marker layer independently. The unlocated drawer shows media tiles while its first result is pending.

Selected photos, unlocated thumbnails, and map preview images use individual `LoadingImage` placeholders while their images load.
