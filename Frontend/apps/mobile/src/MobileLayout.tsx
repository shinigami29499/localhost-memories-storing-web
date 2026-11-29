import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigation, useNavigationType, useViewTransitionState } from "react-router-dom";
import { Camera } from "@/components/animate-ui/icons/camera";
import { Compass } from "@/components/animate-ui/icons/compass";
import { Activity, ArrowLeft, X } from "lucide-react";
import { motion } from "motion/react";
import { SwappingText } from "@animate-ui/react/primitives/texts/swapping";
import { IconWrapper, useAnimateIconContext, type IconProps } from "@/components/animate-ui/icons/icon";
import { Menu } from "@/components/animate-ui/icons/menu";
import { UserRound } from "@/components/animate-ui/icons/user-round";
import { useLocale } from "@/context/LocaleContext";
import { useLogout } from "@/features/auth/hooks/useLogout";
import { MobilePresenceRuntime } from "./MobilePresenceRuntime";
import { UploadRuntime } from "@/features/uploads/components/UploadRuntime";
import { PageActionBarProvider } from "./layout/MobilePageActionBar";
import { hasMobileBackHistory, isMobileAlbumDetail, isMobileNotifications, isMobileProfile, MobilePageLink, mobileSection, useMobileBack, useOpenMobilePage } from "./layout/mobilePageNavigation";
import { MobileMenuActionButton, MobileMenuActionContext, type MenuAction } from "./layout/MobileMenuAction";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { Button, IconButton } from "@/components/ui";
import { ApprovalNotice } from "@/features/users/components/ApprovalNotice";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useAuthStore } from "@/store/authStore";
import { useAnimationStore } from "@/store/animationStore";
import { MobileNotificationBell } from "./MobileNotificationBell";

const MotionActivity = motion.create(Activity);
const activityPulse = {
  initial: { scaleY: 1 },
  animate: { scaleY: [1, 0.72, 1.08, 1], transition: { duration: 0.44 } },
};

function MobileHeaderTitleText({ text, visible, motionEnabled }: { text: string; visible: boolean; motionEnabled: boolean }) {
  return <motion.span className="mobile-page-title" initial={false}
    animate={{ opacity: visible ? 1 : 0 }}
    transition={{ duration: motionEnabled ? 0.2 : 0, ease: "easeInOut" }}>
    {motionEnabled ? <SwappingText text={visible ? text : ""} stagger={0.025} /> : visible && text}
  </motion.span>;
}

function ActivityPulse({ size, ...props }: IconProps<"default">) {
  const { controls } = useAnimateIconContext();
  return <MotionActivity size={size} variants={activityPulse} initial="initial" animate={controls} {...props} />;
}

function MenuActivityIcon(props: IconProps<"default">) {
  return <IconWrapper icon={ActivityPulse} animateOnHover animateOnTap={false} animateOnView={false} {...props} />;
}

const mobileMenuItems = [
  { id: "home", label: "Home", to: "/", Icon: MenuActivityIcon },
  { id: "album", label: "Album", to: "/album", Icon: Camera },
  { id: "place", label: "Place", to: "/location", Icon: Compass },
  { id: "user", label: "User", to: "/user", Icon: UserRound },
] as const;


type MobileMenuItem = (typeof mobileMenuItems)[number];
type MenuPreview = { id: MobileMenuItem["id"]; dragging?: boolean };
type MenuDrag = {
  pointerId: number;
  startX: number;
  startY: number;
  startIndex: number;
  centers: number[];
  direction: number;
  fromActiveItem: boolean;
};
const menuDragThreshold = 6;

function menuItemForPath(pathname: string) {
  const section = mobileSection(pathname);
  return pathname === "/" ? "home" : section === "gallery" ? "album"
    : section === "location" ? "place" : section === "users" ? "user" : undefined;
}

function titleForPath(pathname: string) {
  if (isMobileNotifications(pathname)) return "Notifications";
  const section = mobileSection(pathname);
  return section === "gallery" ? "Album" : section === "location" ? "Place"
    : section === "users" ? "User" : pathname.startsWith("/setting") ? "Settings"
      : pathname.startsWith("/profile") ? "User profile" : pathname.startsWith("/upload") ? "Upload" : "Home";
}

function notificationIrisBounds(trigger: HTMLButtonElement) {
  const bounds = trigger.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
  return { x, y, radius };
}

function nearestMenuItem(centers: number[], x: number) {
  const index = centers.reduce((nearest, center, candidate) =>
    Math.abs(center - x) < Math.abs(centers[nearest] - x) ? candidate : nearest, 0);
  return mobileMenuItems[index];
}

export function AuthenticatedLayout() {
  const { t } = useLocale();
  const location = useLocation();
  const navigation = useNavigation();
  const navigationType = useNavigationType();
  const pendingPath = navigation.location?.pathname;
  const headerPath = location.pathname;
  const isHome = headerPath === "/";
  const headerSection = mobileSection(headerPath);
  const headerAlbumDetail = isMobileAlbumDetail(headerPath);
  const albumDates = headerPath === "/album" && new URLSearchParams(location.search).has("date");
  const hasBack = headerAlbumDetail || albumDates || (!isHome && !headerSection);
  const notificationsPage = isMobileNotifications(location.pathname);
  const user = useAuthStore((state) => state.user);
  const role = user?.role.toLowerCase() ?? "";
  const roleLabel = role === "superadmin" ? "Super admin" : role.charAt(0).toUpperCase() + role.slice(1);
  const section = mobileSection(location.pathname);
  const albumDetail = isMobileAlbumDetail(location.pathname);
  const hasCommittedBack = albumDetail || albumDates || (location.pathname !== "/" && !section);
  const profilePage = isMobileProfile(location.pathname);
  const expandedMenuAction = albumDetail || profilePage;
  const openPage = useOpenMobilePage();
  const goBack = useMobileBack();
  const logout = useLogout();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const motionEnabled = useAnimationStore((state) => state.enabled) && !reducedMotion;
  const notificationsTransition = useViewTransitionState("/notifications");
  const [iris, setIris] = useState<{ sourceKey: string; x: number; y: number; radius: number; title: string; fromHome: boolean; fromBack: boolean }>();
  const [revealIrisTitle, setRevealIrisTitle] = useState(false);
  const notificationTrigger = useRef<HTMLButtonElement>(null);
  const enteredNotifications = useRef(false);
  const activeIris = motionEnabled && notificationsTransition ? iris : undefined;
  const closingIris = motionEnabled && notificationsTransition && enteredNotifications.current && !notificationsPage;
  useLayoutEffect(() => {
    if (!notificationsTransition) enteredNotifications.current = notificationsPage;
    else if (notificationsPage) enteredNotifications.current = true;
  }, [notificationsPage, notificationsTransition]);
  useLayoutEffect(() => {
    const bell = notificationTrigger.current;
    const bounds = closingIris && bell ? notificationIrisBounds(bell) : activeIris;
    if (!bounds) return;
    const style = document.documentElement.style;
    style.setProperty("--notification-iris-x", `${bounds.x}px`);
    style.setProperty("--notification-iris-y", `${bounds.y}px`);
    style.setProperty("--notification-iris-radius", `${bounds.radius}px`);
    return () => {
      style.removeProperty("--notification-iris-x");
      style.removeProperty("--notification-iris-y");
      style.removeProperty("--notification-iris-radius");
    };
  }, [activeIris, closingIris]);
  useEffect(() => {
    if (iris && iris.sourceKey !== location.key && !notificationsTransition) setIris(undefined);
  }, [iris, location.key, notificationsTransition]);
  useEffect(() => {
    if (!activeIris || !notificationsPage) return;
    const timer = window.setTimeout(() => setRevealIrisTitle(true), 280);
    return () => window.clearTimeout(timer);
  }, [activeIris, notificationsPage]);
  const openNotifications = (event: MouseEvent<HTMLButtonElement>) => {
    const animate = motionEnabled && typeof document.startViewTransition === "function";
    if (animate) {
      setRevealIrisTitle(false);
      setIris({ sourceKey: location.key, ...notificationIrisBounds(event.currentTarget), title: t(titleForPath(location.pathname)),
        fromHome: location.pathname === "/", fromBack: hasCommittedBack });
    }
    openPage("/notifications", undefined, { viewTransition: animate });
  };
  const animateMenu = useAnimationStore((state) => state.iconsEnabled) && motionEnabled;
  const headerTitle = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [menuPreview, setMenuPreview] = useState<MenuPreview>();
  const [menuAction, setMenuAction] = useState<MenuAction | null>(null);
  const menuActionButton = useRef<HTMLButtonElement>(null);
  const menuActionContext = useMemo(() => ({ buttonRef: menuActionButton, setAction: setMenuAction }), []);
  const menuDrag = useRef<MenuDrag | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasInNotifications = useRef(false);
  useLayoutEffect(() => {
    if (notificationsPage && !wasInNotifications.current) {
      headerTitle.current?.focus({ preventScroll: true });
    } else if (wasInNotifications.current && !notificationsPage && navigationType === "POP") {
      notificationTrigger.current?.focus({ preventScroll: true });
    }
    wasInNotifications.current = notificationsPage;
  }, [navigationType, notificationsPage]);
  useEffect(() => { if (open && !dialog.current?.open) dialog.current?.showModal(); }, [open]);
  useEffect(() => { if (dialog.current?.open) dialog.current.close(); }, [location.key]);
  useLayoutEffect(() => {
    menuDrag.current = null;
    setMenuPreview(undefined);
  }, [location.key]);
  useEffect(() => {
    const viewport = window.visualViewport;
    let baseline = viewport?.height ?? window.innerHeight;
    const update = () => {
      const active = document.activeElement;
      const editing = active instanceof HTMLElement && active.matches('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]');
      const height = viewport?.height ?? window.innerHeight;
      if (!editing) baseline = height;
      document.documentElement.classList.toggle("mobile-keyboard-open", editing && baseline - height > 150);
    };
    let focusTimer: number | undefined;
    const onFocus = () => {
      window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(update, 100);
    };
    window.addEventListener("resize", update);
    viewport?.addEventListener("resize", update);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocus);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("resize", update);
      viewport?.removeEventListener("resize", update);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocus);
      document.documentElement.classList.remove("mobile-keyboard-open");
    };
  }, []);
  const activeMenuItem = menuItemForPath(location.pathname);
  const highlightedMenuItem = pendingPath ? menuItemForPath(pendingPath) : menuPreview?.id ?? activeMenuItem;

  const startMenuDrag = (event: PointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (expandedMenuAction) return;
    const startIndex = mobileMenuItems.findIndex(({ id }) => id === activeMenuItem);
    if (startIndex === -1) return;
    const fromActiveItem = event.target instanceof Element &&
      Boolean(event.target.closest('[aria-current="page"]'));
    const navStyle = getComputedStyle(event.currentTarget);
    const direction = navStyle.direction === "rtl" ? -1 : 1;
    const centers = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-menu-item]"), (item) => {
      const bounds = item.getBoundingClientRect();
      return bounds.left + bounds.width / 2;
    });
    menuDrag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startIndex,
      centers,
      direction,
      fromActiveItem,
    };
  };

  const clearMenuDrag = (event: PointerEvent<HTMLElement>) => {
    if (menuDrag.current?.pointerId !== event.pointerId) return;
    menuDrag.current = null;
    setMenuPreview(activeMenuItem ? { id: activeMenuItem } : undefined);
  };

  const moveMenuDrag = (event: PointerEvent<HTMLElement>) => {
    const drag = menuDrag.current;
    if (drag?.pointerId !== event.pointerId) return;
    const nav = event.currentTarget;
    const deltaX = event.clientX - drag.startX;
    if (!nav.hasPointerCapture(event.pointerId)) {
      const deltaY = event.clientY - drag.startY;
      if (!drag.fromActiveItem && Math.abs(deltaY) >= menuDragThreshold && Math.abs(deltaY) >= Math.abs(deltaX)) {
        clearMenuDrag(event);
        return;
      }
      if (Math.abs(deltaX) < menuDragThreshold) return;
      nav.setPointerCapture(event.pointerId);
    }
    let index: number;
    if (drag.fromActiveItem) {
      index = drag.centers.reduce((nearest, center, candidate) =>
        Math.abs(center - event.clientX) < Math.abs(drag.centers[nearest] - event.clientX) ? candidate : nearest, 0);
    } else {
      index = Math.max(0, Math.min(mobileMenuItems.length - 1,
        drag.startIndex + Math.sign(deltaX * drag.direction)));
    }
    setMenuPreview({ id: mobileMenuItems[index].id, dragging: true });
  };

  const endMenuDrag = (event: PointerEvent<HTMLElement>) => {
    const drag = menuDrag.current;
    if (drag?.pointerId !== event.pointerId) return;
    let destination: MobileMenuItem | undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      const deltaX = event.clientX - drag.startX;
      const bounds = event.currentTarget.getBoundingClientRect();
      const insideNavigation = event.clientX >= bounds.left && event.clientX <= bounds.right
        && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      if (insideNavigation && drag.fromActiveItem) {
        destination = nearestMenuItem(drag.centers, event.clientX);
      } else if (insideNavigation && !drag.fromActiveItem && Math.abs(deltaX) >= menuDragThreshold) {
        const index = Math.max(0, Math.min(mobileMenuItems.length - 1,
          drag.startIndex + Math.sign(deltaX * drag.direction)));
        destination = mobileMenuItems[index];
      }
    }
    if (!destination || destination.id === activeMenuItem) {
      clearMenuDrag(event);
      return;
    }
    menuDrag.current = null;
    setMenuPreview({ id: destination.id });
    openPage(destination.to);
  };

  const irisTitle = notificationsPage && !revealIrisTitle ? activeIris : undefined;
  const showHomeIdentity = irisTitle?.fromHome ?? isHome;
  const showBack = irisTitle?.fromBack ?? hasBack;
  const titleText = irisTitle?.title ?? t(titleForPath(headerPath));
  return <div className="app-shell mobile-shell" data-expanded-menu-action={expandedMenuAction || undefined}
    data-album-dates={albumDates || undefined}
    data-album-detail={albumDetail || undefined}
    data-notifications={notificationsPage || undefined} data-notification-handoff={notificationsTransition || undefined}
    data-notification-iris={closingIris ? "closing" : activeIris ? "opening" : undefined}>
    <a className="skip-link" href="#main-content">{t("Skip to content")}</a>
    <MobilePresenceRuntime /><UploadRuntime />
    <div className="app-shell__main">
      {!notificationsPage && <ApprovalNotice />}
      <header className="mobile-header mobile-shell-header" data-home={isHome} data-back={showBack}
        data-album-detail={headerAlbumDetail || undefined}>
        <div className="mobile-shell-header__identity">
          <div className="mobile-shell-header__title-position">
            <div className="mobile-shell-header__leading">
              {user && <UserAvatar user={user} className="mobile-shell-header__avatar user-avatar--bordered" />}
              <IconButton className="mobile-flat-icon-button mobile-header-back mobile-shell-header__back"
                aria-label={t("Back")} disabled={!hasMobileBackHistory() && !albumDates} inert={!showBack}
                onClick={() => albumDates && !hasMobileBackHistory() ? openPage("/album") : goBack()}>
                <ArrowLeft />
              </IconButton>
            </div>
            <div className="mobile-shell-header__labels" data-home-identity={showHomeIdentity || undefined}>
              <span ref={headerTitle} role={isHome || headerAlbumDetail ? undefined : "heading"} aria-level={isHome || headerAlbumDetail ? undefined : 1}
                aria-label={notificationsPage ? t("Notifications") : undefined}
                aria-hidden={isHome || undefined}
                tabIndex={notificationsPage ? -1 : undefined}
                className="mobile-header__title">
                <MobileHeaderTitleText text={titleText} visible={!showHomeIdentity} motionEnabled={motionEnabled} />
              </span>
              {user && <span className="mobile-shell-header__username">{user.username}</span>}
              {roleLabel && <>
                {!showHomeIdentity && <span className="mobile-shell-header__dot" aria-hidden="true">·</span>}
                <motion.span className="mobile-shell-header__role" layout={motionEnabled ? "position" : false}
                  transition={{ layout: { duration: 0.2, ease: "easeInOut" } }}>
                  {t(roleLabel)}
                </motion.span>
              </>}
            </div>
          </div>
        </div>
        <div id="page-header-actions" />
        <div className="mobile-shell-header__actions">
          {!notificationsPage && <MobileNotificationBell ref={notificationTrigger} onOpen={openNotifications} />}
          <IconButton ref={trigger} className="mobile-flat-icon-button" aria-label={t("More")}
            aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
            <Menu animate={animateMenu && open} aria-hidden="true" />
          </IconButton>
        </div>
      </header>
      {notificationsPage ? <Outlet /> : <div className="mobile-page-body">
        <div className="mobile-page-route">
          <PageActionBarProvider><div id="main-content" tabIndex={-1} className="app-shell__content">
            <MobileMenuActionContext.Provider value={menuActionContext}><Outlet /></MobileMenuActionContext.Provider>
          </div></PageActionBarProvider>
        </div>
      </div>}
    </div>
    {!notificationsPage && <div className="mobile-bottom-slot">
    <nav className="mobile-menu-bar" aria-label={t("Main navigation")} data-item={highlightedMenuItem}
      inert={expandedMenuAction || albumDates || undefined} aria-hidden={expandedMenuAction || albumDates || undefined}
      data-dragging={menuPreview?.dragging ? "" : undefined}
      onPointerDown={startMenuDrag} onPointerMove={moveMenuDrag} onPointerUp={endMenuDrag} onPointerCancel={clearMenuDrag}
      onPointerLeave={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) clearMenuDrag(event);
      }}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget) clearMenuDrag(event);
      }}>
      <span className="mobile-menu-bar__indicator" aria-hidden="true" />
      {mobileMenuItems.map(({ id, label, to, Icon }) => (
        <MobilePageLink key={id} to={to} data-menu-item={id} data-highlighted={id === highlightedMenuItem || undefined}
          aria-current={id === activeMenuItem ? "page" : undefined} draggable={activeMenuItem ? false : undefined}>
          <Icon aria-hidden="true" /><span>{t(label)}</span>
        </MobilePageLink>
      ))}
    </nav>
    {!albumDetail && <MobileMenuActionButton ref={menuActionButton} label={profilePage ? t("Save avatar") : menuAction?.label ?? t("Add")}
      onClick={menuAction?.onClick} busy={menuAction?.busy} albumPosition={menuAction?.albumPosition}
      expanded={expandedMenuAction} textOnly={profilePage} />}
    </div>}
    <dialog ref={dialog} className="mobile-more" aria-label={t("More")} closedby="any"
      onClick={(event) => {
        const sheet = event.currentTarget;
        // Older browsers retarget backdrop clicks to the dialog without dismissing it.
        if ("closedBy" in HTMLDialogElement.prototype || event.target !== sheet) return;
        const { left, right, top, bottom } = sheet.getBoundingClientRect();
        if (event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom) sheet.close();
      }}
      onClose={() => { setOpen(false); trigger.current?.focus(); }}>
      <nav aria-label={t("More")}>
        <NavLink to="/profile" onClick={(event) => openPage("/profile", event, { beforeNavigate: () => dialog.current?.close() })}>{t("User profile")}</NavLink>
        <NavLink to="/upload" onClick={(event) => openPage("/upload", event, { beforeNavigate: () => dialog.current?.close() })}>{t("Upload")}</NavLink>
        <NavLink to="/setting" onClick={(event) => openPage("/setting", event, { beforeNavigate: () => dialog.current?.close() })}>{t("Settings")}</NavLink>
      </nav>
      <Button variant="danger" className="mobile-more__logout" type="button" onClick={() => { dialog.current?.close(); void logout(); }}>
        <X size={20} aria-hidden="true" />
        {t("Log out")}
      </Button>
    </dialog>
  </div>;
}
