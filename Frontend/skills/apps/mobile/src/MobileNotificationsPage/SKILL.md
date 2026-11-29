---
name: mobile-notifications-page
description: "Full-screen mobile inbox for account-scoped album and upload activity."
---

`apps/mobile/src/MobileNotificationsPage.tsx` renders the authenticated `/notifications` route. It reads saved album and upload activity through `useNotificationBell`, which scopes items by account and sorts newest first. All, Albums, and Uploads filter the list. The inbox groups items by local Today or Earlier and formats timestamps in the selected language.

Rows fade in with the Users list timing, continuing the stagger across date headings. Rows after the first visible item have a decorative skeleton until their fade completes; the index continues across groups. The category buttons use three equal columns, 3 px vertical padding, and a 38 px minimum visual height with 44 px hit targets. Idle unselected buttons have no visible border. Hover uses half the selected border opacity. Pressed and selected buttons use the full border. They share the album detail media-pill style and keep `aria-pressed` in sync with the filter. Unread rows have an indicator and an accessible unread label. Mark all as read updates both stores for the account, even when a filter is active. Opening a row marks that item read and opens its album or the album list. The shell provides the page title, Back, and standard More menu. Notification preferences are available in general Settings.

The mobile accessibility browser spec covers grouping, filtering, read state, account isolation, narrow layout, return navigation, and frame-by-frame iris growth with stable header bounds.
