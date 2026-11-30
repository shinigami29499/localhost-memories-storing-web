---
name: mobile-mobilegallerylayout
description: "Mobile album list layout."
---

# Mobile album list layout

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

gallery/MobileGalleryLayout.tsx wraps the album list at `/album` and album detail at `/album/{albumId}`. Opening detail from a dated list keeps the same list mounted beneath the sheet, with its location and scroll state intact. The background list is inert and hidden from assistive technology until detail closes. Direct detail links do not create a background list. Legacy Gallery, Favorites, and Trash URLs redirect to the album list; legacy album-detail URLs redirect to `/album/{albumId}`.

`useOpenMobilePage` stores the dated list location in the detail history entry. After reload or re-entry from another route, the layout remounts the list with that location and key, restoring its saved date and album selection. Back reactivates the same list instead of starting a separate footer entrance.

The mobile shell owns the route-module loader. Album list data loading uses its own frame placeholders.

The retained list forms an isolated stacking context. Its search field and contributor layers stay below the detail sheet, including while the sheet moves.

`formatMobileAlbumDateTitle` supplies the same localized day, abbreviated month, and year to the list and the shell's direct-detail return preview.
