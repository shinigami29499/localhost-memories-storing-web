import type { MouseEventHandler, Ref } from "react";
import { AnimateIcon } from "@/components/animate-ui/icons/icon";
import { Bell } from "@/components/animate-ui/icons/bell";
import { IconButton } from "@/components/ui";
import { useNotificationBell } from "@/features/notifications/useNotificationBell";
import { useOpenMobilePage } from "./layout/mobilePageNavigation";
import "./mobile-notifications.css";

export function MobileNotificationBell({ ref, onOpen }: { ref?: Ref<HTMLButtonElement>; onOpen?: MouseEventHandler<HTMLButtonElement> }) {
  const openPage = useOpenMobilePage();
  const { t, unreadCount } = useNotificationBell();
  const label = t(unreadCount > 0 ? "Notifications, unread items" : "Notifications");

  return (
    <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
      <IconButton
        ref={ref}
        className="mobile-flat-icon-button mobile-notification__trigger"
        aria-label={label}
        onClick={onOpen ?? (() => openPage("/notifications"))}
      >
        <Bell fill="currentColor" aria-hidden="true" />
        {unreadCount > 0 && <span className="mobile-notification__unread-dot" aria-hidden="true" />}
      </IconButton>
    </AnimateIcon>
  );
}
