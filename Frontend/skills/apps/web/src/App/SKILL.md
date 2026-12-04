---
name: web-app
description: Browser routing, UI resource loading, and startup.
---

The web entry point starts the router immediately and prepares public UI resources in the background. Startup preserves the current URL. The shell highlights the pending route and keeps the current page visible while the destination module loads. Component progress is shown during startup only. Page queries render their own loading placeholders. See the shared `ui-resources` skill for cache and cancellation rules.
