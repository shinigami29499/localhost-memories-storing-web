---
name: api-library-album-by-id-put
description: "Current behavior of PUT /api/library/album/{collectionId:guid}."
---

# PUT /api/library/album/{collectionId:guid}

- Routes: `/api/library/album/{collectionId:guid}`, `/api/collections/{collectionId:guid}`.
- Access: Requires authentication; additional service-level permissions are described below.
- Inputs: Guid collectionId, UpdateCollectionRequest request.
- Flow: The owner changes name, preview, and optionally caption and banner. The API ignores legacy `isPublic` input; edits cannot change album visibility. `banner: { mediaId }` sets or clears the custom banner; omitting `banner` preserves it for older clients. Both image associations are validated and saved transactionally. Replaced unreferenced preview-only images are cleaned up afterward. The change event is best effort.
- Location: Optional `location: { latitude, longitude }` sets both coordinates; omission preserves them. When supplied, both coordinates are required. Latitude must be within -90 to 90 and longitude within -180 to 180. Keep validation attributes on the record constructor parameters so ASP.NET Core returns `400` for invalid coordinates.
- Source: `Backend/Apis/Controllers/CollectionsController.cs` (UpdateCollectionAsync); `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`.
