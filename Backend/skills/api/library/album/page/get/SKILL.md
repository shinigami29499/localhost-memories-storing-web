---
name: api-library-album-page-get
description: "Current behavior of GET /api/library/album/page."
---

# GET /api/library/album/page

- Routes: `/api/library/album/page`, `/api/collections/page`.
- Access: Requires authentication; additional service-level permissions are described below.
- Inputs: [FromQuery] CollectionPageRequest request.
- Flow: `feed` includes all active albums for any signed-in viewer. `mine` and legacy `public` filter to the viewer's and other users' albums, respectively. `all` remains admin-only. Results include viewer-specific album favorite state and do not filter by stored visibility.
- Output: Each album includes its nullable calendar `albumDate` and audited `createdAt`. The feed keeps its creation-time ordering and cursor.
- Location: Each album includes `location` as null or a latitude/longitude pair.
- Images: Preview and banner resolve independently to their custom image or the first active album image; both custom IDs are returned separately.
- Source: `Backend/Apis/Controllers/CollectionsController.cs` (GetCollectionsPageAsync); `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`.

- Contributors: Up to five distinct owners of active media, ordered by user ID, include username and avatar seed. Empty albums return an empty list.
- Counts: `imageCount` and `videoCount` count active album media by kind.
