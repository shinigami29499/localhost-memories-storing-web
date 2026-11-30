---
name: mobile-app
description: "Mobile routing and runtime."
---

# Mobile routing and runtime

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

App.tsx provides locale, query, motion, toast and routing. Protected routes require an access token; trash requires admin or superadmin. Android Back calls `useMobileBack` on every route. It dismisses an open immersive viewer first and otherwise moves back one app history entry when available. Legacy paths redirect to current routes. Queries retry once except status 0; stale time is 15 seconds and focus refetch is disabled.

The entry point prepares UI resources and registered modules before the router starts. Android bundles the built assets. On first preparation, Open app starts Home for a signed-in session and posts a welcome toast. Signed-out visitors open Sign in. The prepared initial route skips the startup overlay. Between pages, the current screen stays visible while the destination module loads. API queries start on mount and render local placeholders.

The User directory uses `/user`, `/user/pending`, and `/user/blocked`. Legacy `/users` paths and `/admin/users` replace the current history entry and preserve query strings, fragments, and navigation state.

The gallery layout route loads the album list module so dated detail entries can rebuild their backdrop after reload or re-entry.

The Place and User routes share `layout/MobileSearchLayout.tsx`, preserving one search control during navigation. The shared layout hides the control on map and history routes.
