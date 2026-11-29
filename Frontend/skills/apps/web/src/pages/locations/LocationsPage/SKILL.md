---
name: web-travel-page
description: Travel map and unlocated photo data.
---

The TomTom renderer mounts while the photo query loads. Photos update the pin layer without blocking interaction with the map. The unlocated photo drawer shows a media grid placeholder on its first request.

Selected photos, unlocated thumbnails, and map preview images use individual `LoadingImage` placeholders while their images load.
