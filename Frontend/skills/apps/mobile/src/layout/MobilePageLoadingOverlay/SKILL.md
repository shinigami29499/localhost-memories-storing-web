---
name: mobile-page-loading-overlay
description: Show mobile startup progress while the router initializes.
---

MobilePageLoadingOverlay.tsx renders a full-viewport startup progress bar with a localized accessible label. The shared startup boundary dismisses it when in-app navigation begins. Between pages, the current page stays visible until the destination module resolves. Page queries and maps show local loading states.
