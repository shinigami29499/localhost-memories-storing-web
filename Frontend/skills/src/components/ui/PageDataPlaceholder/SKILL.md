---
name: page-data-placeholder
description: Shared page data loading placeholders and their motion behavior.
---

`Frontend/src/components/ui/PageDataPlaceholder.tsx` renders a localized status label and decorative shapes. Callers choose a layout and can override its item count. The placeholder appears after 200 ms unless the caller requests immediate display. Use the same delay for custom initial data-loading states; keep mutation and pagination feedback immediate. The caller removes the placeholder when loading ends.

`page-data-placeholder.css` uses darker fills in the mobile light theme. `src/styles/loading-holder.css` fills avatar, text, media, and map shapes from left to right in 1.1-second cycles on desktop and mobile. The fill runs only when Interface motion is enabled and the system allows motion. Map and media icons stay visible above it.

Hold the `/api/user` response on mobile `/user` to check the users layout in both themes. Verify a static fill with Interface motion off or system reduced motion, then release the response and check that the directory replaces the placeholder.
