---
name: mobile-notification-bell
description: "Notification inbox trigger and unread indicator in the authenticated mobile header."
---

`apps/mobile/src/MobileNotificationBell.tsx` appears in the authenticated header outside the inbox. It uses `src/features/notifications/useNotificationBell.ts` for the signed-in account's unread count. `MobileLayout` opens `/notifications` through mobile page navigation. The 880 ms iris always starts at the center of the bell, regardless of activation point. Interface motion, reduced-motion preferences, and View Transition support control playback. Returning through history restores focus to the bell.

The bell shows a small dot when the account has unread notifications. Its accessible label announces unread items without displaying a count. Marking all items as read clears the dot.
