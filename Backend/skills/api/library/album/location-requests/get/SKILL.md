---
name: list-album-location-requests
description: List stored location requests for albums owned by the caller.
---

`GET /api/library/album/location-requests` requires authentication and takes no parameters. `CollectionsController.GetLocationRequestsAsync` passes the authenticated user ID to `ICollectionService.GetLocationRequestsAsync`.

`CollectionRepository.GetLocationRequestsAsync` reads `CollectionLocationRequests` without tracking. It returns only non-deleted requests for non-deleted albums owned by the caller, excluding requests made by the owner. Results are newest first and limited to 50. Each item uses the same `CollectionLocationRequestResponse` shape as the realtime `AlbumLocationRequested` event, so the event ID equals the stored request ID.

The owner client calls this endpoint when its notification runtime starts and after SignalR reconnects. This delivers requests sent while the owner was offline. Reading the list does not change data; read state stays client-side.

Validate through a Release solution build and focused review. Do not run backend tests or start the API for validation.
