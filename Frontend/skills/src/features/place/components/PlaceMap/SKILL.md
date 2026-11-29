---
name: places-map
description: Places map markers, adding, selection, and editing.
---

The web PlaceMap and mobile MobilePlaceMap reuse place marker clustering and the same TomTomMap renderer as Travel. On web, settings toggle place and photo markers. Web search, Home, and photo placement use the existing draft and confirmation flows. The mobile map always renders saved place markers and registers Add place with the menu bar. Both maps center on selected places and use the existing ownership and administrator checks for place changes.

Place marker preview images use `LoadingImage` while the image request is pending.
