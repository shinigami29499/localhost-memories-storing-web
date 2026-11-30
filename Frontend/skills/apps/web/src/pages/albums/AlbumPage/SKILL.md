---
name: web-album-page
description: "Album media management on the web."
---

The web album detail page uses Frontend/src/pages/albums/useAlbumDetail.ts. Signed-in viewers can copy the share link, browse, and favorite media. Active users can upload images and videos into any album through `useAlbumUpload`. Add media stays available during transfers. The Upload page at /upload shows per-file progress. Owners can confirm permanent removal of selected media. Deletion refreshes album, media, and place queries.

The album header and media grid use separate loading placeholders. The media grid keeps its placeholder until the media query settles.

Media toggles update immediately. An uncached media filter starts its request after 300 ms of settled input. Query-key changes cancel obsolete media requests.
