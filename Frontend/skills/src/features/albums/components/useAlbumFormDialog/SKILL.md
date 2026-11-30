---
name: use-album-form-dialog
description: "Album form state and image selection."
---

`src/features/albums/components/useAlbumFormDialog.ts` owns album form state, submission, deletion confirmation, and preview draft cleanup. Web and mobile forms submit the name without a visibility control or field. Editing initializes the custom preview ID from the album. Saving sends that ID and omits the banner field, preserving any stored banner. A null preview restores the first album image. The picker retains the selected preview draft. Errors use the shared toast. Album forms delay the selected-image loading hint by 200 ms.
