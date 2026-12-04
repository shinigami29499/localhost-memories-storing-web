---
name: media-tile
description: Gallery media tile loading and interaction.
---

The web `MediaTile` uses `useMediaTile` for lazy previews, selection, opening, favorites, and failed-preview retry. The former mobile wrapper was unused and removed; mobile album media uses its own masonry tiles. A placeholder occupies each web preview while loading is deferred or its image is pending. `LoadingImage` passes success and failure to the existing retry flow.

The shared loading fill runs on the tile holder before the image mounts and on `LoadingImage` while the source is pending. It stops on load or failure and respects Interface motion and system reduced motion.
