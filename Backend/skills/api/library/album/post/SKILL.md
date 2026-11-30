---
name: api-library-album-post
description: "Current behavior of POST /api/library/album."
---

# POST /api/library/album

- Routes: `/api/library/album`, `/api/collections`.
- Access: Requires authentication; additional service-level permissions are described below.
- Inputs: CreateCollectionRequest request. Optional `albumDate` is a calendar date in `YYYY-MM-DD` format.
- Flow: Creates a caller-owned collection visible to signed-in users, regardless of the legacy `isPublic` input. It normalizes name and caption, stores optional `albumDate` in the nullable PostgreSQL `collections.album_date` column, and returns it in the album DTO. Audit stamping sets `createdAt`. Creation triggers the best-effort `PublicAlbumPublished` event; the event name remains for compatibility.
- Source: `Backend/Apis/Controllers/CollectionsController.cs` (CreateCollectionAsync); `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`.
