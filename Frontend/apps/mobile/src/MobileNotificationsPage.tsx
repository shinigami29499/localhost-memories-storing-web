import { useViewTransitionState } from "react-router-dom";
import { motion } from "motion/react";
import { Image } from "lucide-react";
import { Button, EntrancePlaceholder } from "@/components/ui";
import { useNotificationBell } from "@/features/notifications/useNotificationBell";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAnimationStore } from "@/store/animationStore";
import { MobilePageLink } from "./layout/mobilePageNavigation";
import "./mobile-notifications.css";

function emphasizeNames(message: string, names: string[]) {
  return message.split(/(\uE000\d+\uE001)/u).map((part, index) => {
    const match = /^\uE000(\d+)\uE001$/u.exec(part);
    return match ? <strong key={index}>{names[Number(match[1])]}</strong> : part;
  });
}

export function MobileNotificationsPage() {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const motionEnabled = useAnimationStore((state) => state.enabled) && !reducedMotion;
  const enteringWithFade = useViewTransitionState("/notifications");
  const animateRows = motionEnabled && !enteringWithFade;
  const { language, t, notifications, unreadCount, describe, markAllRead, openNotification } = useNotificationBell(undefined, false);
  const visible = notifications.filter((notification) => notification.kind === "album");
  const localToday = new Date().toDateString();
  const timeFormat = new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" });
  const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium" });
  const groups = [
    { label: "Today", items: visible.filter(({ createdAt }) => new Date(createdAt).toDateString() === localToday) },
    { label: "Earlier", items: visible.filter(({ createdAt }) => new Date(createdAt).toDateString() !== localToday) },
  ].filter(({ items }) => items.length > 0);

  return (
    <main className="mobile-notifications" id="main-content" tabIndex={-1}>
      <div className="mobile-notifications__content">
      {groups.length === 0 && (
        <p className="mobile-notifications__empty" role="status">
          {t("Notifications will appear here when available.")}
        </p>
      )}
      {groups.map(({ label, items }, index) => (
        <section className="mobile-notifications__group" key={label} aria-labelledby={`notifications-group-${index}`}>
          <div className="mobile-notifications__group-header">
            <h2 id={`notifications-group-${index}`}>{t(label)}</h2>
            {index === 0 && (
              <Button type="button" variant="ghost" disabled={!unreadCount} onClick={markAllRead}>{t("Mark all as read")}</Button>
            )}
          </div>
          <ul className="mobile-notification__list">
            {items.map((notification, rowIndex) => {
              const { names, message } = describe(notification);
              const unread = !notification.readAt;
              const date = new Date(notification.createdAt);
              const timestamp = Number.isNaN(date.valueOf()) ? null : date;
              const listIndex = index === 0 ? rowIndex : groups[0].items.length + rowIndex;
              const entranceDelay = animateRows ? Math.min(listIndex, 6) * .04 : 0;
              return (
                <li key={notification.eventId}>
                  <EntrancePlaceholder show={listIndex > 0} enabled={animateRows} delay={entranceDelay} />
                  <motion.div initial={animateRows ? { opacity: 0 } : false} animate={{ opacity: 1 }}
                    transition={{ duration: animateRows ? .24 : 0, delay: entranceDelay }}>
                  <MobilePageLink to={`/album/${notification.albumId}`}
                    className="mobile-notifications__item" data-unread={unread || undefined}
                    onClick={(event) => {
                      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                        openNotification(event, notification);
                      }
                    }}>
                    <span className="mobile-notifications__item-icon" aria-hidden="true"><Image /></span>
                    <span className="mobile-notifications__item-title">
                      {unread && <span className="mobile-notifications__sr-only">{t("Unread")}. </span>}
                      {t(notification.type === "location-request" ? "Location request" : notification.type === "media-added" ? "New media" : "Album")}
                    </span>
                    <span className="mobile-notifications__message">{emphasizeNames(message, names)}</span>
                    {timestamp && <time dateTime={notification.createdAt}>
                      {label === "Today" ? timeFormat.format(timestamp) : dateFormat.format(timestamp)}
                    </time>}
                  </MobilePageLink>
                  </motion.div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      </div>
    </main>
  );
}
