---
name: mobile-notifications-page
description: "Full-screen mobile inbox for account-scoped album activity."
---

`apps/mobile/src/MobileNotificationsPage.tsx` renders the authenticated `/notifications` route. The inbox and bell read account-scoped album activity, including additions by other users, and ignore legacy transfer activity. The inbox sorts newest first, groups items by local Today or Earlier, and formats timestamps in the selected language.

Rows fade in with the Users list timing, continuing the stagger across date headings. Rows after the first visible item have a decorative skeleton until their fade completes. Unread rows have an accessible unread label. Mark all as read updates album notifications for the account. Opening a row marks it read and opens its album. The shell provides the title, Back, and More. Notification preferences live in Settings.

On entry through a page fade, the header and rows are visible in the incoming capture without a separate stagger. Direct visits retain row entrance motion.

The inbox uses the same page and header control fills as the secondary-screen palette. Unread and status accents retain their semantic colors.

Rows distinguish album creation and sharing, new media, and owner-targeted location requests. Media additions link directly to the affected album and never notify the uploader.
