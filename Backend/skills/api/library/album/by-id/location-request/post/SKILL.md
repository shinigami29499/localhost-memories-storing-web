---
name: request-album-location
description: Request that a visible album's owner adds a missing location.
---

`POST /api/library/album/{collectionId}/location-request` requires authentication and no request body. `CollectionsController.RequestCollectionLocationAsync` gets the requester identity from `ICurrentUserContext`; owner and album details come from `ICollectionService.RequestCollectionLocationAsync`, not client input.

`CollectionService` returns 404 for a missing album. Owners cannot request their own location (403); an album that already has a location returns 409. Album data does not change. A valid request inserts a soft-deletable `CollectionLocationRequest` row (`collection_location_requests`) with album and requester IDs; audit stamping sets `CreatedAt`.

After the row is saved, the controller sends `AlbumLocationRequested` to the owner's SignalR user. The payload is `CollectionLocationRequestResponse`: event ID (the stored request ID), album identity, owner ID, actor ID, authenticated username, type `location-request`, `created: false`, and creation time. A realtime send failure is logged and still returns 204, because the stored request reaches offline owners through `GET /api/library/album/location-requests`.

Validate through a Release solution build and focused review. Do not run backend tests or start the API for validation. Migration `AddCollectionLocationRequests` creates the table. Frontend browser coverage verifies confirmation, cancellation, failure retry, realtime receipt, and stored-request loading.
