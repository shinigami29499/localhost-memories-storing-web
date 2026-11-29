---
name: mobile-mobilealbumpage
description: "Mobile album detail."
---

# Mobile album detail

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

The cover image uses `LoadingImage` while its own request is pending.

`gallery/MobileAlbumPage.tsx` uses the route album ID and shared `useAlbum` query. Its expanded full-width preview has a 2.5:1 width-to-height ratio, uses the album list's `previewMediaId`, and extends behind the shell header controls to both square top corners. The title and byline sit below the preview; a loaded cover has a progressively softer shadow and blur above the metadata, with blurred cover imagery behind it. Without a loaded cover, the background and metadata text use theme colors without a shadow. `gallery/useMobileAlbumCoverContrast.ts` samples the displayed center-cropped preview to choose black or white shell header labels. The byline shows visibility with a globe or lock, a vertical separator, and a temporary Hanoi, Vietnam label with a solid pin and hollow center. The heading and byline move between the featured card and detail cover through shared View Transitions when Interface motion is enabled and the system allows it. A placeholder covers pending metadata. Missing albums show the empty state and other failures offer retry. The mobile Playwright album date spec covers cropped previews with different tones and missing or failed previews in both themes.

Active users can upload to public albums and to private albums they own. Gallery's Add media action lives in the card footer and opens a file picker that accepts multiple images and videos. `useAlbumUpload` queues files for concurrent direct upload. The Upload page at /upload tracks transfers and provides cancellation, retry, and restart. The runtime refreshes album and media data when storage is confirmed.

The sheet-style card aligns with the cover edges. The sheet overlaps the metadata surface by its corner radius. The sheet surface and tab content enter from below using the date picker's timing. Opening from the Album list lets the menu circle expand into the About action through the shared `mobile-menu-action` View Transition. The button matches the circle's 52 px inner diameter and sits 16 px plus the device safe-area inset from the viewport bottom. The selected tab scrolls within the card above the footer. Motion respects the interface setting and system reduced-motion preference.

When collapsed, metadata overlays a loaded, blurred cover with a dark gradient. Without a cover, it uses the theme background and text colors. The title and byline never use text shadows.

For owners, the handoff changes the button width and corner radius together over 360 ms. It crops the button snapshot to the changing outline and moves the plus at its original size. The label fades in once the button has room. On return, the label fades out early and the wide button stays opaque until the menu circle takes over. For non-owners, the menu bar and circular action slide down together without expanding. Add media uses the same solid theme-dependent fill and inverse label color as the center action.

Vertical swipes can start anywhere on the card, including tabs, tiles, and the footer. Swiping up collapses and blurs the cover, leaving room for the shell header, up to two title lines, and the byline. White text sits over the darkened blurred image. Swiping down restores the cover. For touch gestures inside a scrolled tab panel, a downward swipe scrolls back toward the top before the next swipe can restore the cover. Tap or keyboard activation on the handle also toggles the cover. It starts expanded for each album. Collapsing it gives the selected tab more space while keeping the footer in place. The height and blur transition respect Interface motion and reduced motion. The mobile Playwright album date spec checks card-wide gestures, native scrolling, footer position, and keyboard activation.

About is the default tab. Its footer offers Add caption for an empty owner caption, otherwise Edit caption. `MobileAlbumCaptionDialog` saves through the existing caption endpoint and refreshes album queries. Non-owners have no bottom action on About.

Scrolling beyond 32 px hides the footer downward without changing panel height. The hidden footer is inert and hidden from assistive technology. When switching to or from a tab without an action, the footer slides over 600 ms, matching the mobile search footer. Switching tabs resets About to its caption and uses Animate UI SwappingText for the new label. All movement and text swapping stop when Interface motion is off or reduced motion is requested.

Location has an empty panel and a disabled Add location placeholder. Gallery mounts on first visit, shows images and videos together, and offers Add media only when upload permissions allow it. Gallery tiles open the immersive viewer. The straight underline spans one third of the inset divider and slides when motion is allowed.

`tests/e2e/album-date-view.spec.ts` verifies caption add/edit, card swipes, hidden-action semantics, tab swaps, upload selection, and reduced motion.
