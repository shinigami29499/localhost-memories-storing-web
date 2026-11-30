---
name: album-feed-post
description: "Render and open album previews from the Home feed."
---

The web Home feed uses Frontend/src/features/albums/components/AlbumFeedPost.tsx. A post shows the album title, owner, and timestamp without a visibility label. It previews album media, lets users swipe between items, and opens album detail when activated. The image keeps its scale during a press.

Feed images use `LoadingImage` for individual pending placeholders while retaining their existing slide animation and failure handling.
