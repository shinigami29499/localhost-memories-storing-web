---
name: mobile-header-search
description: Shared expanding header search for mobile Albums, Saved Places, and Users.
---

`apps/mobile/src/layout/MobileHeaderSearch.tsx` portals a circular Search button into the shell immediately before Notifications. Opening it focuses an inline field that expands left over the header identity without shifting Notifications or More. Its localized placeholder and input text use the same 14px size. Interface motion off or reduced motion skips expansion motion.

The Close/Clear icon stays anchored to the pill's end with equal top, bottom, and end insets. It stays hidden while the pill is too narrow. The shell identity stays out of view while search is open and returns after the pill collapses.

The caller supplies the localized accessible name, controlled query and optional related results. Focus leaving the search scope clears the query and collapses the field. Escape and the empty-field Close action also return focus to Search. Clear search keeps the field open. Callers own filtering and result selection.

The focus border appears after expansion reaches full width. It becomes transparent immediately when closing, before the width collapse. With motion disabled, the focused border appears immediately.
