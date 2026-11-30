import { addDays, eachDayOfInterval, endOfMonth, format, min, startOfDay, startOfMonth } from "date-fns";
import { AvatarGroup, AvatarGroupTooltip, AvatarGroupTooltipArrow } from "@animate-ui/react/primitives/avatar-group";
import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import { SwappingText } from "@animate-ui/react/primitives/texts/swapping";
import { Tooltip } from "@base-ui/react/tooltip";
import { skipToken, useQuery } from "@tanstack/react-query";
import { CalendarDays, Image, Pencil, SendHorizontal, UserRound, Video } from "lucide-react";
import { AlbumLocationPin } from "./AlbumLocationPin";
import { AnimatePresence, motion, useIsPresent, usePresence, usePresenceData } from "motion/react";
import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LinkProps } from "react-router-dom";
import { UserAvatar } from "../../../components/common/UserAvatar";
import { Heart } from "@/components/animate-ui/icons/heart";
import { LoaderCircle } from "@/components/animate-ui/icons/loader-circle";
import { EmptyState, ErrorState, IconButton } from "../../../components/ui";
import { showToast } from "../../../components/ui/Toast";
import { useLocale } from "../../../context/LocaleContext";
import { useDelayedPlaceholder } from "../../../hooks/useDelayedPlaceholder";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { mediaPreviewUrl } from "../../../utils/media";
import { useAnimationStore } from "../../../store/animationStore";
import { useAuthStore } from "../../../store/authStore";
import { ApiError } from "../../../services/api";
import { tomTomKey } from "../../locations/services/tomTomConfig";
import { reverseGeocode } from "../../locations/services/tomTomLocationDetails";
import { ALBUM_CAPTION_MAX_LENGTH, type Album } from "../types";
import { AlbumDateSheet, type AlbumDateHistory } from "./AlbumDateSheet";
import { animateAlbumCarousel, captureAlbumCarousel, type AlbumCarouselMotion } from "./albumCarouselMotion";
import { observeAlbumCoverContrast, retryAlbumCoverWithoutCors } from "./albumCoverContrast";
import "./album-cover-overlay.css";
import "./album-date-view.css";

export type CaptionAction = { save: () => void; busy: boolean };

type AlbumDateViewProps = {
  AlbumLink: ComponentType<LinkProps>;
  today: Date;
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  albumDateCounts: ReadonlyMap<string, number>;
  albumHistory?: AlbumDateHistory;
  albums: Album[];
  albumIndex: number;
  onAlbumIndexChange: (index: number) => void;
  onAlbumOpen: (index: number) => void;
  favoriteBusyAlbumId: string | null;
  onFavorite: (albumId: string, isFavorited: boolean) => void;
  onEditCaption?: (album: Album, caption: string) => Promise<void>;
  onCaptionActionChange?: (action: CaptionAction | null) => void;
  mobileNavigation?: boolean;
  mobileBackground?: boolean;
  onMobileVisibleIndexChange?: (index: number) => void;
  onMobileLoadMore?: () => void;
  mobileHasMore?: boolean;
  mobileLoading?: boolean;
  mobilePlaceholderCount?: number;
  dateCountFailed?: boolean;
  onRetryDateCount?: () => void;
  revealFeaturedText?: boolean;
  restoringMobilePreviews?: boolean;
  pending: boolean;
  failed: boolean;
  fetching: boolean;
  paginationFailed?: boolean;
  onRetry: () => void;
};

function AlbumDateBar({ today, selectedDate, onDateChange, albumDateCounts, albumHistory, animate, mobileNavigation }:
  Pick<AlbumDateViewProps, "today" | "selectedDate" | "onDateChange" | "albumDateCounts" | "albumHistory" | "mobileNavigation"> & { animate: boolean }) {
  const { t, language } = useLocale();
  const [pickerOpen, setPickerOpen] = useState(false);
  const monthTrigger = useRef<HTMLButtonElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const positionedMonth = useRef<number>(undefined);
  const drag = useRef<{ pointerId: number; position: number; scroll: number } | null>(null);
  const dragged = useRef(false);
  const month = new Intl.DateTimeFormat(language, { month: "long", year: "numeric" });
  const weekday = new Intl.DateTimeFormat(language, { weekday: "short" });
  const fullDate = new Intl.DateTimeFormat(language, { dateStyle: "full" });
  const selectedKey = format(selectedDate, "yyyy-MM-dd");
  const start = startOfMonth(selectedDate).getTime();
  const end = min([endOfMonth(start), startOfDay(today)]).getTime();
  const days = useMemo(() => eachDayOfInterval({ start, end }), [start, end]);

  useLayoutEffect(() => {
    const strip = stripRef.current;
    const button = strip?.querySelector<HTMLElement>(`[data-date="${selectedKey}"]`);
    if (!strip || !button) return;
    const active = button.getBoundingClientRect();
    const bounds = strip.getBoundingClientRect();
    if (mobileNavigation) {
      const style = getComputedStyle(strip);
      const top = bounds.top + parseFloat(style.paddingTop);
      const bottom = bounds.bottom - parseFloat(style.paddingBottom);
      if (positionedMonth.current !== start) {
        strip.scrollTop += active.top - bounds.top + (active.height - strip.clientHeight) / 2;
      } else if (active.top < top) {
        strip.scrollTop += active.top - top;
      } else if (active.bottom > bottom) {
        strip.scrollTop += active.bottom - bottom;
      }
    } else {
      strip.scrollLeft += active.left - bounds.left + (active.width - strip.clientWidth) / 2;
    }
    positionedMonth.current = start;
  }, [mobileNavigation, selectedKey, start]);

  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip || mobileNavigation) return;
    const tiles = Array.from(strip.querySelectorAll<HTMLButtonElement>("button[data-date]"));
    let frame = 0;

    const update = () => {
      frame = 0;
      const bounds = strip.getBoundingClientRect();
      const gutter = parseFloat(getComputedStyle(strip).scrollPaddingInlineStart);
      const scales = tiles.map((tile) => {
        const { left, right, width } = tile.getBoundingClientRect();
        if (!width) return 1;
        const overlap = Math.max(0, bounds.left + gutter - left, right - (bounds.right - gutter));
        if (overlap <= 1) return 1;
        return 1 - 0.28 * Math.min(1, overlap / width);
      });
      tiles.forEach((tile, index) => tile.style.setProperty("--album-date-scale", scales[index].toFixed(3)));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(strip);
    strip.addEventListener("scroll", schedule, { passive: true });
    update();
    return () => {
      resize.disconnect();
      strip.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, [days, mobileNavigation]);

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
  };

  return (
    <div className="album-date-view__bar" role="group" aria-label={t("Album dates")}>
      {!mobileNavigation && <div className="album-date-view__month">
        {albumHistory ? (
          <button ref={monthTrigger} className="album-date-view__month-trigger" type="button"
            aria-label={month.format(selectedDate)} aria-haspopup="dialog" aria-expanded={pickerOpen} onClick={() => setPickerOpen(true)}>
            {month.format(selectedDate)}
            <CalendarDays className="album-date-view__month-icon" size={16} aria-hidden="true" />
          </button>
        ) : <span className="album-date-view__month-label">{month.format(selectedDate)}</span>}
        {albumHistory && pickerOpen && (
          <AlbumDateSheet today={today} selectedDate={selectedDate} albumDateCounts={albumDateCounts}
            history={albumHistory} animate={animate} onSelect={onDateChange}
            onDismiss={() => {
              setPickerOpen(false);
              monthTrigger.current?.focus({ preventScroll: true });
            }} />
        )}
      </div>}
      <div className="album-date-view__days" ref={stripRef}
        onKeyDown={(event) => {
          if (!(event.target instanceof HTMLButtonElement)) return;
          const previousKey = mobileNavigation ? "ArrowUp" : "ArrowLeft";
          const nextKey = mobileNavigation ? "ArrowDown" : "ArrowRight";
          const next = event.key === previousKey ? event.target.previousElementSibling
            : event.key === nextKey ? event.target.nextElementSibling : null;
          if (!(next instanceof HTMLButtonElement)) return;
          event.preventDefault();
          next.focus();
        }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          dragged.current = false;
          if (event.pointerType === "touch") return;
          drag.current = {
            pointerId: event.pointerId,
            position: mobileNavigation ? event.clientY : event.clientX,
            scroll: mobileNavigation ? event.currentTarget.scrollTop : event.currentTarget.scrollLeft,
          };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || start.pointerId !== event.pointerId) return;
          const delta = (mobileNavigation ? event.clientY : event.clientX) - start.position;
          if (!dragged.current) {
            if (Math.abs(delta) < 6) return;
            dragged.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.dataset.dragging = "";
          }
          event.preventDefault();
          if (mobileNavigation) event.currentTarget.scrollTop = start.scroll - delta;
          else event.currentTarget.scrollLeft = start.scroll - delta;
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag} onLostPointerCapture={endDrag}
        onPointerLeave={(event) => { if (!dragged.current) endDrag(event); }}
        onClickCapture={(event) => {
          if (!dragged.current || event.detail === 0) return;
          event.preventDefault();
          event.stopPropagation();
        }}>
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          const hasAlbums = albumDateCounts.has(key);
          return (
            <button key={key} type="button" className="album-date-view__day" data-date={key} data-has-albums={hasAlbums || undefined}
              aria-label={fullDate.format(day)} aria-description={hasAlbums ? t("Has albums") : undefined} aria-pressed={key === selectedKey}
              tabIndex={key === selectedKey ? 0 : -1}
              onClick={() => onDateChange(day)}>
              <span className="album-date-view__day-tile">
                <span>{weekday.format(day)}</span>
                <span className="album-date-view__day-number">{String(day.getDate()).padStart(2, "0")}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const AlbumFrameFade = forwardRef<HTMLDivElement, { className: string; children: ReactNode; instant: boolean; entrance: boolean; delay: number; entrancePlaceholder?: ReactNode }>(
  function AlbumFrameFade({ className, children, instant, entrance, delay, entrancePlaceholder }, ref) {
    const element = useRef<HTMLDivElement>(null);
    const [present, remove] = usePresence();
    const [showEntrancePlaceholder, setShowEntrancePlaceholder] = useState(Boolean(entrancePlaceholder && entrance && !instant));
    const exitInstant = usePresenceData() as boolean;
    useImperativeHandle(ref, () => element.current!, []);

    useEffect(() => {
      // AnimatePresence registers the exit in its layout effect.
      if (!present && exitInstant) remove?.();
    }, [present, exitInstant, remove]);

    useLayoutEffect(() => {
      const frame = element.current;
      if (present || exitInstant || !frame) return;
      const fade = frame.animate([{ opacity: getComputedStyle(frame).opacity }, { opacity: 0 }], {
        duration: 200,
        easing: "ease-in-out",
        fill: "forwards",
      });
      void fade.finished.then(() => remove?.(), () => {});
      return () => fade.cancel();
    }, [present, remove, exitInstant]);

    return (
      <>
        {present && showEntrancePlaceholder && (
          <motion.div className={className} data-entrance-placeholder="" aria-hidden="true" inert
            initial={{ opacity: 1 }} animate={{ opacity: 0 }}
            transition={{ duration: 0.24, delay, ease: "easeInOut" }}
            onAnimationComplete={() => setShowEntrancePlaceholder(false)}>
            {entrancePlaceholder}
          </motion.div>
        )}
        <motion.div ref={element} className={className} inert={!present} aria-hidden={!present || undefined}
          style={!present && exitInstant ? { display: "none" } : undefined}
          initial={instant ? false : { opacity: 0 }} animate={{ opacity: 1 }}
          transition={{ duration: entrance ? 0.24 : 0.2, delay, ease: "easeInOut" }}>
          {children}
        </motion.div>
      </>
    );
  },
);

function AlbumTextPlaceholder() {
  return (
    <span className="album-date-card__text-placeholder" aria-hidden="true">
      <span className="album-date-card__placeholder-name" />
      <span className="album-date-card__placeholder-owner" />
    </span>
  );
}

function AlbumFramePlaceholder({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`album-date-card album-date-card--${compact ? "compact" : "featured"} album-date-card--placeholder`} aria-hidden="true">
      <div className="album-date-card__heading">
        <AlbumTextPlaceholder />
        {!compact && (
          <div className="album-date-card__actions">
            <span className="album-date-card__placeholder-action" />
            <span className="album-date-card__placeholder-action" />
          </div>
        )}
      </div>
      <div className="album-date-card__preview-slot">
        <div className="album-date-card__preview" data-cover-loading>
          <span className="album-date-card__cover-placeholder">
            <Image className="album-date-card__cover-icon" />
          </span>
        </div>
      </div>
    </div>
  );
}

function AlbumFrame({ animate, instant, entrance, delay = 0, className, frame, children, entrancePlaceholder }: {
  animate: boolean;
  instant: boolean;
  entrance: boolean;
  delay?: number;
  className: string;
  frame: "placeholder" | "album" | null;
  children: ReactNode;
  entrancePlaceholder?: ReactNode;
}) {
  const wasAnimated = useRef(false);
  useLayoutEffect(() => { wasAnimated.current = animate; }, [animate]);
  if (!animate) return frame && <div className={className}>{children}</div>;

  return (
    <AnimatePresence mode="popLayout" custom={instant}>
      {frame && <AlbumFrameFade key={frame} className={className} entrance={entrance}
        delay={entrance && !instant ? delay : 0}
        entrancePlaceholder={frame === "album" ? entrancePlaceholder : undefined}
        instant={instant || (!wasAnimated.current && !entrance)}>{children}</AlbumFrameFade>}
    </AnimatePresence>
  );
}

function MobileAlbumHeading({ children, animate, present }: {
  children: ReactNode;
  animate: boolean;
  present: boolean;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const heading = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const slot = document.querySelector<HTMLElement>(".mobile-bottom-slot");
    slot?.querySelectorAll("[data-album-heading-exit]").forEach((copy) => copy.remove());
    setTarget(slot);
  }, []);

  useLayoutEffect(() => {
    const element = heading.current;
    const snapshotHandoff = "[data-page-fade], [data-album-return]";
    if (!element || !animate || !present
      || target?.closest(`${snapshotHandoff}, [data-album-detail][data-album-date-expanded]`)) return;
    const menu = target?.querySelector<HTMLElement>(".mobile-menu-bar");
    const transition = menu && getComputedStyle(menu).visibility !== "hidden"
      ? menu.getAnimations().find((animation) =>
        animation instanceof CSSTransition && animation.transitionProperty === "transform") : undefined;
    const timing = transition?.effect?.getComputedTiming();
    const delay = typeof timing?.endTime === "number"
      ? Math.max(0, timing.endTime - Number(transition?.currentTime ?? 0)) : 0;
    const animation = element.animate(
      [{ opacity: 0, transform: "translateY(100%)" }, { opacity: 1, transform: "translateY(0)" }],
      { duration: 240, delay, easing: "ease-out", fill: "both" },
    );
    return () => {
      const slot = element.parentElement;
      const path = window.location.pathname;
      const enteringDetail = /^\/album\/[^/]+\/?$/.test(path);
      const returningToMenu = !/^\/notifications\/?$/.test(path) && !enteringDetail
        && !(/^\/album\/?$/.test(path) && new URLSearchParams(window.location.search).has("date"));
      if (slot && !slot.closest(snapshotHandoff)
        && (returningToMenu || (enteringDetail && typeof document.startViewTransition !== "function"))) {
        const copy = element.cloneNode(true) as HTMLElement;
        copy.setAttribute("aria-hidden", "true");
        copy.setAttribute("inert", "");
        copy.setAttribute("data-album-heading-exit", "");
        copy.style.pointerEvents = "none";
        copy.style.transform = getComputedStyle(element).transform;
        slot.append(copy);
        const fade = copy.animate([{ opacity: getComputedStyle(element).opacity }, { opacity: 0 }], {
          duration: /^\/album\/?$/.test(path) ? 320 : 200, easing: "ease-in-out", fill: "forwards",
        });
        void fade.finished.then(() => copy.remove(), () => copy.remove());
      }
      animation.cancel();
    };
  }, [target, animate, present]);

  return target && createPortal(
    <div ref={heading} className="mobile-album-date-heading album-date-card--featured"
      data-visible={present || undefined} inert={!present} aria-hidden={!present || undefined}>{children}</div>,
    target,
  );
}

function MobileAlbumOwnerAvatar({ owner, inactive }: { owner: Album["owner"]; inactive?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const present = useIsPresent();
  const disabled = inactive || !present;
  const visible = open && !disabled;

  return (
    <Tooltip.Root open={open} onOpenChange={setOpen} triggerId={id} disabled={disabled}>
      <Tooltip.Trigger id={id} aria-describedby={visible ? `${id}-tooltip` : undefined}
        closeOnClick={false} inert={disabled || undefined} onClick={() => setOpen(true)}
        render={
          <IconButton className="mobile-album-date-heading__owner-trigger" aria-label={owner.username}>
            <UserAvatar user={owner} className="mobile-album-date-heading__owner-avatar" />
          </IconButton>
        } />
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={8} className="mobile-album-date-heading__tooltip-positioner">
          <Tooltip.Popup id={`${id}-tooltip`} role="tooltip" className="album-date-card__contributor-tooltip">
            {owner.username}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function MobileAlbumLocationByline({ album }: { album?: Album }) {
  const { t } = useLocale();
  const location = album?.location;
  const { data: address } = useQuery({
    queryKey: ["tomtom-reverse-geocode", location?.latitude, location?.longitude],
    queryFn: location && tomTomKey ? ({ signal }) => reverseGeocode(location, signal) : skipToken,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const label = album ? address?.cityLabel ?? t("Unknown") : t("Location");

  return (
    <span className="album-date-card__byline">
      <span className="album-date-card__location">
        <AlbumLocationPin className="album-date-card__metadata-icon" aria-hidden="true" />
        {label}
      </span>
    </span>
  );
}

function MobileAlbumDetails({ album, captionExpanded, onCaptionExpandedChange, editing, onEditingChange, onEditCaption, onCaptionActionChange, animate }: {
  album: Album;
  animate: boolean;
  captionExpanded: boolean;
  onCaptionExpandedChange: (expanded: boolean) => void;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onEditCaption?: AlbumDateViewProps["onEditCaption"];
  onCaptionActionChange?: AlbumDateViewProps["onCaptionActionChange"];
}) {
  const { t } = useLocale();
  const viewerId = useAuthStore((state) => state.user?.id);
  const captionRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const touchTooltipWasOpen = useRef<boolean | null>(null);
  const [captionOverflow, setCaptionOverflow] = useState(false);
  const [captionHasMoreBelow, setCaptionHasMoreBelow] = useState(false);
  const [draft, setDraft] = useState(album.caption);
  const [saving, setSaving] = useState(false);
  const caption = album.caption?.trim() || t("No caption yet.");
  const contributors = [album.owner, ...(album.contributors ?? [])]
    .filter((user, index, users) => users.findIndex((candidate) => candidate.id === user.id) === index)
    .slice(0, 5);

  const updateCaptionFade = useCallback((element: HTMLDivElement) => {
    setCaptionHasMoreBelow(element.scrollHeight - element.clientHeight - element.scrollTop > 1);
  }, []);

  useLayoutEffect(() => {
    const element = captionRef.current;
    if (!element || editing) return;
    if (!captionExpanded) element.scrollTop = 0;
    const measure = () => {
      if (captionExpanded) updateCaptionFade(element);
      else setCaptionOverflow(element.scrollHeight > element.clientHeight + 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [caption, captionExpanded, editing, updateCaptionFade]);

  useEffect(() => {
    if (!editing) return;
    editorRef.current?.focus({ preventScroll: true });
    const dismissOutside = (event: globalThis.PointerEvent) => {
      if (!saving && event.target instanceof Node
        && !editorRef.current?.contains(event.target)
        && !editButtonRef.current?.contains(event.target)
        && !(event.target instanceof Element && event.target.closest("[data-caption-save]"))) {
        onEditingChange(false);
      }
    };
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [editing, onEditingChange, saving]);

  const saveCaption = useCallback(async () => {
    if (!onEditCaption || saving) return;
    setSaving(true);
    try {
      await onEditCaption(album, draft.trim());
      onEditingChange(false);
    } catch (error) {
      showToast.error(error instanceof ApiError ? error.message : t("Could not update album caption."));
    } finally {
      setSaving(false);
    }
  }, [album, draft, onEditCaption, onEditingChange, saving, t]);

  useLayoutEffect(() => {
    if (!editing || !onCaptionActionChange) return;
    onCaptionActionChange({ save: () => void saveCaption(), busy: saving });
    return () => onCaptionActionChange(null);
  }, [editing, onCaptionActionChange, saveCaption, saving]);

  return (
      <section className="album-date-card__caption-section" data-expanded={captionExpanded || editing || undefined}>
        <h4 className="album-date-card__mobile-contributors-title">{t("Contributors")}</h4>
        <AvatarGroup className="album-date-card__mobile-contributors" role="group" aria-label={t("Contributors")}
          invertOverlap sideOffset={8} translate={animate ? "-30%" : 0}
          tooltipTransition={animate ? undefined : { duration: 0 }}>
          {contributors.map((user) => (
            <button key={user.id} type="button" className="album-date-card__mobile-contributor" aria-label={user.username}
              onPointerDown={(event) => {
                touchTooltipWasOpen.current = null;
                if (event.pointerType !== "touch") return;
                const trigger = event.currentTarget.closest('[data-slot="tooltip-trigger"]');
                touchTooltipWasOpen.current = trigger?.getAttribute("data-state") === "open";
                event.preventDefault();
              }}
              onPointerCancel={() => { touchTooltipWasOpen.current = null; }}
              onClick={(event) => {
                const wasOpen = touchTooltipWasOpen.current;
                touchTooltipWasOpen.current = null;
                if (wasOpen === null || event.detail === 0) return;
                event.currentTarget.blur();
                if (!wasOpen) event.currentTarget.focus();
              }}>
              <UserAvatar user={user} className="album-date-card__mobile-contributor-avatar" />
              <AvatarGroupTooltip className="album-date-card__contributor-tooltip">
                <AvatarGroupTooltipArrow className="album-date-card__contributor-tooltip-arrow" />
                <motion.span layout={animate ? "preserve-aspect" : false}>{user.username}</motion.span>
              </AvatarGroupTooltip>
            </button>
          ))}
        </AvatarGroup>
        <h3>{viewerId === album.owner.id && onEditCaption ? (
          <button ref={editButtonRef} type="button" className="album-date-card__caption-edit" aria-description={t("Edit caption")}
            aria-expanded={editing} disabled={saving} onClick={() => {
              if (!editing) setDraft(album.caption);
              onEditingChange(!editing);
            }}>
            {t("Description")} <Pencil aria-hidden="true" size={16} />
          </button>
        ) : t("Description")}</h3>
        {editing ?
          <textarea ref={editorRef} className="album-date-card__caption album-date-card__caption-input"
            aria-label={t("Description")} placeholder={t("Write something...")} value={draft}
            maxLength={ALBUM_CAPTION_MAX_LENGTH} disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
            onTouchStart={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Escape" && !saving) {
                onEditingChange(false);
                editButtonRef.current?.focus({ preventScroll: true });
              }
            }} />
        : <>
        <div ref={captionRef} className="album-date-card__caption" role="region" aria-label={t("Description")}
          data-fade={(captionExpanded ? captionHasMoreBelow : captionOverflow) || undefined}
          tabIndex={captionExpanded ? 0 : undefined}
          onScroll={captionExpanded ? (event) => updateCaptionFade(event.currentTarget) : undefined}
          onClick={() => {
            if (captionOverflow || captionExpanded) onCaptionExpandedChange(!captionExpanded);
          }}
          onTouchStart={(event) => { if (captionExpanded) event.stopPropagation(); }}
          onPointerDown={(event) => { if (captionExpanded) event.stopPropagation(); }}
          onKeyDown={(event) => { if (captionExpanded) event.stopPropagation(); }}>
          {caption}
        </div>
        {(captionOverflow || captionExpanded) && <button type="button" className="album-date-card__caption-toggle"
          aria-expanded={captionExpanded} onClick={() => onCaptionExpandedChange(!captionExpanded)}>
          {t(captionExpanded ? "Show less" : "Show more")}
        </button>}
        </>}
      </section>
  );
}

function DatedAlbumCard({ album, action, onAdvance, swapText, showCoverLoading, revealText, dateKey, mobileNavigation, mobileBackground, mobilePreview, headingOnly }: {
  album: Album;
  swapText: boolean;
  showCoverLoading?: boolean;
  revealText?: boolean;
  dateKey?: number;
  mobileNavigation?: boolean;
  mobileBackground?: boolean;
  headingOnly?: boolean;
  mobilePreview?: {
    Link: AlbumDateViewProps["AlbumLink"];
    onOpen: () => void;
    captionExpanded: boolean;
  };
  action?: {
    Link: AlbumDateViewProps["AlbumLink"];
    onOpen: () => void;
    onFavorite: () => void;
    favoriteBusy: boolean;
    animateCounts: boolean;
  };
  onAdvance?: () => void;
}) {
  const { t } = useLocale();
  const imageRef = useRef<HTMLImageElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const contributorsRef = useRef<HTMLDivElement>(null);
  const avatarGroupRef = useRef<HTMLDivElement>(null);
  const previousAvatars = useRef<{ id: string; left: number; top: number; node: HTMLElement }[] | undefined>(undefined);
  const isPresent = useIsPresent();
  const touchTooltipWasOpen = useRef<boolean | null>(null);
  const lastPreviewClick = useRef(0);
  const [result, setResult] = useState<{ src: string; status: "loaded" | "failed" }>();
  const src = album.previewMediaId ? mediaPreviewUrl(album.previewMediaId) : undefined;
  const status = result?.src === src ? result?.status : undefined;
  const hasPreview = Boolean(src && status !== "failed");
  const waitingForCover = Boolean(showCoverLoading && hasPreview && status !== "loaded");
  const loading = useDelayedPlaceholder(waitingForCover, src);
  const hasShownText = useRef(false);
  const previousDateKey = useRef(dateKey);
  const previousAlbumId = useRef(album.id);
  const showText = !waitingForCover || (hasShownText.current && previousDateKey.current === dateKey)
    || (swapText && (revealText || previousAlbumId.current !== album.id));
  useLayoutEffect(() => {
    previousDateKey.current = dateKey;
    previousAlbumId.current = album.id;
    hasShownText.current = showText;
  }, [album.id, dateKey, showText]);
  const Title = action ? "h2" : "span";
  const contributors = [album.owner, ...(album.contributors ?? []).filter((user) => user.id !== album.owner.id)].slice(0, 5);
  const contributorIds = contributors.map((user) => user.id).join("\0");
  useLayoutEffect(() => () => {
    lastPreviewClick.current = 0;
  }, [album.id, dateKey, isPresent]);

  useLayoutEffect(() => {
    const image = imageRef.current;
    if (showCoverLoading && src && image?.complete && image.naturalWidth > 0) {
      setResult({ src, status: "loaded" });
    }
  }, [showCoverLoading, src]);

  useLayoutEffect(() => {
    const image = imageRef.current;
    const preview = previewRef.current;
    const overlay = contributorsRef.current;
    if (mobileNavigation || !hasPreview || !image || !preview || !overlay) return;
    return observeAlbumCoverContrast(image, preview, [{
      target: overlay,
      text: () => {
        const rows = overlay.querySelectorAll(".album-date-card__media-counts > span");
        return rows.length ? rows : [overlay];
      },
    }]);
  }, [hasPreview, mobileNavigation, src]);

  useLayoutEffect(() => {
    const group = avatarGroupRef.current;
    if (!group) return;
    const elements = Array.from(group.children).filter((child): child is HTMLElement => child instanceof HTMLElement);
    const groupBounds = group.getBoundingClientRect();
    const current = elements.map((element) => {
      const button = element.querySelector<HTMLElement>("[data-contributor-id]")!;
      const rect = element.getBoundingClientRect();
      return {
        id: button.dataset.contributorId!, left: rect.left - groupBounds.right, top: rect.top - groupBounds.top,
        node: element.cloneNode(true) as HTMLElement,
      };
    });
    const previous = previousAvatars.current;
    previousAvatars.current = current;
    if (!previous || !action?.animateCounts) return;

    const animations: Animation[] = [];
    const exits: HTMLElement[] = [];
    const moves = new Map<number, { animation: Animation; offset: number }>();
    const options: KeyframeAnimationOptions = { duration: 360, easing: "cubic-bezier(.22, 1, .36, 1)" };
    const secondMoved = previous[1] && current.some((avatar, index) => avatar.id === previous[1].id && index !== 1);
    const anchor = (index: number) => {
      const shared = current.map((avatar, i) => ({ avatar, i }))
        .filter(({ avatar }) => previous.some((old) => old.id === avatar.id))
        .sort((a, b) => Math.abs(a.i - index) - Math.abs(b.i - index))[0];
      return shared?.avatar ?? current[Math.min(index, current.length - 1)];
    };

    current.forEach((avatar, index) => {
      const oldIndex = previous.findIndex((old) => old.id === avatar.id);
      const from = oldIndex >= 0 ? previous[oldIndex] : current[0];
      if (!from) return;
      const offset = from.left - avatar.left;
      if (Math.abs(offset) < 0.5) {
        if (oldIndex < 0) animations.push(elements[index].animate([{ opacity: 0 }, { opacity: 1 }], options));
        return;
      }
      const animation = elements[index].animate(
        [{ transform: `translateX(${offset}px)` }, { transform: "translateX(0)" }], options,
      );
      animations.push(animation);
      moves.set(index, { animation, offset });
    });

    previous.forEach((avatar, index) => {
      if (current.some((item) => item.id === avatar.id)) return;
      const target = anchor(index);
      if (!target) return;
      const clone = avatar.node;
      clone.setAttribute("aria-hidden", "true");
      clone.setAttribute("inert", "");
      Object.assign(clone.style, {
        position: "absolute", left: `${avatar.left - groupBounds.width}px`, top: `${avatar.top}px`,
        margin: "0", zIndex: "0", pointerEvents: "none",
      });
      group.append(clone);
      exits.push(clone);
      const slide = !current[index] || secondMoved;
      animations.push(clone.animate(slide
        ? [{ transform: "translateX(0)", opacity: 1 }, { transform: `translateX(${target.left - avatar.left}px)`, opacity: 0 }]
        : [{ opacity: 1 }, { opacity: 0 }], options));
    });

    let active = true;
    const cleanup = () => {
      if (!active) return;
      active = false;
      if (previousAvatars.current === current) {
        // The keyed group may already be detached, so preserve its animated position from timing.
        moves.forEach(({ animation, offset }, index) => {
          const progress = animation.effect?.getComputedTiming().progress;
          if (progress != null) current[index].left += offset * (1 - progress);
        });
      }
      animations.forEach((animation) => animation.cancel());
      exits.forEach((exit) => exit.remove());
    };
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(cleanup);
    return cleanup;
  }, [album.id, contributorIds, action?.animateCounts]);

  const contributorGroup = action && (
    <AvatarGroup ref={avatarGroupRef} key={album.id} className="album-date-card__avatar-group" invertOverlap sideOffset={19}>
      {contributors.map((user) => (
        <button key={user.id} type="button" className="album-date-card__contributor" aria-label={user.username} data-contributor-id={user.id}
          onPointerDown={(event) => {
            touchTooltipWasOpen.current = null;
            if (event.pointerType !== "touch") return;
            const trigger = event.currentTarget.closest('[data-slot="tooltip-trigger"]');
            touchTooltipWasOpen.current = trigger?.getAttribute("data-state") === "open";
            event.preventDefault();
          }}
          onPointerCancel={() => { touchTooltipWasOpen.current = null; }}
          onClick={(event) => {
            const wasOpen = touchTooltipWasOpen.current;
            touchTooltipWasOpen.current = null;
            if (wasOpen === null || event.detail === 0) return;
            const button = event.currentTarget;
            button.blur();
            if (!wasOpen) button.focus();
          }}>
          <UserAvatar user={user} className="album-date-card__contributor-avatar user-avatar--bordered" />
          <AvatarGroupTooltip className="album-date-card__contributor-tooltip">
            <AvatarGroupTooltipArrow className="album-date-card__contributor-tooltip-arrow" />
            <motion.span layout="preserve-aspect">{user.username}</motion.span>
          </AvatarGroupTooltip>
        </button>
      ))}
    </AvatarGroup>
  );

  const headingText = (
    <>
      {loading && !showText && <AlbumTextPlaceholder />}
      <Title className="album-date-card__name">
        {swapText && !headingOnly ? <SwappingText text={album.name} stagger={0.025} /> : album.name}
      </Title>
      {mobileNavigation ? (
        <MobileAlbumLocationByline album={album} />
      ) : (
        <span className="album-date-card__owner">{album.owner.username}</span>
      )}
    </>
  );
  const openLabel = t("Open album {name}", { name: album.name });
  const favoriteAction = action;
  const favorite = favoriteAction && (
    <IconButton className="album-date-card__favorite" shape="circle"
      aria-label={t(album.isFavorited ? "Remove from favorites" : "Add to favorites")}
      aria-pressed={album.isFavorited} aria-busy={favoriteAction.favoriteBusy || undefined}
      disabled={favoriteAction.favoriteBusy} onClick={favoriteAction.onFavorite}>
      {favoriteAction.favoriteBusy
        ? <LoaderCircle className="spinner__wheel" color="inherit" animate={false} />
        : <Heart size={20} className="album-date-card__favorite-heart"
            color="inherit" fill={album.isFavorited ? "currentColor" : "none"}
            animateOnHover animateOnTap={false} animateOnView={false} />}
    </IconButton>
  );
  const headingContent = (
      <>
        {mobileNavigation && headingOnly ? (
          <div className="mobile-album-date-heading__text-clip">
            {swapText ? <AnimatePresence initial={false} mode="popLayout">
              <motion.div key={album.id} className="album-date-card__text" data-cover-pending={!showText || undefined}
                initial={{ y: "calc(-100% - 0.6em)" }} animate={{ y: "0%" }}
                exit={{ y: "calc(100% + 0.6em)" }} transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}>
                {headingText}
              </motion.div>
            </AnimatePresence> : (
              <div className="album-date-card__text" data-cover-pending={!showText || undefined}>{headingText}</div>
            )}
          </div>
        ) : <div className="album-date-card__text" data-cover-pending={!showText || undefined}>{headingText}</div>}
        {action && mobileNavigation && (
          <button type="button" className="mobile-album-date-heading__favorite-button"
            aria-label={t(album.isFavorited ? "Remove from favorites" : "Add to favorites")}
            aria-pressed={album.isFavorited} aria-busy={action.favoriteBusy || undefined}
            disabled={action.favoriteBusy} inert={mobileBackground || undefined}
            onClick={action.onFavorite}>
            <span className="mobile-album-date-heading__favorite" aria-hidden="true">
              {action.favoriteBusy
                ? <LoaderCircle className="spinner__wheel" color="inherit" animate={false} />
                : <Heart size={20} color="inherit" fill={album.isFavorited ? "currentColor" : "none"}
                    animateOnHover={false} animateOnTap={false} animateOnView={false} />}
            </span>
          </button>
        )}
        {action && !mobileNavigation && (
          <div className="album-date-card__actions">
            {favorite}
            <action.Link to={`/album/${album.id}`}
              className="icon-button icon-button--button icon-button--circle album-date-card__open"
              aria-label={openLabel}
 draggable={false}
              onClick={(event) => {
                if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                  action.onOpen();
                }
              }}>
              <span className="icon-button__icon" aria-hidden="true"><SendHorizontal /></span>
            </action.Link>
          </div>
        )}
      </>
  );
  const heading = <div className="album-date-card__heading"
    data-favorited={mobileNavigation && action && album.isFavorited || undefined}>{headingContent}</div>;
  const content = (
    <>
      {!mobileNavigation && heading}
      {!headingOnly && (
      <div className="album-date-card__preview-slot">
        <div ref={previewRef} className="album-date-card__preview" data-press-motion-target={!action && !mobilePreview || undefined}
          onClick={action ? () => {
            const now = Date.now();
            if (now - lastPreviewClick.current < 350) {
              lastPreviewClick.current = 0;
              if (!action.favoriteBusy) action.onFavorite();
              return;
            }
            lastPreviewClick.current = now;
          } : undefined}
          data-cover-loading={loading || undefined} data-cover-pending={waitingForCover || undefined} data-empty={!hasPreview || undefined}>
          {src && hasPreview && (
            <img key={src} ref={imageRef} crossOrigin={action ? "anonymous" : undefined}
              src={src} alt="" decoding="async" draggable={false}
              onLoad={showCoverLoading ? () => setResult({ src, status: "loaded" }) : undefined}
              onError={(event) => {
                if (!retryAlbumCoverWithoutCors(event.currentTarget)) setResult({ src, status: "failed" });
              }} />
          )}
          {(loading || !hasPreview) && (
            <span className="album-date-card__cover-placeholder">
              <Image className="album-date-card__cover-icon" aria-hidden="true" />
              {action && !hasPreview && <span>{t("No cover available")}</span>}
            </span>
          )}
        </div>
        {action && !mobileNavigation && (
          <div className="album-date-card__contributors-wrap">
            <div ref={contributorsRef} className="album-date-card__contributors album-cover-overlay album-cover-overlay--dark-bottom-shadow">
              {album.imageCount != null && album.videoCount != null && <div className="album-date-card__media-counts">
                <span aria-label={`${album.imageCount} ${t("Images")}`}>
                  <Image aria-hidden="true" />
                  <strong>{action.animateCounts
                    ? <SlidingNumber number={album.imageCount} fromNumber={album.imageCount === 0 ? 0 : undefined} initiallyStable />
                    : album.imageCount}</strong>
                  {" "}{t("Images")}
                </span>
                <span aria-label={`${album.videoCount} ${t("Videos")}`}>
                  <Video aria-hidden="true" />
                  <strong>{action.animateCounts
                    ? <SlidingNumber number={album.videoCount} fromNumber={album.videoCount === 0 ? 0 : undefined} initiallyStable />
                    : album.videoCount}</strong>
                  {" "}{t("Videos")}
                </span>
              </div>}
              {contributorGroup}
            </div>
          </div>
        )}
      </div>
      )}
    </>
  );

  if (action) return <article className="album-date-card album-date-card--featured">{content}</article>;
  if (mobilePreview) return (
    <div className="album-date-card__mobile-preview" inert={mobilePreview.captionExpanded}
      aria-hidden={mobilePreview.captionExpanded || undefined}>
      <mobilePreview.Link to={`/album/${album.id}`} className="album-date-card album-date-card--compact"
        aria-label={openLabel} data-press-motion="button" draggable={false} onClick={(event) => {
          if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
            mobilePreview.onOpen();
          }
        }}>
        {content}
      </mobilePreview.Link>
    </div>
  );
  return (
    <button type="button" className="album-date-card album-date-card--compact"
      aria-label={`${t("Next album")}: ${album.name}`} onClick={onAdvance}>
      {content}
    </button>
  );
}

function MobileAlbumQueueItem({ album, index, AlbumLink, onAlbumOpen, onEditCaption, onCaptionActionChange, animate, restoringMobilePreviews }: {
  album: Album;
  index: number;
  AlbumLink: AlbumDateViewProps["AlbumLink"];
  onAlbumOpen: AlbumDateViewProps["onAlbumOpen"];
  onEditCaption?: AlbumDateViewProps["onEditCaption"];
  onCaptionActionChange?: AlbumDateViewProps["onCaptionActionChange"];
  animate: boolean;
  restoringMobilePreviews?: boolean;
}) {
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  return (
    <motion.div data-album-exit-item data-album-enter-item data-album-index={index}
      initial={animate && !restoringMobilePreviews ? { opacity: 0 } : false} animate={{ opacity: 1 }}
      transition={animate ? { duration: 0.24, delay: index * 0.24, ease: "easeOut" } : { duration: 0 }}>
      <MobileAlbumDetails album={album} captionExpanded={captionExpanded} onCaptionExpandedChange={setCaptionExpanded}
        editing={editingCaption} onEditingChange={setEditingCaption} onEditCaption={onEditCaption}
        onCaptionActionChange={onCaptionActionChange} animate={animate} />
      <DatedAlbumCard album={album} swapText={false} showCoverLoading mobileNavigation mobilePreview={{
        Link: AlbumLink,
        onOpen: () => onAlbumOpen(index),
        captionExpanded: captionExpanded || editingCaption,
      }} />
    </motion.div>
  );
}

function MobileAlbumQueue({ children, animate }: { children: ReactNode; animate: boolean }) {
  const [present, remove] = usePresence();
  const queue = useRef<HTMLDivElement>(null);
  const outgoingCards = useRef<HTMLElement[]>([]);
  useLayoutEffect(() => {
    if (present) return;
    const element = queue.current;
    const viewport = element?.closest(".album-date-view__viewport");
    if (!animate || !element || !viewport) return;
    const stage = element.parentElement;
    if (!stage) return;
    const bounds = viewport.getBoundingClientRect();
    const cards = Array.from(element.querySelectorAll<HTMLElement>(":scope > [data-album-exit-item]"))
      .filter((card) => {
        const rect = card.getBoundingClientRect();
        return rect.bottom > bounds.top && rect.top < bounds.bottom;
      });
    outgoingCards.current = cards;
    if (!cards.length) return;
    // Keep the outgoing viewport position while the incoming date starts at the top.
    const queueBounds = element.getBoundingClientRect();
    const stageBounds = stage.getBoundingClientRect();
    const top = queueBounds.top - stageBounds.top - viewport.scrollTop;
    const left = queueBounds.left - stageBounds.left - stage.clientLeft;
    element.style.position = "absolute";
    element.style.top = `${top}px`;
    element.style.left = `${left}px`;
    element.style.width = `${queueBounds.width}px`;
    viewport.scrollTop = 0;
    return () => {
      element.style.removeProperty("position");
      element.style.removeProperty("top");
      element.style.removeProperty("left");
      element.style.removeProperty("width");
    };
  }, [animate, present]);
  useEffect(() => {
    if (present) return;
    const cards = outgoingCards.current;
    if (!animate || !cards.length) { remove?.(); return; }
    const animations = cards.map((card, index) => card.animate(
      [{ opacity: getComputedStyle(card).opacity }, { opacity: 0 }],
      { duration: 300, delay: index * 150, fill: "forwards", easing: "ease-in-out" },
    ));
    animations[animations.length - 1].onfinish = () => remove?.();
    return () => animations.forEach((animation) => animation.cancel());
  }, [animate, present, remove]);
  return <div ref={queue} className="album-date-view__queue"
    inert={!present || undefined} aria-hidden={!present || undefined}>{children}</div>;
}

export function AlbumDateView({
  AlbumLink, today, selectedDate, onDateChange, albumDateCounts, albumHistory, albums, albumIndex, onAlbumIndexChange, onAlbumOpen,
  favoriteBusyAlbumId, onFavorite, onEditCaption, onCaptionActionChange, mobileNavigation, mobileBackground, revealFeaturedText, restoringMobilePreviews,
  onMobileVisibleIndexChange, onMobileLoadMore, mobileHasMore, mobileLoading, mobilePlaceholderCount,
  dateCountFailed, onRetryDateCount, pending, failed, fetching, paginationFailed, onRetry,
}: AlbumDateViewProps) {
  const { t } = useLocale();
  const motionEnabled = useAnimationStore((state) => state.enabled);
  const iconsEnabled = useAnimationStore((state) => state.iconsEnabled);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const animate = motionEnabled && !reducedMotion;
  const isPresent = useIsPresent();
  const swapText = Boolean(mobileNavigation && animate);
  const dateKey = selectedDate.getTime();
  const placeholderCount = Math.max(0, mobilePlaceholderCount ?? (mobileLoading ? 2 : 0));
  const showMobileHolders = useDelayedPlaceholder(Boolean(mobileNavigation && placeholderCount), String(dateKey));
  const cardKey = mobileNavigation ? undefined : dateKey;
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const pendingMotion = useRef<AlbumCarouselMotion | null>(null);
  const cancelMotion = useRef<(() => void) | null>(null);
  const pointerStart = useRef<{ id: number; x: number; y: number; index: number } | null>(null);
  const mobileTouchStart = useRef<{ id: number; x: number; y: number; index: number } | null>(null);
  const suppressClick = useRef(false);
  const mobilePosition = useRef({ dateKey, restored: false });
  const mobileAlbumFades = useRef<Animation[]>([]);
  const lastMobileWheel = useRef({ dateKey, time: -Infinity });
  const featured = albums[albumIndex];
  const next = albums[albumIndex + 1];
  const showError = !pending && failed && !featured;
  const showQueue = !showError && Boolean(mobileNavigation || pending || featured);
  const showPlaceholders = pending && !featured;
  const updateMobileVisibleIndex = (viewport: HTMLElement) => {
    const cards = viewport.querySelectorAll<HTMLElement>(".album-date-view__queue:not([inert]) [data-album-index]");
    const bounds = viewport.getBoundingClientRect();
    let closest: HTMLElement | undefined;
    let distance = Infinity;
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      const cardDistance = Math.abs((rect.top + rect.bottom) / 2 - (bounds.top + bounds.bottom) / 2);
      if (cardDistance < distance) {
        closest = card;
        distance = cardDistance;
      }
    }
    if (closest?.dataset.albumIndex === undefined) return -1;
    const index = Number(closest.dataset.albumIndex);
    onMobileVisibleIndexChange?.(index);
    return index;
  };
  const updateVisibleIndex = useRef(updateMobileVisibleIndex);
  updateVisibleIndex.current = updateMobileVisibleIndex;
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const viewport = stage?.parentElement;
    if (!mobileNavigation || !stage || !viewport) return;
    let lastCard: HTMLElement | null = null;
    const update = () => {
      if (mobilePosition.current.dateKey !== dateKey) mobilePosition.current = { dateKey, restored: false };
      if (!mobilePosition.current.restored) {
        const selected = stage.querySelector<HTMLElement>(
          `.album-date-view__queue:not([inert]) [data-album-index="${albumIndex}"]`,
        );
        if (selected) {
          mobilePosition.current.restored = true;
          const inset = Number.parseFloat(getComputedStyle(viewport).scrollPaddingBlockStart) || 0;
          viewport.scrollTop += selected.getBoundingClientRect().top - viewport.getBoundingClientRect().top - inset;
        }
      }
      const cards = stage.querySelectorAll<HTMLElement>(".album-date-view__queue:not([inert]) [data-album-exit-item]");
      const last = cards.item(cards.length - 1);
      if (last !== lastCard) {
        if (lastCard) observer.unobserve(lastCard);
        lastCard = last;
        if (lastCard) observer.observe(lastCard);
      }
      updateVisibleIndex.current(viewport);
    };
    const observer = new ResizeObserver(update);
    const mutations = new MutationObserver(update);
    observer.observe(viewport);
    observer.observe(stage);
    mutations.observe(stage, { childList: true, subtree: true });
    update();
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [mobileNavigation, albums, albumIndex, dateKey, showQueue]);

  useLayoutEffect(() => () => {
    mobileAlbumFades.current.forEach((animation) => animation.cancel());
    mobileAlbumFades.current = [];
  }, [animate, dateKey, mobileBackground]);

  useLayoutEffect(() => {
    const previous = pendingMotion.current;
    pendingMotion.current = null;
    if (previous && stageRef.current && overlayRef.current) {
      const cleanup = animateAlbumCarousel(stageRef.current, overlayRef.current, previous);
      cancelMotion.current = cleanup;
      return () => {
        cleanup();
        cancelMotion.current = null;
      };
    }
  }, [albumIndex, selectedDate, featured?.id, next?.id, animate]);

  const moveTo = (index: number) => {
    if (index === albumIndex || index < 0 || index >= albums.length) return;
    const stage = stageRef.current;
    const hasNextAtTarget = Boolean(albums[index + 1]);
    if (stage && animate && !mobileNavigation && Math.abs(index - albumIndex) === 1) {
      cancelMotion.current?.();
      pendingMotion.current = captureAlbumCarousel(stage, {
        hideQueue: !hasNextAtTarget,
        fadeCaptions: !mobileNavigation,
      });
    }
    if (!mobileNavigation && !hasNextAtTarget &&
      document.activeElement instanceof HTMLElement && document.activeElement.matches("button.album-date-card--compact")) {
      stage?.querySelector<HTMLElement>(".album-date-card__open")?.focus({ preventScroll: true });
    }
    onAlbumIndexChange(index);
  };

  const move = (direction: 1 | -1) => moveTo(albumIndex + direction);
  const scrollMobileAlbum = useCallback((index: number) => {
    const queue = stageRef.current?.querySelector(".album-date-view__queue:not([inert])");
    const target = queue?.querySelector<HTMLElement>(
      `[data-album-index="${index}"]`,
    );
    if (!target || index === albumIndex) return false;
    mobileAlbumFades.current.forEach((animation) => animation.cancel());
    mobileAlbumFades.current = [];
    target.scrollIntoView({ block: "start", behavior: "instant" });
    if (animate) {
      const current = queue?.querySelector(`[data-album-index="${albumIndex}"]`);
      const caption = target.querySelector(".album-date-card__caption:not(textarea)");
      const cover = target.querySelector<HTMLImageElement>(".album-date-card__preview img");
      const fade = (element: Element) => {
        mobileAlbumFades.current.push(element.animate(
          [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" },
        ));
      };
      if (caption && caption.textContent !== current?.querySelector(".album-date-card__caption:not(textarea)")?.textContent) {
        fade(caption);
      }
      if (cover && cover.src !== current?.querySelector<HTMLImageElement>(".album-date-card__preview img")?.src) {
        fade(cover);
      }
    }
    return true;
  }, [albumIndex, animate]);

  useEffect(() => {
    const viewport = stageRef.current?.parentElement;
    if (!mobileNavigation || mobileBackground || !viewport || !featured) return;

    const onWheel = (event: WheelEvent) => {
      if (!event.cancelable || event.ctrlKey || event.shiftKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)
        || (event.target instanceof Element
          && event.target.closest(".album-date-card__caption-section[data-expanded] .album-date-card__caption"))) return;

      event.preventDefault();
      const previous = lastMobileWheel.current;
      lastMobileWheel.current = { dateKey, time: event.timeStamp };
      // Momentum events belong to the same snap until the wheel goes idle.
      if (previous.dateKey === dateKey && event.timeStamp - previous.time < 150) return;

      const direction = event.deltaY > 0 ? 1 : -1;
      if (!scrollMobileAlbum(albumIndex + direction) && direction === 1 && mobileHasMore) onMobileLoadMore?.();
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [albumIndex, dateKey, featured, mobileBackground, mobileHasMore, mobileNavigation, onMobileLoadMore, scrollMobileAlbum]);

  const featuredCard = featured && (
    <DatedAlbumCard album={featured} swapText={swapText} showCoverLoading={!mobileNavigation} revealText={revealFeaturedText}
      dateKey={cardKey} mobileNavigation={mobileNavigation} mobileBackground={mobileBackground} headingOnly={mobileNavigation} action={{
      Link: AlbumLink,
      onOpen: () => onAlbumOpen(albumIndex),
      onFavorite: () => onFavorite(featured.id, featured.isFavorited),
      favoriteBusy: favoriteBusyAlbumId === featured.id,
      animateCounts: animate,
    }} />
  );
  const mobileHeadingText = (
    <div className="mobile-album-date-heading__summary">
      {featured ? <MobileAlbumOwnerAvatar key={featured.id} owner={featured.owner} inactive={mobileBackground} /> : (
        <span className="mobile-album-date-heading__owner-placeholder" aria-hidden="true">
          <UserRound size={16} />
        </span>
      )}
      <div className="mobile-album-date-heading__labels">
        <h2 className="album-date-card__name">{featured?.name ?? t("Album Name")}</h2>
        <MobileAlbumLocationByline album={featured} />
      </div>
    </div>
  );
  const mobileHeading = mobileNavigation && (
    <MobileAlbumHeading animate={animate} present={isPresent}>
      <div className="album-date-card__heading" data-favorited={featured?.isFavorited || undefined}>
        <div className="mobile-album-date-heading__text-clip mobile-album-date-heading__text-clip--summary">
          {animate ? <AnimatePresence initial={false} mode="popLayout">
            <motion.div key={featured?.id ?? "empty"} className="album-date-card__text"
              initial={{ y: "calc(-100% - 0.6em)" }} animate={{ y: "0%" }}
              exit={{ y: "calc(100% + 0.6em)" }} transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}>{mobileHeadingText}</motion.div>
          </AnimatePresence> : (
            <div className="album-date-card__text">{mobileHeadingText}</div>
          )}
        </div>
        {featured && (
          <>
            <span className="mobile-album-date-heading__favorite" aria-hidden="true">
              {favoriteBusyAlbumId === featured.id
                ? <LoaderCircle className="spinner__wheel" color="inherit" animate={false} />
                : <Heart size={20} color="inherit" fill={featured.isFavorited ? "currentColor" : "none"}
                    animateOnHover={false} animateOnTap={false} animateOnView={false} />}
            </span>
            <button type="button" className="mobile-album-date-heading__favorite-button"
              aria-label={t(featured.isFavorited ? "Remove from favorites" : "Add to favorites")}
              aria-pressed={featured.isFavorited} aria-busy={favoriteBusyAlbumId === featured.id || undefined}
              disabled={favoriteBusyAlbumId === featured.id} inert={mobileBackground || undefined}
              data-press-motion="button" onClick={() => onFavorite(featured.id, featured.isFavorited)} />
          </>
        )}
      </div>
    </MobileAlbumHeading>
  );
  const nextCard = next && (
    <>
      <h2 className="album-date-view__queue-title">{t("Next Album")}</h2>
      <DatedAlbumCard key={cardKey} album={next} swapText={swapText} showCoverLoading
        mobileNavigation={mobileNavigation} onAdvance={() => move(1)} />
    </>
  );
  return (
    <>
      {mobileHeading}
      <AlbumDateBar today={today} selectedDate={selectedDate} albumDateCounts={albumDateCounts} albumHistory={albumHistory} animate={animate} mobileNavigation={mobileNavigation}
        onDateChange={(date) => {
          if (mobileNavigation && date.getTime() === startOfDay(selectedDate).getTime()) {
            scrollMobileAlbum(0);
          }
          else onDateChange(date);
        }} />
      {showPlaceholders && <span className="sr-only" role="status">{t("Loading albums...")}</span>}
      {mobileNavigation && dateCountFailed && <ErrorState message={t("Could not load album count.")} onRetry={onRetryDateCount} />}
      <div className="album-date-view__viewport" aria-busy={pending || fetching || mobileLoading || undefined}
        data-frame-loading={pending || mobileLoading || undefined}
        onScroll={(event) => {
          if (!mobileNavigation) return;
          const viewport = event.currentTarget;
          const visibleIndex = updateMobileVisibleIndex(viewport);
          if (viewport.scrollTop > 0 && (visibleIndex === albums.length - 1 ||
            viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 160))
            onMobileLoadMore?.();
        }}>
        {mobileNavigation && paginationFailed && <ErrorState message={t("Could not load albums.")} onRetry={onRetry} />}
        <div className="album-date-view__body" ref={stageRef} data-has-queue={showQueue || undefined}
          data-icon-motion={iconsEnabled || undefined}
          onTouchStart={(event) => {
            mobileTouchStart.current = null;
            if (!mobileNavigation || event.touches.length !== 1) return;
            const touch = event.touches[0];
            mobileTouchStart.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY, index: albumIndex };
          }}
          onTouchEnd={(event) => {
            const start = mobileTouchStart.current;
            mobileTouchStart.current = null;
            if (!start || event.touches.length) return;
            const touch = Array.from(event.changedTouches).find((item) => item.identifier === start.id);
            if (!touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dy) < 40 || Math.abs(dy) <= Math.abs(dx)) return;
            suppressClick.current = true;
            scrollMobileAlbum(start.index + (dy < 0 ? 1 : -1));
          }}
          onTouchCancel={() => { mobileTouchStart.current = null; }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            if (mobileNavigation) {
              if (scrollMobileAlbum(albumIndex + (event.key === "ArrowDown" ? 1 : -1))) {
                event.preventDefault();
              }
              return;
            }
            event.preventDefault();
            move(event.key === "ArrowUp" ? 1 : -1);
          }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || (!featured && !mobileNavigation)) return;
            suppressClick.current = false;
            pointerStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY, index: albumIndex };
          }}
          onPointerMove={(event) => {
            const start = pointerStart.current;
            if (start?.id !== event.pointerId) return;
            const dx = Math.abs(event.clientX - start.x);
            const dy = Math.abs(event.clientY - start.y);
            const capture = mobileNavigation
              ? event.pointerType !== "touch" && dy > dx
              : dy > dx;
            if (Math.max(dx, dy) > 10 && capture &&
              !event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.setPointerCapture(event.pointerId);
            }
          }}
          onPointerUp={(event) => {
            const start = pointerStart.current;
            if (start?.id !== event.pointerId) return;
            pointerStart.current = null;
            const dy = event.clientY - start.y;
            const dx = event.clientX - start.x;
            suppressClick.current = Math.hypot(dx, dy) > 10;
            if (Math.abs(dy) < 40 || Math.abs(dy) <= Math.abs(dx)) return;
            if (mobileNavigation) {
              if (event.pointerType !== "touch") scrollMobileAlbum(start.index + (dy < 0 ? 1 : -1));
              return;
            }
            move(dy < 0 ? 1 : -1);
          }}
          onPointerCancel={() => { pointerStart.current = null; }}
          onLostPointerCapture={(event) => {
            if (event.target === event.currentTarget) pointerStart.current = null;
          }}
          onClickCapture={(event) => {
            if (!suppressClick.current || event.detail === 0) return;
            event.preventDefault();
            event.stopPropagation();
          }}>
          {mobileNavigation && featuredCard}
          {pending ? !mobileNavigation && showPlaceholders && <AlbumFramePlaceholder /> : showError ? (
            <ErrorState message={t("Could not load albums.")} onRetry={onRetry} />
          ) : !featured && !mobileNavigation ? (
            <EmptyState title="No albums yet" hint="Use New album to organize your media into collections." />
          ) : !mobileNavigation && featuredCard}
          {mobileNavigation ? <AnimatePresence>
            {showQueue && <MobileAlbumQueue key={dateKey} animate={animate}>
              {mobileLoading ? showMobileHolders && Array.from({ length: placeholderCount }, (_, index) =>
                <div key={`loading-${dateKey}-${index}`} data-album-exit-item data-loading-holder="">
                  <AlbumFramePlaceholder compact />
                </div>) : albums.map((album, index) =>
                <MobileAlbumQueueItem key={album.id} album={album} index={index} AlbumLink={AlbumLink}
                  onAlbumOpen={onAlbumOpen} onEditCaption={onEditCaption} onCaptionActionChange={onCaptionActionChange}
                  animate={animate} restoringMobilePreviews={restoringMobilePreviews} />)}
              {!mobileLoading && showMobileHolders && Array.from({ length: placeholderCount }, (_, index) =>
                <div key={`remaining-${dateKey}-${index}`} data-album-exit-item data-loading-holder="">
                  <AlbumFramePlaceholder compact />
                </div>)}
              {mobileHasMore && <button type="button" className="album-date-view__load-more"
                disabled={fetching} onClick={onMobileLoadMore}>{t(fetching ? "Loading albums..." : "Load more")}</button>}
            </MobileAlbumQueue>}
          </AnimatePresence> : showQueue && <div className="album-date-view__queue">
            {pending ? showPlaceholders && <AlbumFramePlaceholder compact /> : nextCard}
          </div>}
          <div ref={overlayRef} className="album-date-view__motion" aria-hidden="true" inert />
        </div>
      </div>
    </>
  );
}
