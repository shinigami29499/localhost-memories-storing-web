---
name: use-bulk-save-to-album-dialog
description: Save selected media to albums in bulk.
---

`useBulkSaveToAlbumDialog.ts` snapshots selected media IDs, then loads the viewer's albums and their membership. Search is debounced. Selecting an album adds unsaved media or requests inline confirmation before removal. Creating an album saves the full selection. Query failures offer retry; initial loading indicators wait 200 ms, while mutations and pagination remain immediate.
