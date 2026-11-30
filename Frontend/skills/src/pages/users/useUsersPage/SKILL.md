---
name: users-page-controller
description: Shared user directory data, filtering, and administration.
---

`Frontend/src/pages/users/useUsersPage.ts` supplies the web and mobile directories. Desktop search waits for the shared search debounce before selecting and filtering the user list. Mobile supplies its already-debounced search from `MobileUsersPage`. Role, status, and date filters operate on the fetched list, while unfiltered desktop views use paginated data. The list query forwards its cancellation signal to `userService`. Admin actions invalidate user queries, and presence updates augment the displayed users.

Search matches complete role and account-status labels, case-insensitively, including localized labels and supported English aliases. Such a match selects only that role or status, intersected with existing directory and date filters; other text searches usernames by substring. Existing visibility rules still apply.

Active users remain online for five minutes after their most recent heartbeat, unless an explicit offline event applies. The directory schedules an update at the next expiry.
