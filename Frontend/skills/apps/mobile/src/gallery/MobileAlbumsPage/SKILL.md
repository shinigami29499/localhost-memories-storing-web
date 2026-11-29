---
name: mobile-mobilealbumspage
description: "Mobile album list."
---

# Mobile album list

The mobile Album tab opens a year overview before the existing day carousel. It loads the full album feed for daily heat counts and a rotating preview of albums across all years. The preview has previous, next, and pause controls; automatic rotation stops during interaction, when motion is disabled, or under reduced motion. Select a year to browse its months. A month opens its latest day with an album, or its latest available day when empty. A day opens that exact date. Future dates are disabled. The overview Add action creates an album dated today. Loading and feed errors are visible, and failed pages can be retried.

The day carousel uses `/album?date=YYYY-MM-DD`; the shell hides the navigation to the left and fades in its existing album-position ring. Back returns to the overview. The existing carousel, its date picker, and album-detail navigation remain available.

The menu exit and return use the standard 500 ms in-out handoff. The overview and carousel scroll viewport ends 12 px above the bottom controls, preventing content from painting underneath them.

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

`/album` opens the album list. Creating an album opens `/album/{albumId}` so the owner can add media. Album deletion confirms permanent deletion of files owned by the album owner.

gallery/MobileAlbumsPage.tsx uses the shared album date view and pages/albums/useAlbumsPage.ts. The date strip ends at today in the current month and scrolls freely by touch. In the album frames, a swipe left selects the next day and a swipe right selects the previous day, including across months. The month button opens the date picker. Choose a date there, from the strip, or by swiping the album frame. Future dates are unavailable. Tapping the selected date returns to the first album for that date. The carousel shows the current album in a raised frame and the next album in a flat compact button. Tapping the next album, swiping up, or pressing Arrow Up advances one album. Swiping down or pressing Arrow Down reverses the change. Empty dates use a compact shared empty state.

The Add album action keeps its size while a segmented amber ring fades over its edge inside the button bounds, indicating the current album's position within the selected date. The accessible description includes the current and total counts. On later albums, an upward swipe, a hold, or Arrow Up reveals Move up; activating it returns to the first album. After two seconds without activation, the arrow fades and Add returns. The ring and icon motion respect Interface motion and reduced motion. An empty date has no ring and keeps Add available. Opening the creation dialog captures the selected calendar date and list history key in a same-URL entry. The create request stores that date for album grouping while the API stamps the actual creation time separately. Browser Back, Android Back, and Cancel close the dialog and restore focus to Add album. Navigation is blocked during submission. On success, the new album replaces the dialog entry. Back from the new album restores its selected date and carousel position. It is unavailable during initial loading or after an error without cached albums. On shorter viewports the page scrolls to preserve carousel dimensions. The center plus stays with the floating navigation while scrolling. The main card's Send Horizontal link opens album detail. Back restores the opened album's date and position in Gallery. Owners edit or delete an album from its detail page.

The page registers Add album on the shell's persistent center plus once the list query allows album creation. The featured and next-album cards show the title above the byline. SwappingText animates the title when the displayed album changes. The byline pairs visibility with the temporary Hanoi, Vietnam label and a solid pin with a hollow center. The featured card and detail share typography. Preview text fades with its cover. Both effects respect interface motion and reduced motion.

The featured card has separate header and 2:1 preview islands without a surrounding inset frame. An empty preview uses the same surface color as the header. Contributor avatars sit below the title and byline, and the card does not show image or video counts. The preview retains double-tap favorite behavior. The page scrolls when the fixed-ratio card and queue exceed the available height.

Returning from Notifications restores the selected date and carousel position from the same history entry. The restored preview and metadata skip their cover fade until the user changes date or album. The featured heading and byline move between the card and detail cover on entry and return. The list reveals them during the return transition even if the cover is still loading and keeps them visible afterward.

During initial album loading, the shared date view shows skeletons for the featured and next-album frames. Each skeleton fades away when the query settles. Populated frames fade in one after another over 240 ms each, including when cached data is available on entry. Returning from album detail or Notifications preserves the existing shared transition without replaying the entrance. Interface motion off and reduced motion show the frames immediately. Frame availability changes on date or index changes use the existing fade.

Each populated frame shows an image placeholder and title and byline skeletons while its cover loads. Both slots resolve independently. A missing or failed cover reveals the text and shows the no-cover treatment.

The main card has a circular heart action left of Send Horizontal. It toggles the caller's persisted album favorite and shows a single spinning arc for at least 300 ms and until the request and album-list refresh finish. The selected heart is filled with a tinted circle. Loading ends with a direct swap to the heart, without zoom. Hovering the button pulses the heart when interface and icon motion are enabled and reduced motion is not requested. The busy indicator remains visible with motion disabled.

Legacy Favorites URLs redirect to the album list.
