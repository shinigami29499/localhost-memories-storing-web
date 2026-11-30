---
name: api-library-album-by-id-get
description: "Current behavior of GET /api/library/album/{collectionId:guid}."
---

# GET /api/library/album/{collectionId:guid}

- Routes: `/api/library/album/{collectionId:guid}`, `/api/collections/{collectionId:guid}`.
- Access: Requires authentication; additional service-level permissions are described below.
- Inputs: Guid collectionId.
- Flow: Returns any non-deleted album to a signed-in caller, with viewer-specific album and preview favorite state. The legacy `isPublic` response field is always true, regardless of the stored value.
- Output: The album includes its nullable calendar `albumDate` and audited `createdAt`.
- Location: `location` is null until coordinates are set, then contains `latitude` and `longitude`.
- Images: `previewMediaId` and `bannerMediaId` resolve independently to their custom image or the first active album image. `customPreviewMediaId` and `customBannerMediaId` identify the overrides.
- Source: `Backend/Apis/Controllers/CollectionsController.cs` (GetCollectionAsync); `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`.

- Contributors: Up to five distinct owners of active media, ordered by user ID, include username and avatar seed. Empty albums return an empty list.
- Counts: `imageCount` and `videoCount` count active album media by kind.
