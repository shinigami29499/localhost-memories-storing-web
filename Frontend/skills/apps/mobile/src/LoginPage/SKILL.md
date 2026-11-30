---
name: mobile-loginpage
description: "Mobile sign-in."
---

# Mobile sign-in

Sources below are relative to `Frontend/apps/mobile/src/` unless marked shared, which is relative to `Frontend/src/`.

MobileLoginPage.tsx sends trimmed username and password through the shared auth service. Success stores the session and navigates home with login toast state. Failure displays a toast and clears busy state. Entry consumes any pending logout toast.

While sign-in is in flight, the page rejects repeated submissions and shows immediate button feedback. Failure clears the pending state so users can retry.

`mobile-auth.css` fills the viewport with the mobile background. Top and bottom safe-area insets add to the normal sign-in padding so content stays clear of system bars.
