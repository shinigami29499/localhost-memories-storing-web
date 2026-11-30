---
name: mobile-album-form-dialog
description: "Mobile album creation and image settings."
---

`gallery/MobileAlbumFormDialog.tsx` uses the shared `useAlbumFormDialog` state and preview draft lifecycle. Creation accepts a name. Owners can edit the name and choose a preview image through `MobilePhotoPicker`. The selected-image loading hint appears after the shared 200 ms delay. Clearing the preview restores the first album image. The selected draft remains retained until save or cancellation. The update omits the banner field. Errors appear in a toast.
