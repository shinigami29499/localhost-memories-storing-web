---
name: media-tile
description: Gallery media tile loading and interaction.
---

The web `MediaTile` and mobile `MobileMediaTile` share `useMediaTile` for lazy previews, selection, opening, favorites, and failed-preview retry. A placeholder occupies each preview while loading is deferred or its image is pending. `LoadingImage` passes success and failure to the existing retry flow.
