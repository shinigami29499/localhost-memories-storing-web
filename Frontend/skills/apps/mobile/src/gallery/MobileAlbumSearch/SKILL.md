---
name: mobile-album-search
description: "Search the mobile album feed by name."
---

`apps/mobile/src/gallery/MobileAlbumSearch.tsx` provides search and results for the album overview and date carousel. It uses `layout/MobileSearchBar.tsx` and the Users search field styles, with an accessible name and no visible title. It filters the entire accessible album feed by case-insensitive name and deduplicates album IDs. Each result is a button with its album title and the owner's username on a second line. Selecting a result calls the parent's selection handler instead of opening album detail. While a search is active, it loads remaining feed pages and shows its loading status after the shared 200 ms delay, or shows retry on failure. It shows the no-match state only after loading completes. The parent owns the query text and restores the overview or selected carousel date when the search is cleared.

The mobile Playwright album date spec covers later feed pages, owner labels, hidden Add actions, clearing search, and selecting a non-first album in the dated carousel from either search entry point.

The overview and dated carousel portal search immediately before the notification bell. Activating the circular button focuses an inline field that expands left from the button's fixed right edge. The field covers the avatar or Back button and the header labels without moving the bell, More button, or year row. The year row hides only while the query is nonblank. Focus leaving the field or results clears the query and collapses the field without taking focus back. Close on an empty field or Escape returns focus to the button. Selecting a result also collapses search. Interface motion off or reduced motion makes opening and closing immediate.

The localized `Search...` placeholder renders as plain text, matching Place and Users even when interface motion is enabled.

Results fade in from top to bottom over 200 ms per row, staggered by 60 ms with a maximum delay of 360 ms. A changed search term restarts the reveal; new feed rows animate as they mount. Interface motion off or reduced motion shows rows immediately. Keyboard focus also reveals a row immediately. The browser regression checks rendered opacity ordering, the bounded finish time, and both motion overrides.

Typing uses the shared `useDebouncedValue` hook and its 300 ms search delay. Filtering and additional feed-page requests wait until typing settles; existing matches stay visible and busy while the next term is pending. No-match text waits for the settled term. The input, clearing search, and restoring the previous view remain immediate.

The second line shows `owner · DD, Mon YYYY`. The date uses the shared `albumDayKey` grouping, including the browser-local creation-day fallback, and the localized `formatMobileAlbumDateTitle` formatter used by the dated page header. Valid dates use a semantic `time` element; invalid or missing dates leave the owner visible without a separator. Browser coverage checks the album date and legacy creation-date fallback.

The decorative middle dot uses `--mobile-header-dot-gap` on both sides, matching the header's owner-and-role separator instead of relying on text spaces.
