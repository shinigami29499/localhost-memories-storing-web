import * as Tabs from "@radix-ui/react-tabs";
import { SwappingText } from "@animate-ui/react/primitives/texts/swapping";
import { useQueryClient } from "@tanstack/react-query";
import { Globe, Lock } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { useParams } from "react-router-dom";
import { Plus } from "@/components/animate-ui/icons/plus";
import { Button, EmptyState, ErrorState, SheetHandle } from "@/components/ui";
import { PageDataPlaceholder } from "@/components/ui/PageDataPlaceholder";
import { LoadingImage } from "@/components/ui/LoadingImage";
import { useLocale } from "@/context/LocaleContext";
import { AlbumLocationPin } from "@/features/albums/components/AlbumLocationPin";
import "@/features/albums/components/album-cover-overlay.css";
import { albumKeys, useAlbum, useInvalidateAlbums } from "@/features/albums/hooks/useAlbums";
import { useAlbumUpload } from "@/features/albums/hooks/useAlbumUpload";
import { albumService } from "@/features/albums/services/albumService";
import type { Album } from "@/features/albums/types";
import { ApiError } from "@/services/api";
import { useAuthStore } from "@/store/authStore";
import { useAnimationStore } from "@/store/animationStore";
import { mediaPreviewUrl } from "@/utils/media";
import { MobileAlbumCaptionDialog } from "./MobileAlbumCaptionDialog";
import { MobileAlbumMasonryGallery } from "./MobileAlbumMasonryGallery";
import { useMobileAlbumCoverContrast } from "./useMobileAlbumCoverContrast";
import "./mobile-album-detail.css";
import "./mobile-gallery-shared.css";

export function MobileAlbumPage() {
  const { albumId } = useParams<{ albumId: string }>();
  const { t } = useLocale();
  const album = useAlbum(albumId);
  const { canUpload, uploadInput, uploadFiles } = useAlbumUpload(album.isSuccess ? album.data : undefined);
  const openUploadPicker = useCallback(() => uploadInput.current?.click(), [uploadInput]);

  return (
    <div className="mobile-album-page">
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
                <EmptyState title="Album not found" hint="It may be private or deleted." />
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
  const viewerId = useAuthStore((state) => state.user?.id);
  const isOwner = viewerId === album.owner.id;
  const animate = useAnimationStore((state) => state.enabled);
  const reducedMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const invalidateAlbums = useInvalidateAlbums();
  const [activeTab, setActiveTab] = useState("about");
  const [galleryVisited, setGalleryVisited] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  const [actionHidden, setActionHidden] = useState(false);
  const [coverCollapsed, setCoverCollapsed] = useState(false);
  const card = useRef<HTMLElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const suppressCardClick = useRef(false);
  const cover = useRef<HTMLElement>(null);
  const aboutPanel = useRef<HTMLDivElement>(null);
  const coverUrl = album.previewMediaId ? mediaPreviewUrl(album.previewMediaId) : undefined;
  useMobileAlbumCoverContrast(cover, coverUrl);
  const VisibilityIcon = album.isPublic ? Globe : Lock;
  const actionLabel = activeTab === "location" ? "Add location" : activeTab === "gallery" ? "Add media"
    : album.caption?.trim() ? "Edit caption" : "Add caption";
  const actionAvailable = activeTab === "about" ? isOwner
    : activeTab === "location"
      ? true
    : activeTab === "gallery" && Boolean(onAddMedia);
  const actionDisabled = activeTab === "location";

  useEffect(() => {
    const sheet = card.current;
    if (!sheet) return;
    let start: Touch | null = null;
    let claimed = false;
    let canExpand = false;

    function startTouch(event: TouchEvent) {
      const target = event.target;
      start = null;
      claimed = false;
      if (event.touches.length !== 1 || !(target instanceof Element) || target.closest("dialog")) return;
      start = event.touches[0];
      suppressCardClick.current = false;
      const panel = target.closest(".mobile-album-detail__tab-panel");
      canExpand = !panel || panel.scrollTop <= 0;
    }

    function moveTouch(event: TouchEvent) {
      if (!start) return;
      if (!event.cancelable || event.touches.length !== 1) {
        start = null;
        return;
      }
      if (!claimed) {
        const { clientX, clientY } = event.touches[0];
        const x = Math.abs(clientX - start.clientX);
        const y = clientY - start.clientY;
        if (Math.max(x, Math.abs(y)) < 6) return;

        // A downward swipe in a scrolled panel should reach the top before it expands the cover.
        claimed = Math.abs(y) > x && (coverCollapsed ? y > 0 && canExpand : y < 0);
        if (!claimed) {
          start = null;
          return;
        }
        suppressCardClick.current = true;
      }
      event.preventDefault();
    }

    function endTouch(event: TouchEvent) {
      if (start && claimed) {
        const y = event.changedTouches[0].clientY - start.clientY;
        if (coverCollapsed ? y >= 32 : y <= -32) {
          setCoverCollapsed(!coverCollapsed);
        }
      }
      start = null;
    }

    function cancelTouch() {
      start = null;
    }

    sheet.addEventListener("touchstart", startTouch, { passive: true });
    sheet.addEventListener("touchmove", moveTouch, { passive: false });
    sheet.addEventListener("touchend", endTouch);
    sheet.addEventListener("touchcancel", cancelTouch);
    return () => {
      sheet.removeEventListener("touchstart", startTouch);
      sheet.removeEventListener("touchmove", moveTouch);
      sheet.removeEventListener("touchend", endTouch);
      sheet.removeEventListener("touchcancel", cancelTouch);
    };
  }, [activeTab, coverCollapsed]);

  function startCoverSwipe(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0) return;
    if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target) || event.target.closest("dialog")) return;
    swipeStart.current = { x: event.clientX, y: event.clientY };
    suppressCardClick.current = false;
    event.target.setPointerCapture(event.pointerId);
  }

  function finishCoverSwipe(event: PointerEvent<HTMLElement>) {
    const start = swipeStart.current;
    if (event.pointerType === "touch" || !event.isPrimary || !start) return;
    swipeStart.current = null;
    const x = Math.abs(event.clientX - start.x);
    const y = event.clientY - start.y;
    suppressCardClick.current = Math.max(x, Math.abs(y)) >= 12;
    if (Math.abs(y) >= 32 && Math.abs(y) > x) {
      setCoverCollapsed(y < 0);
    }
  }

  async function saveCaption(caption: string) {
    const updatedAlbum = await albumService.updateCaption(album.id, caption);
    queryClient.setQueryData(albumKeys.detail(album.id), updatedAlbum);
    void invalidateAlbums();
  }

  return (
    <main className="gallery-page album-page mobile-album-detail" data-cover-collapsed={coverCollapsed || undefined}
      aria-labelledby="mobile-album-title">
      <div className="mobile-album-detail__body">
        <header ref={cover} className="mobile-album-detail__cover">
          <div className="mobile-album-detail__cover-preview">
            {coverUrl && (
              <LoadingImage key={coverUrl} className="mobile-album-detail__cover-image"
                crossOrigin="anonymous" src={coverUrl} alt="" fetchPriority="high" />
            )}
          </div>
          <div className="mobile-album-detail__cover-text album-cover-overlay album-cover-overlay--dark-bottom-shadow">
            {coverUrl && <img className="mobile-album-detail__cover-backdrop" src={coverUrl} alt="" aria-hidden="true" />}
            <h1 id="mobile-album-title" className="mobile-album-detail__title">{album.name}</h1>
            <p className="mobile-album-detail__byline">
              <span>
                <VisibilityIcon aria-hidden="true" />
                {t(album.isPublic ? "Public" : "Private")}
              </span>
              <span aria-hidden="true">|</span>
              <span className="mobile-album-detail__location">
                <AlbumLocationPin />
                {t("Hanoi, Vietnam")}
              </span>
            </p>
          </div>
        </header>
        <Tabs.Root value={activeTab} activationMode="manual" asChild onValueChange={(tab) => {
          setActiveTab(tab);
          setActionHidden(false);
          if (aboutPanel.current) aboutPanel.current.scrollTop = 0;
          if (tab === "gallery") setGalleryVisited(true);
        }}>
          <section ref={card} className="mobile-album-detail__card" data-upload={actionAvailable || undefined}
            onPointerDown={startCoverSwipe} onPointerUp={finishCoverSwipe}
            onLostPointerCapture={(event) => {
              if (event.pointerType !== "touch") swipeStart.current = null;
            }}
            onDragStart={(event) => {
              if (event.target instanceof HTMLImageElement && event.currentTarget.contains(event.target)
                && !event.target.closest("dialog")) {
                event.preventDefault();
              }
            }}
            onClickCapture={(event) => {
              if (event.detail === 0 || !suppressCardClick.current) return;
              if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)
                || event.target.closest("dialog")) return;
              event.preventDefault();
              event.stopPropagation();
              suppressCardClick.current = false;
            }}>
            <div className="mobile-album-detail__card-content">
              <button type="button" className="mobile-album-detail__handle"
                aria-label={t(coverCollapsed ? "Expand album cover" : "Collapse album cover")}
                onClick={() => setCoverCollapsed((collapsed) => !collapsed)}>
                <SheetHandle />
              </button>
              <Tabs.List className="mobile-album-detail__tabs" data-active-tab={activeTab} aria-label={album.name}>
                <Tabs.Trigger value="about">{t("About")}</Tabs.Trigger>
                <Tabs.Trigger value="location">{t("Location")}</Tabs.Trigger>
                <Tabs.Trigger value="gallery">{t("Gallery")}</Tabs.Trigger>
                <span className="mobile-album-detail__tab-underline" aria-hidden="true" />
              </Tabs.List>
              <Tabs.Content ref={aboutPanel} value="about" forceMount
                className="mobile-album-detail__tab-panel mobile-album-detail__about"
                onScroll={(event) => {
                  if (activeTab === "about") setActionHidden(event.currentTarget.scrollTop > 32);
                }}>
                <section className="mobile-album-detail__about-section" aria-label={t("Album caption")}>
                  <p className="mobile-album-detail__caption">{album.caption?.trim() || t("No caption yet.")}</p>
                </section>
              </Tabs.Content>
              <Tabs.Content value="location" className="mobile-album-detail__tab-panel" />
              <Tabs.Content value="gallery" asChild forceMount>
                <motion.div className="mobile-album-detail__tab-panel" layoutScroll>
                  {galleryVisited && (
                    <MobileAlbumMasonryGallery albumId={album.id} mediaCount={album.mediaCount}
                      active={activeTab === "gallery"} />
                  )}
                </motion.div>
              </Tabs.Content>
            </div>
            <footer className="mobile-album-detail__footer"
              data-visible={actionAvailable || undefined}
              data-hidden={actionAvailable && actionHidden || undefined}
              inert={!actionAvailable || actionHidden} aria-hidden={!actionAvailable || actionHidden}>
                <Button type="button" className="mobile-album-detail__add"
                  data-mobile-menu-action={actionAvailable && !actionHidden ? "expanded" : undefined}
                  aria-label={t(actionLabel)} disabled={actionDisabled} onClick={() => {
                    if (activeTab === "gallery") onAddMedia?.();
                    else if (activeTab === "about") {
                      if (isOwner) setEditingCaption(true);
                    }
                  }}>
                  <span className="mobile-album-detail__add-icon" aria-hidden="true">
                    <Plus animateOnHover animateOnTap={false} />
                  </span>
                  <span className="mobile-album-detail__add-label" aria-hidden="true">
                    {animate && !reducedMotion ? <SwappingText text={t(actionLabel)} stagger={0.025} /> : t(actionLabel)}
                  </span>
                </Button>
            </footer>
          </section>
        </Tabs.Root>
      </div>
      {editingCaption && (
        <MobileAlbumCaptionDialog caption={album.caption ?? ""} onSave={saveCaption} onClose={() => setEditingCaption(false)} />
      )}
    </main>
  );
}
