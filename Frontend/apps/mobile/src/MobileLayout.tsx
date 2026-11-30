import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { matchPath, NavLink, Outlet, useLocation, useNavigation, useNavigationType, useViewTransitionState } from "react-router-dom";
import { Camera } from "@/components/animate-ui/icons/camera";
import { Compass } from "@/components/animate-ui/icons/compass";
import { Activity, ArrowLeft, X } from "lucide-react";
import { motion } from "motion/react";
import { IconWrapper, useAnimateIconContext, type IconProps } from "@/components/animate-ui/icons/icon";
import { Menu } from "@/components/animate-ui/icons/menu";
import { UserRound } from "@/components/animate-ui/icons/user-round";
import { useLocale } from "@/context/LocaleContext";
import { useLogout } from "@/features/auth/hooks/useLogout";
import { MobilePresenceRuntime } from "./MobilePresenceRuntime";
import { UploadRuntime } from "@/features/uploads/components/UploadRuntime";
import { PageActionBarProvider } from "./layout/MobilePageActionBar";
import { hasMobileBackHistory, hidesMobileBottomControls, isMobileAlbumDetail, isMobileNotifications, isMobileProfile, MobilePageLink, mobileSection, useMobileBack, useMobilePageFade, useOpenMobilePage, type MobileAlbumCreateEntry } from "./layout/mobilePageNavigation";
import { MobileMenuActionButton, MobileMenuActionContext, type DetailMenuAction, type MenuAction } from "./layout/MobileMenuAction";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { Button, IconButton } from "@/components/ui";
import { ApprovalNotice } from "@/features/users/components/ApprovalNotice";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useAuthStore } from "@/store/authStore";
import { useAnimationStore } from "@/store/animationStore";
import { MobileNotificationBell } from "./MobileNotificationBell";
import { useAlbum } from "@/features/albums/hooks/useAlbums";
import { AlbumLocationPin } from "@/features/albums/components/AlbumLocationPin";
import { formatMobileAlbumDateTitle, MobileAlbumDateTitleContext } from "./gallery/MobileGalleryLayout";

const MotionActivity = motion.create(Activity);
const activityPulse = {
  initial: { scaleY: 1 },
  animate: { scaleY: [1, 0.72, 1.08, 1], transition: { duration: 0.44 } },
};
const headerTextDuration = 0.25;
const headerTextEase = [0.4, 0, 0.2, 1] as const;

function MobileHeaderTitleText({ text, motionEnabled, date }: {
  text: string; motionEnabled: boolean; date?: string;
}) {
  return <span className="mobile-page-title">
    {motionEnabled ? <HeaderSwappingText text={text} date={date} /> : text}
  </span>;
}

type TextSwap = { id: number; from: string[]; to: string[]; widths: { from: number[]; to: number[] } | null; dateDirection: number; stagger: number };

function measureCharacters(element: HTMLElement, characters: string[]) {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;display:inline-block;white-space:pre;pointer-events:none";
  const glyphs = characters.map((character) => {
    const glyph = document.createElement("span");
    glyph.style.display = "inline-block";
    glyph.textContent = character;
    probe.append(glyph);
    return glyph;
  });
  element.append(probe);
  const widths = glyphs.map((glyph) => glyph.getBoundingClientRect().width);
  probe.remove();
  return widths;
}

function HeaderSwappingText({ text, date }: { text: string; date?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previousDate = useRef(date);
  const characters = useMemo(() => Array.from(text), [text]);
  const [swap, setSwap] = useState<TextSwap>(() => ({ id: 0, from: characters, to: characters, widths: null, dateDirection: 0, stagger: 0.04 }));
  useLayoutEffect(() => {
    const stagger = Boolean(date) === Boolean(previousDate.current) ? 0.04 : 0.012;
    const dateDirection = date && previousDate.current && date !== previousDate.current
      ? date > previousDate.current ? 1 : -1 : 0;
    previousDate.current = date;
    setSwap((current) => {
      if (current.to.join("") === characters.join("")) return current;
      const element = ref.current;
      const from = dateDirection && element ? measureCharacters(element, current.to) : null;
      const to = dateDirection && element ? measureCharacters(element, characters) : null;
      return { id: current.id + 1, from: current.to, to: characters, widths: from && to ? { from, to } : null, dateDirection, stagger };
    });
  }, [characters, date]);

  const slots = Math.max(swap.from.length, swap.to.length);
  const changes = Array.from({ length: slots }, (_, index) => (swap.from[index] ?? "") !== (swap.to[index] ?? ""));
  const swapping = changes.filter(Boolean).length;
  // Width animations can finish instantly when letters are equally wide, so settle on the full timeline.
  useEffect(() => {
    if (swap.id === 0 || swapping === 0) return;
    const id = swap.id;
    const timer = window.setTimeout(
      () => setSwap((current) => current.id === id ? { ...current, from: current.to, widths: null } : current),
      (swap.dateDirection ? (swapping - 1) * swap.stagger + 0.2
        : headerTextDuration * (swap.from.length > 0 ? 1.5 : 1)) * 1000 + 60,
    );
    return () => window.clearTimeout(timer);
  }, [swap.id, swap.dateDirection, swap.stagger, swapping]);
  let order = 0;

  if (!swap.dateDirection || swapping === 0) {
    const changing = swapping > 0;
    return <span ref={ref} data-slot="swapping-text" style={{ display: "inline-block", whiteSpace: "pre" }}>
      <span aria-hidden="true" style={{ display: "inline-grid", overflow: "hidden" }}>
        {changing && swap.from.length > 0 && <motion.span key={`out-${swap.id}`} data-slot="swapping-text-out"
          style={{ gridArea: "1 / 1" }} initial={{ opacity: 1 }} animate={{ opacity: 0 }}
          transition={{ duration: headerTextDuration, ease: headerTextEase }}>{swap.from.join("")}</motion.span>}
        <motion.span key={`in-${swap.id}`} data-slot={changing ? "swapping-text-in" : undefined}
          data-header-title-character={changing ? "" : undefined} style={{ gridArea: "1 / 1" }}
          initial={changing ? { opacity: 0 } : false} animate={{ opacity: 1 }}
          transition={{ duration: headerTextDuration, delay: swap.from.length > 0 ? headerTextDuration / 2 : 0, ease: headerTextEase }}>{swap.to.join("")}</motion.span>
      </span>
      <span className="sr-only">{text}</span>
    </span>;
  }

  // Date changes keep the existing per-character rolling and width transitions.
  return <span ref={ref} data-slot="swapping-text" style={{ display: "inline-block", whiteSpace: "pre" }}>
    <span aria-hidden="true" style={{ display: "inline-flex" }}>
      {Array.from({ length: slots }, (_, index) => {
        const from = swap.from[index] ?? "";
        const to = swap.to[index] ?? "";
        if (swap.id === 0 || !changes[index]) {
          return to ? <span key={`${swap.id}-${index}`} style={{ display: "inline-block" }}>{to}</span> : null;
        }
        const timing = { duration: 0.2, ease: [0.4, 0, 0.2, 1] as const, delay: order++ * swap.stagger };
        const widths = swap.widths;
        if (swap.dateDirection && /^\d$/.test(from) && /^\d$/.test(to)) {
          const direction = swap.dateDirection;
          return <span key={`${swap.id}-${index}`} data-date-roller=""
            style={{ position: "relative", display: "inline-block", overflow: "hidden", verticalAlign: "bottom" }}>
            <span style={{ visibility: "hidden" }}>{to}</span>
            <motion.span aria-hidden="true" style={{ position: "absolute", inset: 0 }}
              initial={{ y: "0%" }} animate={{ y: `${-direction * 100}%` }} transition={timing}>{from}</motion.span>
            <motion.span aria-hidden="true" style={{ position: "absolute", inset: 0 }}
              initial={{ y: `${direction * 100}%` }} animate={{ y: "0%" }}
              transition={timing}>{to}</motion.span>
          </span>;
        }
        return <motion.span key={`${swap.id}-${index}`} data-slot="swapping-text-slot"
          style={{ position: "relative", display: "inline-block", overflow: "hidden" }}
          initial={widths ? { width: widths.from[index] ?? 0 } : false}
          animate={widths ? { width: widths.to[index] ?? 0 } : { opacity: 1 }}
          transition={timing}>
          {from && <motion.span data-slot="swapping-text-out" style={{ position: "absolute", left: 0, top: 0 }}
            initial={{ y: 0, opacity: 1, filter: "blur(0px)" }}
            animate={{ y: "-0.5em", opacity: 0, filter: "blur(2px)" }} transition={timing}>{from}</motion.span>}
          {to && <motion.span data-slot="swapping-text-in" data-header-title-character=""
            style={{ position: widths ? "absolute" : "relative", left: 0, top: 0, display: "inline-block" }}
            initial={{ y: "0.5em", opacity: 0, filter: "blur(2px)" }}
            animate={{ y: 0, opacity: 1, filter: "blur(0px)" }} transition={timing}>{to}</motion.span>}
          {widths && <span style={{ visibility: "hidden" }}>{to || "\u00a0"}</span>}
        </motion.span>;
      })}
    </span>
    <span className="sr-only">{text}</span>
  </span>;
}

type HeaderSupport = { text: string; showLocation: boolean };

function MobileHeaderSupport({ text, showLocation, motionEnabled }: HeaderSupport & { motionEnabled: boolean }) {
  const support: HeaderSupport = { text, showLocation };
  const key = JSON.stringify(support);
  const [swap, setSwap] = useState(() => ({ id: 0, from: support, to: support, key, changing: false }));
  useLayoutEffect(() => {
    setSwap((current) => current.key === key
      ? !motionEnabled && current.changing ? { ...current, changing: false } : current
      : {
      id: current.id + 1, from: current.to, to: { text, showLocation }, key,
      changing: motionEnabled,
    });
  }, [key, text, showLocation, motionEnabled]);
  useEffect(() => {
    if (!swap.changing) return;
    const timer = window.setTimeout(() => setSwap((current) =>
      current.id === swap.id ? { ...current, changing: false } : current), headerTextDuration * 1500 + 60);
    return () => window.clearTimeout(timer);
  }, [swap.id, swap.changing]);
  const changing = motionEnabled && swap.changing;
  const content = (value: HeaderSupport) => {
    return <span className="mobile-shell-header__support-content">
      <span>{value.showLocation && <AlbumLocationPin />}{value.text}</span>
    </span>;
  };
  return <span className={`mobile-shell-header__album-support${showLocation ? " mobile-album-detail__byline" : ""}`}>
      <span className="mobile-shell-header__support-clip">
        {changing && <motion.span key={`out-${swap.id}`} data-slot="support-text-out" aria-hidden="true"
          style={{ gridArea: "1 / 1" }} initial={{ opacity: 1 }} animate={{ opacity: 0 }}
          transition={{ duration: headerTextDuration, ease: headerTextEase }}>{content(swap.from)}</motion.span>}
        <motion.span key={`in-${swap.id}`} data-slot={changing ? "support-text-in" : undefined}
          style={{ gridArea: "1 / 1" }} initial={changing ? { opacity: 0 } : false} animate={{ opacity: 1 }}
          transition={{ duration: headerTextDuration, delay: changing ? headerTextDuration / 2 : 0, ease: headerTextEase }}>{content(swap.to)}</motion.span>
      </span>
  </span>;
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
      : pathname.startsWith("/profile") ? "User profile" : "Home";
}

function nearestMenuItem(centers: number[], x: number) {
  const index = centers.reduce((nearest, center, candidate) =>
    Math.abs(center - x) < Math.abs(centers[nearest] - x) ? candidate : nearest, 0);
  return mobileMenuItems[index];
}

export function AuthenticatedLayout() {
  const { t, language } = useLocale();
  const location = useLocation();
  const navigation = useNavigation();
  const navigationType = useNavigationType();
  const pendingPath = navigation.location?.pathname;
  const headerPath = location.pathname;
  const isHome = headerPath === "/";
  const headerSection = mobileSection(headerPath);
  const headerAlbumDetail = isMobileAlbumDetail(headerPath);
  const albumDateSourceKey = location.state?.albumDateSource?.key;
  const detailAlbum = useAlbum(headerAlbumDetail ? matchPath("/album/:albumId", headerPath)?.params.albumId : undefined);
  const albumDates = /^\/album\/?$/.test(headerPath) && new URLSearchParams(location.search).has("date");
  const pillPage = isHome ? "home" : /^\/album\/?$/.test(headerPath) && !albumDates ? "album" : undefined;
  const previousPillPage = useRef(pillPage);
  const header = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const previousPage = previousPillPage.current;
    header.current?.toggleAttribute("data-resize-title-pill", Boolean(previousPage && pillPage && previousPage !== pillPage));
    previousPillPage.current = pillPage;
  }, [pillPage]);
  const albumCreateEntry = location.state?.mobileAlbumCreate as MobileAlbumCreateEntry | undefined;
  const albumListKey = albumCreateEntry?.listLocationKey ?? location.key;
  const [albumDateTitle, setAlbumDateTitle] = useState<{ key: string; title: string; date: string }>();
  const [detailMenuAction, setDetailMenuAction] = useState<DetailMenuAction | null>(null);
  const [closingAlbum, setClosingAlbum] = useState<{ detailKey?: string; title: string; date: string; galleryFilter?: boolean }>();
  const returningToAlbumDate = headerAlbumDetail && closingAlbum?.detailKey === location.key;
  useLayoutEffect(() => {
    if (headerAlbumDetail) return;
    setClosingAlbum((current) => current?.detailKey ? { ...current, detailKey: undefined } : current);
  }, [headerAlbumDetail]);
  const fallbackDateHeader = albumDates && closingAlbum?.date === new URLSearchParams(location.search).get("date")
    ? closingAlbum : undefined;
  const dateHeader = albumDates && albumDateTitle?.key === albumListKey ? albumDateTitle
    : returningToAlbumDate ? closingAlbum : fallbackDateHeader;
  const albumReturn = returningToAlbumDate
    || (albumDates && Boolean(closingAlbum) && (albumDateTitle?.key === albumListKey || Boolean(fallbackDateHeader)));
  const headerAlbum = headerAlbumDetail && !returningToAlbumDate && detailAlbum.isSuccess ? detailAlbum.data : undefined;
  useEffect(() => {
    if (!headerAlbumDetail) return;
    const startReturn = (event: Event) => {
      if (albumDateTitle && albumDateTitle.key === albumDateSourceKey) {
        setClosingAlbum({ title: albumDateTitle.title, date: albumDateTitle.date, detailKey: location.key,
          galleryFilter: detailMenuAction?.hidden === false });
      } else if (event instanceof CustomEvent && typeof event.detail?.date === "string") {
        const date = event.detail.date;
        setClosingAlbum({ detailKey: location.key, date, title: formatMobileAlbumDateTitle(new Date(`${date}T00:00:00`), language) });
      }
    };
    window.addEventListener("mobile-album-closing", startReturn);
    return () => window.removeEventListener("mobile-album-closing", startReturn);
  }, [albumDateSourceKey, albumDateTitle, detailMenuAction, headerAlbumDetail, language, location.key]);
  useEffect(() => {
    if (!closingAlbum || returningToAlbumDate) return;
    if (!albumReturn) {
      setClosingAlbum(undefined);
      return;
    }
    const timer = window.setTimeout(() => setClosingAlbum(undefined), 750);
    return () => window.clearTimeout(timer);
  }, [albumReturn, closingAlbum, returningToAlbumDate]);
  const hasBack = headerAlbumDetail || albumDates || (!isHome && !headerSection);
  const notificationsPage = isMobileNotifications(location.pathname);
  const user = useAuthStore((state) => state.user);
  const albumDetail = isMobileAlbumDetail(location.pathname);
  const profilePage = isMobileProfile(location.pathname);
  const expandedMenuAction = albumDetail || profilePage;
  const hideBottomControls = hidesMobileBottomControls(headerPath);
  const hideMenuBar = hideBottomControls || expandedMenuAction || albumDates;
  const openPage = useOpenMobilePage();
  const goBack = useMobileBack();
  const logout = useLogout();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const motionEnabled = useAnimationStore((state) => state.enabled) && !reducedMotion;
  const albumTransition = useViewTransitionState("/album/:albumId");
  const albumListTransition = useViewTransitionState("/album");
  const pageFade = useMobilePageFade();
  // React Router remembers transitions by pathname, so switching album dates can replay one.
  const skipAlbumSnapshot = albumListTransition && !albumTransition && !pageFade;
  const headerMotionEnabled = motionEnabled && !pageFade;
  const previousAlbumDates = useRef(albumDates);
  const [expandedFromAlbumDates, setExpandedFromAlbumDates] = useState(false);
  useLayoutEffect(() => {
    if (albumDetail) setExpandedFromAlbumDates(Boolean(albumDateSourceKey));
    else if (expandedMenuAction && previousAlbumDates.current) setExpandedFromAlbumDates(true);
    else if (!expandedMenuAction && !albumDates) setExpandedFromAlbumDates(false);
    previousAlbumDates.current = albumDates;
  }, [albumDates, albumDateSourceKey, albumDetail, expandedMenuAction]);
  const notificationTrigger = useRef<HTMLButtonElement>(null);
  const animateMenu = useAnimationStore((state) => state.iconsEnabled) && motionEnabled;
  const headerTitle = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [menuPreview, setMenuPreview] = useState<MenuPreview>();
  const [menuAction, setMenuAction] = useState<MenuAction | null>(null);
  const menuActionButton = useRef<HTMLButtonElement>(null);
  const menuActionContext = useMemo(() => ({
    buttonRef: menuActionButton, setAction: setMenuAction, setDetailAction: setDetailMenuAction,
  }), []);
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
  useEffect(() => {
    const sheet = dialog.current;
    if (!open || !sheet || sheet.open) return;
    sheet.removeAttribute("data-navigating");
    sheet.showModal();
  }, [open]);
  const closeMoreForNavigation = () => {
    const sheet = dialog.current;
    if (!sheet) return;
    sheet.setAttribute("data-navigating", "");
    sheet.close();
  };
  useEffect(() => { if (dialog.current?.open) dialog.current.close(); }, [location.key]);
  useLayoutEffect(() => {
    menuDrag.current = null;
    setMenuPreview(undefined);
  }, [location.key]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const viewportHeight = () => viewport ? viewport.height * viewport.scale : window.innerHeight;
    let baseline = viewportHeight();
    let layoutHeight = window.innerHeight;
    let layoutWidth = window.innerWidth;
    const update = () => {
      const active = document.activeElement;
      const editing = active instanceof HTMLElement && active.matches('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]');
      const height = viewportHeight();
      if (!editing || window.innerWidth !== layoutWidth || height >= baseline) {
        baseline = height;
        layoutHeight = window.innerHeight;
        layoutWidth = window.innerWidth;
      }
      const keyboardOpen = editing && baseline - height > 150;
      root.classList.toggle("mobile-keyboard-open", keyboardOpen);
      if (keyboardOpen) {
        // Android WebView can shrink the layout viewport, not only the visual viewport.
        const layoutLoss = Math.max(0, layoutHeight - window.innerHeight);
        root.style.setProperty("--mobile-keyboard-layout-loss", `${layoutLoss}px`);
        root.style.setProperty("--mobile-keyboard-visual-loss", `${Math.max(0, baseline - height - layoutLoss)}px`);
      } else {
        root.style.removeProperty("--mobile-keyboard-layout-loss");
        root.style.removeProperty("--mobile-keyboard-visual-loss");
      }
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
      root.classList.remove("mobile-keyboard-open");
      root.style.removeProperty("--mobile-keyboard-layout-loss");
      root.style.removeProperty("--mobile-keyboard-visual-loss");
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
    setMenuPreview(undefined);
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

  const titleText = headerAlbum?.name
    ?? (returningToAlbumDate || albumDates ? dateHeader?.title : undefined)
    ?? t(titleForPath(headerPath));
  const supportText = headerAlbum ? t("Hanoi, Vietnam") : user?.username ?? "";
  return <MobileAlbumDateTitleContext.Provider value={setAlbumDateTitle}><div className="app-shell mobile-shell" data-expanded-menu-action={expandedMenuAction || undefined}
    data-album-dates={albumDates || undefined}
    data-album-detail={albumDetail || undefined}
    data-album-return={albumReturn || undefined}
    data-album-gallery-return={albumReturn && closingAlbum?.galleryFilter || undefined}
    data-album-date-expanded={(albumDetail ? Boolean(albumDateSourceKey) : expandedFromAlbumDates && (albumDates || profilePage)) || undefined}
    data-album-handoff={albumTransition && !pageFade || undefined}
    data-skip-album-snapshot={skipAlbumSnapshot || undefined}
    data-page-fade={pageFade}
    data-notifications={notificationsPage || undefined}>
    <a className="skip-link" href="#main-content">{t("Skip to content")}</a>
    <MobilePresenceRuntime /><UploadRuntime notifyOnStored={false} />
    <div className="app-shell__main">
      {!notificationsPage && <ApprovalNotice />}
      <header ref={header} className="mobile-header mobile-shell-header" data-home={isHome} data-back={hasBack}
        data-album-detail={headerAlbumDetail || undefined}>
        <div className="mobile-shell-header__identity">
          <div className="mobile-shell-header__title-position">
            <div className="mobile-shell-header__leading">
              {user && <UserAvatar user={user} className="mobile-shell-header__avatar" />}
              <IconButton className="mobile-flat-icon-button mobile-header-back mobile-shell-header__back"
                aria-label={t("Back")} disabled={!hasMobileBackHistory() && !albumDates && !headerAlbumDetail} inert={!hasBack}
                onClick={() => albumDates && !hasMobileBackHistory() ? openPage("/album") : goBack()}>
                <ArrowLeft />
              </IconButton>
            </div>
            <div className="mobile-shell-header__labels">
              <span ref={headerTitle} role={headerAlbumDetail && !headerAlbum ? undefined : "heading"} aria-level={headerAlbumDetail && !headerAlbum ? undefined : 1}
                id={headerAlbum ? "mobile-album-title" : undefined}
                aria-label={notificationsPage ? t("Notifications") : undefined}
                tabIndex={notificationsPage ? -1 : undefined}
                className={`mobile-header__title${headerAlbum ? " mobile-album-detail__title" : ""}`}>
                <MobileHeaderTitleText text={titleText} motionEnabled={headerMotionEnabled}
                  date={returningToAlbumDate || albumDates ? dateHeader?.date : undefined} />
                {albumDates && <span id="mobile-album-date-title" />}
              </span>
              <MobileHeaderSupport text={supportText} showLocation={Boolean(headerAlbum)} motionEnabled={headerMotionEnabled} />
            </div>
          </div>
        </div>
        <div id="page-header-actions" />
        <div className="mobile-shell-header__actions">
          <span id="mobile-header-search-action" />
          {!notificationsPage && <MobileNotificationBell ref={notificationTrigger} />}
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
    {!notificationsPage && <div className="mobile-bottom-slot" data-controls-hidden={hideBottomControls || undefined}>
    <nav className="mobile-menu-bar" aria-label={t("Main navigation")} data-item={highlightedMenuItem}
      inert={hideMenuBar || undefined} aria-hidden={hideMenuBar || undefined}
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
    {(!albumDetail || albumDateSourceKey) && <MobileMenuActionButton ref={menuActionButton}
      label={profilePage ? t("Save avatar") : (albumDetail && !albumReturn ? detailMenuAction?.label : menuAction?.label) ?? t("Add")}
      onClick={albumDetail ? detailMenuAction?.onClick : menuAction?.onClick}
      busy={albumDetail ? detailMenuAction?.busy : menuAction?.busy} albumPosition={menuAction?.albumPosition}
      icon={albumDetail && !albumReturn ? detailMenuAction?.icon : menuAction?.icon}
      expanded={!albumDetail && expandedMenuAction} textOnly={profilePage}
      inert={hideBottomControls || (albumDetail && (!detailMenuAction || detailMenuAction.hidden || albumReturn)) || undefined} />}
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
        <NavLink to="/profile" onClick={(event) => openPage("/profile", event, { beforeNavigate: closeMoreForNavigation })}>{t("User profile")}</NavLink>
        <NavLink to="/setting" onClick={(event) => openPage("/setting", event, { beforeNavigate: closeMoreForNavigation })}>{t("Settings")}</NavLink>
      </nav>
      <Button variant="danger" className="mobile-more__logout" type="button" onClick={() => { dialog.current?.close(); void logout(); }}>
        <X size={20} aria-hidden="true" />
        {t("Log out")}
      </Button>
    </dialog>
  </div></MobileAlbumDateTitleContext.Provider>;
}
