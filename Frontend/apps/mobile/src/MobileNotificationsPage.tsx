import { useState } from "react";
import { useViewTransitionState } from "react-router-dom";
import { motion } from "motion/react";
import { Image, LayoutGrid, Upload } from "lucide-react";
import { ImageIcon } from "@/components/animate-ui/icons/image";
import { VideoIcon } from "@/components/animate-ui/icons/video";
import { Button, EntrancePlaceholder } from "@/components/ui";
import { useNotificationBell } from "@/features/notifications/useNotificationBell";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAnimationStore } from "@/store/animationStore";
import { MobilePageLink, useOpenMobilePage } from "./layout/mobilePageNavigation";
import "./mobile-notifications.css";

const filters = [
  { id: "all", label: "All", Icon: LayoutGrid },
  { id: "album", label: "Albums", Icon: ImageIcon },
  { id: "upload", label: "Uploads", Icon: VideoIcon },
] as const;

function emphasizeNames(message: string, names: string[]) {
  return message.split(/(\uE000\d+\uE001)/u).map((part, index) => {
    const match = /^\uE000(\d+)\uE001$/u.exec(part);
    return match ? <strong key={index}>{names[Number(match[1])]}</strong> : part;
  });
}

export function MobileNotificationsPage() {
  const openPage = useOpenMobilePage();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const animateRows = useAnimationStore((state) => state.enabled) && !reducedMotion;
  const irisEntering = useViewTransitionState("/notifications");
  const { language, t, notifications, unreadCount, describe, markAllRead, openNotification } = useNotificationBell(() => openPage("/album"));
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const visible = notifications.filter(({ kind }) => filter === "all" || kind === filter);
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
      <div className="mobile-notifications__filters" role="group" aria-label={t("Filter notifications")}>
        {filters.map(({ id, label, Icon }) => (
          <Button key={id} type="button" variant="ghost" className="mobile-media-pill"
            aria-pressed={filter === id} onClick={() => setFilter(id)}>
            <Icon aria-hidden="true" />{t(label)}
          </Button>
        ))}
      </div>
      {groups.length === 0 && (
        <p className="mobile-notifications__empty" role="status">
          {t(filter === "all" ? "Notifications will appear here when available." : "No notifications in this category.")}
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
              const album = notification.kind === "album";
              const unread = !notification.readAt;
              const Icon = album ? Image : Upload;
              const date = new Date(notification.createdAt);
              const timestamp = Number.isNaN(date.valueOf()) ? null : date;
              const listIndex = index === 0 ? rowIndex : groups[0].items.length + rowIndex;
              const entranceDelay = animateRows ? (irisEntering ? .22 : 0) + Math.min(listIndex, 6) * .04 : 0;
              return (
                <li key={album ? `album:${notification.eventId}` : notification.id}>
                  <EntrancePlaceholder show={listIndex > 0} enabled={animateRows} delay={entranceDelay} />
                  <motion.div initial={animateRows ? { opacity: 0 } : false} animate={{ opacity: 1 }}
                    transition={{ duration: animateRows ? .24 : 0, delay: entranceDelay }}>
                  <MobilePageLink to={album ? `/album/${notification.albumId}` : "/album"}
                    className="mobile-notifications__item" data-unread={unread || undefined}
                    onClick={(event) => {
                      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                        openNotification(event, notification);
                      }
                    }}>
                    <span className="mobile-notifications__item-icon" aria-hidden="true"><Icon /></span>
                    <span className="mobile-notifications__item-title">
                      {unread && <span className="mobile-notifications__sr-only">{t("Unread")}. </span>}
                      {t(album ? "Public album" : "Upload activity")}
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
