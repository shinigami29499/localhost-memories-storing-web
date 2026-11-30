---
name: use-save-to-album-dialog
description: Save selected media to one album or create an album.
---

`useSaveToAlbumDialog.ts` loads the viewer's albums and selected-media membership. Search is debounced. Selecting an album adds unsaved media or requests inline confirmation before removal. Creating an album saves the selected media to it. Query failures offer retry; initial loading indicators wait 200 ms, while mutations and pagination remain immediate.
