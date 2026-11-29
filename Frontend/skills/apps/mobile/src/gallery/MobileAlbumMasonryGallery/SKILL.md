---
name: mobile-album-masonry-gallery
description: "Mixed-width album media gallery and fullscreen preview on mobile album detail."
---

# Mobile album masonry gallery

`Frontend/apps/mobile/src/gallery/MobileAlbumMasonryGallery.tsx` takes the album ID, total media count, and active-tab state. The Gallery tab mounts it on first visit. It loads images and videos together in one paginated query. An empty album shows the empty state. A sentinel near the end of the active Gallery pane fetches the next page. The grid pauses automatic fetching while hidden, during fullscreen preview, and after a page error. A failed page offers retry.

The gallery grid uses two columns with an 8px gap and 4px corners. A regular tile is one square cell. Portrait thumbnails span two rows, so their height equals two square tiles plus the gap. Some landscape and square thumbnails occupy a full-width square, based on media IDs and available space. Lazy thumbnails crop to fit the tiles. Videos have a video badge. A missing thumbnail still opens the source media. Hover and press emphasize the tile border. Motion fades departing tiles and moves surviving tiles into place when motion is enabled.

Each thumbnail shows a placeholder during its tile entrance and while its `LoadingImage` loads; failures retain the existing fallback and open action. Opening a tile passes its media ID, the mixed query results, and paging callbacks to the same immersive `MobileMediaPreviewDialog` used by the overview carousel. Viewer swipes follow the gallery's media order. Closing clears the selection.
