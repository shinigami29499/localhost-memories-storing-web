---
name: use-presence-runtime
description: Realtime presence and account-change handling.
---

The shared hook runs authenticated presence and notification transport, sends activity heartbeats, and handles account changes. Role changes and legacy disabled events use the session dialog. Approval, rejection, pause, and resume events reload the account profile into the auth store so ApprovalNotice reflects the current status. Status changes reconnect the transport so group membership reflects the new account status. Source: Frontend/src/features/users/components/usePresenceRuntime.ts.

SignalR presence events update the in-memory presence store with the reported online state and timestamp. The Users directory combines that state with its fetched list and uses the newest last-seen value. Pointer and keyboard actions send a heartbeat while the app is visible. Reconnecting refreshes the Users queries. Presence changes do not show online or offline toasts.

Album media changes refresh album, media, place, and picker queries. A public media addition with a media ID and timestamp also notifies signed-in users other than the uploader. The account-scoped store deduplicates the notification by media ID. Mobile ignores legacy upload batch activity. Album creation and update notifications omit visibility labels. The client still accepts the legacy `PublicAlbumPublished` event name.

Album notifications open `/album/{albumId}`; upload notifications open `/album`. Album-list refresh and account actions follow those canonical routes.

`AlbumLocationRequested` is addressed to the album owner's SignalR user. The client also checks `ownerId` against the signed-in account before adding a `type: "location-request"` album notification. The event contains the server-derived requester username and album identity. It shows an informational toast and, when permitted by browser preferences, a browser notification. The existing account-scoped album store deduplicates event IDs and retains received notifications locally. On runtime start and SignalR reconnect, the client also loads stored requests through `albumService.locationRequests()` and adds those for the signed-in owner. Requests new to the store show the same toast and browser notification as realtime ones. Stored and realtime copies share the request ID, so they appear and notify once and keep local read state. Load failures are ignored. The mobile album browser spec covers stored-request loading, realtime receiving, deduplication, account isolation, inbox filtering, and persisted read state.
