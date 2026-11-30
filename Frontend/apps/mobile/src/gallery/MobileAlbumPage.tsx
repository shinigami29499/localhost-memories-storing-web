import * as Tabs from "@radix-ui/react-tabs";
import { Highlight, HighlightItem } from "@animate-ui/react/primitives/effects/highlight";
import { motion } from "motion/react";
import { Eye, Image as ImageFilterIcon, LayoutGrid, Navigation, Send, Video as VideoFilterIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Plus } from "@/components/animate-ui/icons/plus";
import { PencilLine } from "@/components/animate-ui/icons/pencil-line";
import { Button, EmptyState, ErrorState, IconButton, SheetHandle, showToast } from "@/components/ui";
import { PageDataPlaceholder } from "@/components/ui/PageDataPlaceholder";
import { useLocale } from "@/context/LocaleContext";
import { albumKeys, useAlbum, useInvalidateAlbums } from "@/features/albums/hooks/useAlbums";
import { useAlbumUpload } from "@/features/albums/hooks/useAlbumUpload";
import { albumService } from "@/features/albums/services/albumService";
import type { Album } from "@/features/albums/types";
import type { MediaKindFilter } from "@/features/media/types";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { albumDayKey } from "@/pages/albums/useAlbumsPage";
import { ApiError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useAnimationStore } from "@/store/animationStore";
import { hasMobileBackHistory, useMobilePageFade } from "../layout/mobilePageNavigation";
import { MobileMenuActionContext, type DetailMenuAction } from "../layout/MobileMenuAction";
import { MobileAlbumMasonryGallery } from "./MobileAlbumMasonryGallery";
import { MobileAlbumLocationMap } from "./MobileAlbumLocationMap";
import { MobileConfirmationDialog } from "./MobileConfirmationDialog";
import "./mobile-album-detail.css";
import "./mobile-gallery-shared.css";

export function MobileAlbumPage() {
  const { albumId } = useParams<{ albumId: string }>();
  const { t } = useLocale();
  const album = useAlbum(albumId);
  const pageFade = useMobilePageFade();
  const [skipSheetEntrance] = useState(() => Boolean(pageFade));
  const { canUpload, uploadInput, uploadFiles } = useAlbumUpload(album.isSuccess ? album.data : undefined);
  const openUploadPicker = useCallback(() => uploadInput.current?.click(), [uploadInput]);

  return (
    <div className="mobile-album-page" data-skip-sheet-entrance={skipSheetEntrance || undefined}>
      {canUpload && <input ref={uploadInput} type="file" accept="image/*,video/*" multiple hidden onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        void uploadFiles(files);
      }} />}
      {album.isPending ? (
        <main className="gallery-page album-page mobile-content-placeholder--album-detail">
          <PageDataPlaceholder layout="cards" label={t("Loading album...")} count={1} />
        </main>
      ) : album.isError ? (
        <main className="gallery-page album-page">
          <div className="gallery-page__content">
            <div className="gallery-page__inner">
              {album.error instanceof ApiError && album.error.status === 404 ? (
                <EmptyState title="Album not found" />
              ) : (
                <ErrorState message={t("Could not load this album.")} onRetry={() => void album.refetch()} />
              )}
            </div>
          </div>
        </main>
      ) : (
        <MobileAlbumDetail key={album.data.id} album={album.data} onAddMedia={canUpload ? openUploadPicker : undefined} />
      )}
    </div>
  );
}

function MobileAlbumDetail({ album, onAddMedia }: { album: Album; onAddMedia?: () => void }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { state } = useLocation();
  const card = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const closing = useRef(false);
  const exitAnimation = useRef<Animation | null>(null);
  const suppressClick = useRef(false);
  const viewerId = useAuthStore((state) => state.user?.id);
  const isOwner = viewerId === album.owner.id;
  const invalidateAlbums = useInvalidateAlbums();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("gallery");
  const [mediaFilter, setMediaFilter] = useState<MediaKindFilter | undefined>();
  const motionEnabled = useAnimationStore((state) => state.enabled);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [editingLocation, setEditingLocation] = useState(false);
  const [closingLocation, setClosingLocation] = useState(false);
  const [locationOrigin, setLocationOrigin] = useState<DOMRect | null>(null);
  const [locationTrigger, setLocationTrigger] = useState<HTMLButtonElement | null>(null);
  const [savingLocation, setSavingLocation] = useState(false);
  const [requestingLocation, setRequestingLocation] = useState(false);
  const inGallery = activeTab === "gallery";
  const locationActionLabel = isOwner ? album.location ? "Navigate" : "Add location"
    : album.location ? "View" : "Request";
  const locationActionIcon = !isOwner ? album.location ? <Eye size={24} /> : <Send size={24} />
    : album.location ? <Navigation size={24} /> : <Plus animateOnHover animateOnTap={false} />;
  const showLocationEdit = !inGallery && isOwner && Boolean(album.location);
  const filterLabel = mediaFilter === undefined ? "All" : mediaFilter === "video" ? "Videos" : "Images";
  const nextFilterLabel = mediaFilter === undefined ? "Videos" : mediaFilter === "video" ? "Images" : "All";
  const cycleMediaFilter = useCallback(() => setMediaFilter((current) => current === undefined ? "video" : current === "video" ? "image" : undefined), []);
  const returnDate = albumDayKey(album);
  const fromAlbumDate = state?.fromAlbumDate === true;
  const hasDateBackground = Boolean(state?.albumDateSource);
  const menuAction = useContext(MobileMenuActionContext);
  const setDetailAction = menuAction?.setDetailAction;
  const menuButton = menuAction?.buttonRef;
  const getLocationActionBounds = useCallback(() =>
    footerRef.current?.querySelector(".mobile-album-detail__add")?.getBoundingClientRect() ?? null, []);
  const openLocationEditor = useCallback((trigger: HTMLButtonElement | null) => {
    setLocationOrigin(getLocationActionBounds());
    setLocationTrigger(trigger);
    setEditingLocation(true);
  }, [getLocationActionBounds]);
  const editLocationLabel = t("Edit location");
  const filterActionLabel = t("Media filter: {current}. Activate to show {next}.", {
    current: t(filterLabel), next: t(nextFilterLabel),
  });
  useLayoutEffect(() => {
    if (!hasDateBackground || !setDetailAction) return;
    const action: DetailMenuAction = showLocationEdit ? {
      label: editLocationLabel, onClick: () => openLocationEditor(menuButton?.current ?? null),
      busy: false, hidden: false, icon: "edit-location",
    } : {
      label: filterActionLabel, onClick: cycleMediaFilter, busy: false, hidden: !inGallery,
      icon: mediaFilter === undefined ? "filter-all" : mediaFilter === "video" ? "filter-video" : "filter-image",
    };
    setDetailAction(action);
    return () => setDetailAction((current) => current === action ? null : current);
  }, [hasDateBackground, inGallery, setDetailAction, filterActionLabel, cycleMediaFilter, mediaFilter,
    showLocationEdit, menuButton, openLocationEditor, editLocationLabel]);
  const [footerTarget, setFooterTarget] = useState<HTMLElement | null>(null);
  const navigateToLocation = () => {
    if (!album.location) return;
    const { latitude, longitude } = album.location;
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`, "_blank", "noopener,noreferrer");
  };
  useLayoutEffect(() => {
    if (hasDateBackground) setFooterTarget(document.querySelector<HTMLElement>(".mobile-bottom-slot"));
  }, [hasDateBackground]);
  const returnToAlbumDate = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const leave = () => {
      if (fromAlbumDate && hasMobileBackHistory()) {
        void navigate(-1);
      } else {
        const search = returnDate ? `?date=${encodeURIComponent(returnDate)}` : "";
        void navigate({ pathname: "/album", search }, { replace: true });
      }
    };
    const sheet = card.current;
    if (!sheet || !useAnimationStore.getState().enabled
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      leave();
      return;
    }
    const transform = getComputedStyle(sheet).transform;
    sheet.dataset.closing = "true";
    sheet.inert = true;
    if (footerRef.current) footerRef.current.inert = true;
    sheet.dispatchEvent(new CustomEvent("mobile-album-closing", { bubbles: true, detail: { date: returnDate } }));
    delete sheet.dataset.dragging;
    exitAnimation.current = sheet.animate(
      [{ transform }, { transform: `translateY(${sheet.offsetHeight}px)` }],
      { duration: 200, easing: "cubic-bezier(.4, 0, 1, 1)", fill: "forwards" },
    );
    exitAnimation.current.onfinish = leave;
  }, [fromAlbumDate, navigate, returnDate]);

  useEffect(() => () => {
    if (exitAnimation.current) {
      exitAnimation.current.onfinish = null;
      exitAnimation.current.cancel();
    }
  }, []);

  useEffect(() => {
    const element = card.current;
    if (!element) return;
    const sheet = element;
    let start: { clientX: number; clientY: number } | undefined;
    let pointerId: number | undefined;
    let claimed = false;
    let handleStart = false;
    let startedAt = 0;
    let dragging = false;

    function cancelTouch(resetSheet = true) {
      if (resetSheet && dragging && !closing.current) {
        delete sheet.dataset.dragging;
        sheet.style.transform = "";
      }
      start = undefined;
      claimed = false;
      handleStart = false;
      dragging = false;
    }

    function startGesture(target: EventTarget | null, point: { clientX: number; clientY: number }) {
      cancelTouch();
      suppressClick.current = false;
      if (closing.current || !(target instanceof Element)
        || target.closest("dialog, .mobile-album-detail__footer, .mobile-album-location")) return;
      const panel = target.closest(".mobile-album-detail__tab-panel");
      if (!panel || panel.scrollTop <= 0) {
        start = { clientX: point.clientX, clientY: point.clientY };
        handleStart = Boolean(target.closest(".mobile-album-detail__handle"));
        startedAt = performance.now();
      }
    }

    function moveGesture(point: { clientX: number; clientY: number }) {
      if (!start || closing.current) return false;
      if (!claimed) {
        const x = Math.abs(point.clientX - start.clientX);
        const y = point.clientY - start.clientY;
        if (Math.max(x, Math.abs(y)) < 6) return y > x;
        if (y <= x) {
          cancelTouch();
          return false;
        }
        claimed = true;
        dragging = handleStart && performance.now() - startedAt >= 200;
        if (dragging) sheet.dataset.dragging = "true";
      }
      suppressClick.current = true;
      if (dragging) {
        const distance = Math.max(0, point.clientY - start.clientY);
        sheet.style.transform = `translateY(${Math.min(distance, sheet.offsetHeight)}px)`;
      }
      return true;
    }

    function endGesture(point?: { clientX: number; clientY: number }) {
      if (start && claimed && point) {
        const x = Math.abs(point.clientX - start.clientX);
        const y = point.clientY - start.clientY;
        if (dragging) {
          if (y > sheet.offsetHeight / 2) {
            returnToAlbumDate();
            cancelTouch(false);
            return;
          }
        } else if (y >= 48 && y > x) {
          returnToAlbumDate();
        }
      }
      cancelTouch();
    }

    function startTouch(event: TouchEvent) {
      if (event.touches.length !== 1) {
        cancelTouch();
        return;
      }
      startGesture(event.target, event.touches[0]);
    }

    function moveTouch(event: TouchEvent) {
      if (!event.cancelable || event.touches.length !== 1) {
        cancelTouch();
        return;
      }
      if (moveGesture(event.touches[0])) event.preventDefault();
    }

    function endTouch(event: TouchEvent) {
      if (claimed && event.cancelable) event.preventDefault();
      endGesture(event.changedTouches[0]);
    }

    function startPointer(event: PointerEvent) {
      if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0) return;
      pointerId = event.pointerId;
      startGesture(event.target, event);
    }

    function movePointer(event: PointerEvent) {
      if (event.pointerId !== pointerId) return;
      if (moveGesture(event)) {
        event.preventDefault();
        if (claimed) sheet.setPointerCapture(event.pointerId);
      }
    }

    function endPointer(event: PointerEvent) {
      if (event.pointerId !== pointerId) return;
      if (claimed) event.preventDefault();
      endGesture(event);
      pointerId = undefined;
    }

    function cancelGesture() {
      cancelTouch();
      pointerId = undefined;
    }

    function back(event: Event) {
      event.preventDefault();
      returnToAlbumDate();
    }

    sheet.addEventListener("touchstart", startTouch, { passive: true });
    sheet.addEventListener("touchmove", moveTouch, { passive: false });
    sheet.addEventListener("touchend", endTouch);
    sheet.addEventListener("touchcancel", cancelGesture);
    sheet.addEventListener("pointerdown", startPointer);
    sheet.addEventListener("pointermove", movePointer);
    sheet.addEventListener("pointerup", endPointer);
    sheet.addEventListener("pointercancel", cancelGesture);
    sheet.addEventListener("mobile-album-back", back);
    return () => {
      sheet.removeEventListener("touchstart", startTouch);
      sheet.removeEventListener("touchmove", moveTouch);
      sheet.removeEventListener("touchend", endTouch);
      sheet.removeEventListener("touchcancel", cancelGesture);
      sheet.removeEventListener("pointerdown", startPointer);
      sheet.removeEventListener("pointermove", movePointer);
      sheet.removeEventListener("pointerup", endPointer);
      sheet.removeEventListener("pointercancel", cancelGesture);
      sheet.removeEventListener("mobile-album-back", back);
      cancelTouch();
    };
  }, [returnToAlbumDate]);

  const footer = (
    <footer ref={footerRef} className="mobile-album-detail__footer" data-visible
      data-gallery-filter={inGallery || undefined} data-location-edit={showLocationEdit || undefined}
      data-album-fixed={hasDateBackground || undefined}>
      {!hasDateBackground && (
        <IconButton shape="circle" size="fab" className="mobile-album-detail__filter btn--primary"
          data-gallery-filter={!showLocationEdit || undefined} data-location-edit={showLocationEdit || undefined}
          aria-label={showLocationEdit ? editLocationLabel : filterActionLabel}
          inert={!inGallery && !showLocationEdit}
          onClick={showLocationEdit ? (event) => openLocationEditor(event.currentTarget) : cycleMediaFilter}>
          <span className="mobile-menu-bar__action-icons" aria-hidden="true">
            <span className="mobile-menu-bar__filter">
              {mediaFilter === undefined ? <LayoutGrid /> : mediaFilter === "video" ? <VideoFilterIcon /> : <ImageFilterIcon />}
            </span>
            <span className="mobile-menu-bar__edit-location">
              <PencilLine size={24} animateOnHover animateOnTap={false} />
            </span>
          </span>
        </IconButton>
      )}
      {(onAddMedia || !inGallery) && <Button type="button" className="mobile-album-detail__add"
        aria-label={t(inGallery ? "Add media" : locationActionLabel)} onClick={inGallery ? onAddMedia : (event) => {
          if (!isOwner && !album.location) {
            setRequestingLocation(true);
          } else if (isOwner && album.location) {
            navigateToLocation();
          } else {
            openLocationEditor(event.currentTarget);
          }
        }}>
        <span className="mobile-album-detail__add-content" aria-hidden="true">
          {onAddMedia && <span className="mobile-album-detail__add-label" data-gallery>
            <span className="mobile-album-detail__add-icon"><Plus animateOnHover animateOnTap={false} /></span>
            <span>{t("Add media")}</span>
          </span>}
          <span className="mobile-album-detail__add-label" data-location>
            <span className="mobile-album-detail__add-icon">{locationActionIcon}</span>
            <span>{t(locationActionLabel)}</span>
          </span>
        </span>
      </Button>}
    </footer>
  );

  return (
    <main className="gallery-page album-page mobile-album-detail" aria-labelledby="mobile-album-title">
      <Tabs.Root value={activeTab} activationMode="manual" asChild onValueChange={setActiveTab}>
        <section ref={card} className="mobile-album-detail__card" data-upload
          onClickCapture={(event) => {
            if (suppressClick.current && event.detail !== 0) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}>
          <div className="mobile-album-detail__card-content">
            <button type="button" className="mobile-album-detail__handle" aria-label={t("Back to Albums")}
              onClick={returnToAlbumDate}>
              <SheetHandle />
            </button>
            <Tabs.List className="mobile-album-detail__tabs" aria-label={album.name}>
              <Highlight value={activeTab} controlledItems mode="parent" click={false}
                boundsOffset={{ top: -1, left: -1 }}
                transition={motionEnabled && !reducedMotion ? undefined : { duration: 0 }}
                containerClassName="mobile-album-detail__tab-list" className="mobile-album-detail__tab-highlight">
                <HighlightItem value="gallery" asChild><Tabs.Trigger value="gallery">{t("Gallery")}</Tabs.Trigger></HighlightItem>
                <HighlightItem value="location" asChild><Tabs.Trigger value="location">{t("Location")}</Tabs.Trigger></HighlightItem>
              </Highlight>
            </Tabs.List>
            <Tabs.Content value="gallery" asChild forceMount>
              <motion.div className="mobile-album-detail__tab-panel" layoutScroll>
                <MobileAlbumMasonryGallery albumId={album.id} mediaCount={album.mediaCount} active={inGallery} mediaKind={mediaFilter} />
              </motion.div>
            </Tabs.Content>
            <Tabs.Content value="location" className="mobile-album-detail__tab-panel mobile-album-detail__tab-panel--location">
              {album.location && !editingLocation && <MobileAlbumLocationMap location={album.location} owner={album.owner} editing={false} />}
            </Tabs.Content>
          </div>
          {!hasDateBackground && footer}
        </section>
      </Tabs.Root>
      {hasDateBackground && footerTarget && createPortal(footer, footerTarget)}
      {editingLocation && <MobileAlbumLocationMap location={album.location ?? null} owner={album.owner} editing readOnly={!isOwner}
        onNavigate={navigateToLocation} saving={savingLocation} origin={locationOrigin} getReturnBounds={getLocationActionBounds}
        returnFocus={locationTrigger}
        closing={closingLocation} exitAction={{ label: t(locationActionLabel), icon: locationActionIcon }} hasExitSideAction={showLocationEdit}
        onClose={() => setClosingLocation(true)}
        onExited={() => {
          setEditingLocation(false);
          setClosingLocation(false);
        }}
        onConfirm={(location) => {
          setSavingLocation(true);
          void albumService.update(album.id, {
            name: album.name, previewMediaId: album.customPreviewMediaId, location,
          }).then((updated) => {
            queryClient.setQueryData(albumKeys.detail(album.id), updated);
            setClosingLocation(true);
            void invalidateAlbums().catch(() => showToast.error(t("Could not load albums.")));
          }).catch((error: unknown) => {
            showToast.error(error instanceof ApiError ? error.message : t("Could not complete this action. Please retry."));
          }).finally(() => setSavingLocation(false));
        }} />}
      {requestingLocation && <MobileConfirmationDialog title="Request album location" confirmLabel="Confirm"
        onClose={() => setRequestingLocation(false)}
        onConfirm={async () => {
          await albumService.requestLocation(album.id);
          return () => showToast.success(t("Location request sent."));
        }}>
        <p>{t("Ask the owner to add a location to {album}?", { album: album.name })}</p>
      </MobileConfirmationDialog>}
    </main>
  );
}
