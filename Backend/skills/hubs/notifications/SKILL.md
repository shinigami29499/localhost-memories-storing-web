---
name: notifications-hub-presence
description: Document presence events from the authenticated notifications hub.
---

The authenticated `/hubs/notifications` hub joins clients to the presence group. `TrackActivity` persists the user's heartbeat and broadcasts `UserPresenceChanged` with the account ID, username, online flag, and UTC last-seen time.

The API process tracks connection IDs by user. Disconnecting removes the connection without ending the five-minute activity window. The HTTP heartbeat and login still publish online events through the same group.

Sources are `Apis/Realtime/NotificationsHub.cs`, `Apis/Realtime/PresenceConnections.cs`, and `Apis/Realtime/PresenceNotifications.cs`.

`CollectionsController.RequestCollectionLocationAsync` first stores a `CollectionLocationRequest`, then sends `AlbumLocationRequested` only to `Clients.User(request.OwnerId.ToString())`. The event identifies the server-validated album, owner, authenticated requester, and creation time, with `type: "location-request"`; its event ID is the stored request ID. `CollectionService` checks album existence, ownership, and missing-location rules before storing. A realtime send failure is logged, not returned. Offline owners load stored requests from `GET /api/library/album/location-requests` when their client connects or reconnects.

Collections broadcast `PublicAlbumPublished` on creation (legacy event name) and `AlbumChanged` on updates, deletions, and media changes. No event changes album visibility.
