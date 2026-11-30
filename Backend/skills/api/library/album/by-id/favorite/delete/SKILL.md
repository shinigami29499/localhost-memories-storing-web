---
name: api-library-album-by-id-favorite-delete
description: "Remove the caller's favorite from a visible album."
---

# DELETE /api/library/album/{collectionId}/favorite

- Access: Requires authentication.
- Inputs: Guid collectionId.
- Flow: Soft-deletes the caller's active favorite for any existing album. Repeated requests are safe.
- Response: 204 No Content.
- Source: `Backend/Apis/Controllers/CollectionsController.cs` (UnfavoriteCollectionAsync); `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`; `Backend/Infrastructures/Data/Implementations/CollectionRepository.cs`.
