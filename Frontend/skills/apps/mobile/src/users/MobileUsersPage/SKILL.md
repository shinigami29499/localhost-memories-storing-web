---
name: mobile-mobileuserspage
description: Mobile user directory and administration.
---

MobileUsersPage.tsx uses shared pages/users/useUsersPage.ts and the search in layout/MobileSearchLayout.tsx. Search input changes, including deletion and clearing, are debounced 300 ms; fewer than three characters clear the applied search after the debounce. Rejected accounts are excluded from the mobile directory and search results. Admin actions use confirmation and refresh user queries.
Exact role or account-status search terms select only that role or status; other text matches usernames.

Two pill rows above the results use the same `MobileFilterPill` as the Album year picker, including label size, capsule sizing, and 48 px hit targets. Users keeps a semibold selected state. The Role row starts at the same offset below the header and uses the same page gutter as the year row. Status capsules sit 12 px below Role capsules without overlapping touch targets. The first row selects All, Super admin, Admin, or User. The second selects All, Paused, or Pending. Each row selects one option, starts at All, and scrolls horizontally if needed. All clears only that row. The shared hook combines both selections with the debounced search.

The directory uses the compact shell-header search shared with Saved Places and Albums. The directory has no top fade overlay, so the first row remains fully visible. Its bottom fade and navigation clearance remain unchanged.
The first directory row starts 18 px below the Status capsules, matching the gap between Album year capsules and the preview. Its avatar button starts 4 px inside the row. The row stays fully inside the scroll viewport so its top curve is not clipped.

Directory rows show the avatar and recent presence beside the username. The second line shows the join date when available, followed by the role. It appends the localized Paused or Pending label after a centered dot for `disabled` or `pending_approval` accounts. Active accounts end with the role. Selecting an avatar or username opens a profile sheet. Its hero shows the avatar, username, role, and all permitted icon-only administration actions. The lower area is empty. The sheet slides from the bottom when motion is enabled and closes immediately when motion is reduced or disabled.
Join dates use two digits each for the month and day in the current language's date order.
The green dot and last-active timer align at the avatar button's lower trailing edge. The timer uses single-line, 0.6875rem text.
The green dot updates from SignalR heartbeat and offline events while the directory is open. Active users with a recent last-seen value keep the existing fallback when no explicit offline event applies.
Directory rows match the white mobile navigation surface in light mode and keep their off-white fill in dark mode. Text and focus outlines remain dark in both themes. The page and profile sheet still follow the active theme.
Paused uses a dark red label and a black pause icon. Pending uses a dark amber label and a black clock icon. Each icon sits on a tinted circle inset 2px from the directory avatar edge, exposing the original avatar around it. Hovering over the pending avatar animates the clock hand for one turn. Disabled interface motion and reduced motion keep it static. The status text carries the same meaning for screen readers.
Profile actions use a check for approval, a pause icon for pausing, and a play icon for resuming. Pending users show a reject X instead of delete; rejection preserves the account and allows a later approval request. Admins manage users; super admins also manage admins and can change roles. Neither can manage a super admin or their own account. Actions open confirmation within the profile sheet. SuperAdmin roles display as “Super admin” in English.
Delete and Reject use a lightly tinted surface with a danger-colored icon at rest, a coral fill on hover, and a solid danger fill while pressed. The profile close button keeps its resting colors on hover and while pressed.
The Delete and Reject buttons transition their background and icon colors over 320 ms. Reduced motion and disabled app animations apply the colors immediately.
Profile action buttons use the shared IconButton button size: 40px visual circles with 20px icons and 48px hit targets.
The search field uses soft exterior shadows at rest and inset shadows when focused. A clear button appears inside the field when it contains text. Mobile Users does not offer a joined-date filter.

## Directory transitions

`MobileUsersPage.tsx` renders the ordered results from `useUsersPage.ts`. Its row and avatar styles live in `mobile-users.css` beside the component.

- The initial request shows the shared `PageDataPlaceholder` with the users layout after 200 ms. Avatar and text shapes have a darker fill in the mobile light theme. They pulse when Interface motion is enabled and the system allows motion. Search stays available. Once results appear, rows fade in with a short, capped stagger. Rows after the first keep a skeleton behind them until their entrance completes. Returning to `/user` replays the entrance when the directory rows render.
- When search or a pill selection changes, the previous results fade out together. The latest results then fade in row by row with a capped stagger. The exiting results are not interactive. Empty states follow the same handoff.
- Rapid filter changes replace pending results with the latest selection. Background user and presence updates do not restart the filter transition.
- Disabled interface motion and reduced motion apply the results immediately.

To check the transitions, filter `[A, B, C, D]` to `[B, D]`. All previous rows fade out first, then B and D fade in sequentially. Clear or rapidly change the filter, and repeat with motion disabled.
