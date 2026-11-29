---
name: mobile-profilepage
description: "Mobile profile and avatar."
---

# Mobile profile and avatar

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

MobileProfilePage.tsx uses the shared `features/users/hooks/useProfileData.ts` hook for the signed-in user and their album, image, and video counts. The account overview comes first, followed by the inline avatar editor. Counts reserve a line while loading independently. Failed counts show an unavailable value and a status message. Pending avatar tiles match the loaded grid's spacing. A profile failure offers retry.

`MobileAvatarPicker.tsx` uses the shared `features/users/hooks/useAvatarPicker.ts` hook. Seven generated avatars keep fixed grid slots. The first slot shows the saved avatar when it is outside those seven, or the set's eighth option otherwise. Profile opens on the saved avatar's set when its seed identifies a set, or on the first set otherwise. The saved avatar starts checked in its slot. Use the numbered pager, chevrons, or a horizontal touch swipe over the avatar grid to browse the 100 sets. Vertical touch gestures scroll the page. Draft selection persists while browsing.

The shell uses the shared `mobile-menu-action` View Transition to expand the center circle into a text-only Save avatar action. Returning to a menu uses the reverse transition when supported by the navigation and motion preferences. The picker enables Save avatar when the selection differs from the saved avatar. The account overview reflects only the saved avatar. Saving locks the controls. The pager stays visible at its normal opacity while it is inert. On success, the session and profile cache update and the picker shows the saved avatar in its original set and slot. A failed save keeps the draft available for retry.
