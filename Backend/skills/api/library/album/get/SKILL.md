---
name: api-library-album-get
description: "Current behavior of GET /api/library/album."
---

# GET /api/library/album

- Routes: `/api/library/album`, `/api/collections`.
- Access: Requires authentication; additional service-level permissions are described below.
- Inputs: [FromQuery] CollectionListRequest request.
- Flow: `mine` lists the caller's albums, legacy `public` lists other users' albums, and admin-only `all` lists all albums. Stored visibility does not filter results. Optional media filtering and viewer-specific album and preview favorite state still apply.
- Output: Each album includes its nullable calendar `albumDate` and audited `createdAt`.
- Location: Each album includes `location` as null or a latitude/longitude pair.
- Images: Preview and banner resolve independently to their custom image or the first active album image; both custom IDs are returned separately.
- Source: `Backend/Apis/Controllers/CollectionsController.cs` (GetCollectionsAsync); `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`.

- Contributors: Up to five distinct owners of active media, ordered by user ID, include username and avatar seed. Empty albums return an empty list.
- Counts: `imageCount` and `videoCount` count active album media by kind.
