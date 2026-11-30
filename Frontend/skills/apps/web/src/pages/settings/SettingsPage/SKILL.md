---
name: web-settings-page
description: Web preferences and the development UI preload switch.
---

The Settings page at /setting displays the UI preload switch only for active superadmins in ordinary browser tabs. The local preference applies on reload. Other roles and standalone PWA launches use the default preloader.

Interface motion defaults on unless the user has saved it off. The `shinigacim.animations-enabled` preference controls optional motion, while reduced-motion settings remain respected.
