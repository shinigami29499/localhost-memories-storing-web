---
name: api-library-album-by-id-favorite-post
description: "Add the caller's favorite to a visible album."
---

# POST /api/library/album/{collectionId}/favorite

- Access: Requires authentication.
- Inputs: Guid collectionId.
- Flow: Adds or restores the caller's favorite for any existing album. Repeated requests are safe.
- Response: 204 No Content.
- Source: `Backend/Apis/Controllers/CollectionsController.cs` (FavoriteCollectionAsync); `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`; `Backend/Infrastructures/Data/Implementations/CollectionRepository.cs`.
