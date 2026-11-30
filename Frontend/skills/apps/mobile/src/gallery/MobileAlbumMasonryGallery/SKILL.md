---
name: mobile-album-masonry-gallery
description: "Mixed-width album media gallery and fullscreen preview on mobile album detail."
---

# Mobile album masonry gallery

`Frontend/apps/mobile/src/gallery/MobileAlbumMasonryGallery.tsx` takes album ID, total media count, active-tab state, and optional media kind. Album detail mounts Gallery immediately and keeps it mounted across tab changes. It loads all media or server-filtered images/videos through the shared paginated query. Changing media kind resets Gallery scroll and closes any open preview. Pending queries show a loading status. An empty album or filter result shows a matching empty state. A sentinel near the end of the active Gallery pane fetches the next page. The grid pauses automatic fetching while hidden, during fullscreen preview, and after a page error. A failed page offers retry.

The gallery grid uses the mobile page gutter, two columns with an 8px gap, and 4px corners. Its edges align with the footer controls at phone widths. A regular tile is one square cell. Portrait thumbnails span two rows, so their height equals two square tiles plus the gap. Some landscape and square thumbnails occupy a full-width square, based on media IDs and available space. Lazy thumbnails crop to fit the tiles. Videos have a video badge. A missing thumbnail still opens the source media. Hover and press emphasize the tile border. Motion fades departing tiles and moves surviving tiles into place when motion is enabled.

When Gallery is active and motion is allowed, up to eight first-page tiles slide in from their column's outer edge in sequence. Full-width tiles alternate edges by index. Only the tile contents move during this entrance, so the grid keeps its masonry placement and the outer tiles can still animate layout changes. Later pages use the regular fade. Each `LoadingImage` shows its own placeholder until it loads. Failures retain the existing fallback and open action.

Opening a tile passes its media ID, the mixed query results, and paging callbacks to the same immersive `MobileMediaPreviewDialog` used by the overview carousel. Viewer swipes follow the gallery's media order. Closing clears the selection.
