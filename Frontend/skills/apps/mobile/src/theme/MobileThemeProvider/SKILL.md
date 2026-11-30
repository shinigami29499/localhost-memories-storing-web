---
name: mobile-theme-provider
description: Resolve the mobile theme and keep the page and browser chrome in sync.
---

# Mobile theme

`Frontend/apps/mobile/src/theme/MobileThemeProvider.tsx` resolves the stored light or dark preference, or follows the system scheme. It updates the root theme and the document's `theme-color` from `--mobile-bg` in `mobile-theme.css`. The mobile HTML supplies the light fallback before React loads.

The mobile viewport opts into edge-to-edge rendering. Browsers can use `theme-color` for system chrome they do not let the app draw behind. This does not request fullscreen or hide Android system controls.
