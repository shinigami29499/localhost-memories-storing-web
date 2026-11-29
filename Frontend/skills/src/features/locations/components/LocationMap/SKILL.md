---
name: travel-location-map
description: Travel map selection, camera, and photo relocation.
---

The web LocationMap and mobile MobileLocationMap share LocationMapShared, MapCamera, and TomTomMap. Photo pins load independently of the basemap. Selecting a located photo centers the camera. Active photo or Home editing can pick a map point, snap to a rendered POI, use a search result, or move a draft marker. Edit, confirm, and cancel actions continue to use the existing page controller and owner/admin permissions. The map has a photo marker visibility toggle.

Photo marker preview images use `LoadingImage` while the image request is pending.
