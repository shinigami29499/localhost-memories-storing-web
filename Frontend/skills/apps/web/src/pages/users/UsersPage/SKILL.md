---
name: web-users-page
description: Web user directory and administrator controls.
---

The web user directory uses useUsersPage for data, filters, and confirmations. User management and role-change controls require an active administrator. Pending and rejected users are view-only. Sources: Frontend/apps/web/src/pages/users/UsersPage.tsx and Frontend/src/pages/users/useUsersPage.ts.

Search waits 300 ms after typing before loading or filtering the directory.
Exact role or account-status terms select only that role or status within the current tab and filters. Other text matches usernames.

The shared page hook combines fetched users with live SignalR presence. Explicit offline events clear the online indicator immediately; last-seen age remains the fallback.

The directory shows shared `PageDataPlaceholder` avatar and text rows after 200 ms while its initial result is pending. They pulse when Interface motion is enabled and the system allows motion.
