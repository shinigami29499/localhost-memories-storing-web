---
name: api-library-album-by-id-media-file-by-id-put
description: Store a file directly in an album using a client-generated media ID.
---

`PUT /api/library/album/{albumId}/media/file/{mediaId}` accepts one multipart `file` and returns `{ mediaId }` once media storage and album membership commit. Source locations are `Backend/Apis/Controllers/UploadsController.cs` and `Backend/Infrastructures/Data/ApplicationServices/UploadService.cs`.

An active contributor can upload to any existing album. The service validates the identifier, filename, and file size. Storage applies the existing media type rules. The service rechecks album existence under the shared album lifecycle lock and compensates for a failed commit by deleting the new stored file.

Retry with the same media ID, destination, filename, and size returns the existing result for the same owner. Conflicting use returns a conflict. The first successful commit emits `AlbumChanged` with action `media`. Public albums include `addedMediaId` and `createdAt` so clients can notify other users once per media ID. Retries do not emit another event. The endpoint does not expose transfer or history records.
