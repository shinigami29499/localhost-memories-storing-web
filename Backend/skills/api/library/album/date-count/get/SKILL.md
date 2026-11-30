---
name: api-library-album-date-count-get
description: "Counts albums visible in the feed for a calendar date."
---

# GET /api/library/album/date-count

- Access: Requires authentication.
- Inputs: `date` as `yyyy-MM-dd`; optional `utcOffsetMinutes` from the browser's selected local date.
- Output: `{ count }` for all non-deleted albums matching the date.
- Date matching: Prefer `AlbumDate`; legacy albums without one use their creation timestamp within the browser-local day.
- Source: `Backend/Apis/Controllers/CollectionsController.cs`, `Backend/Infrastructures/Data/ApplicationServices/CollectionService.cs`, and `Backend/Infrastructures/Data/Implementations/CollectionRepository.cs`.
