import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImageIcon } from "@/components/animate-ui/icons/image";
import { VideoIcon } from "@/components/animate-ui/icons/video";
import { Button, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { LoadingImage } from "@/components/ui/LoadingImage";
import { useLocale } from "@/context/LocaleContext";
import { useInfiniteAlbumMedia } from "@/features/albums/hooks/useAlbums";
import type { MediaKindFilter } from "@/features/media/types";
import { useAnimationStore } from "@/store/animationStore";
import { mediaPreviewUrl } from "@/utils/media";
import { MobileMediaPreviewDialog } from "./MobileMediaPreviewDialog";
import "./mobile-album-masonry-gallery.css";

const galleryEntranceLimit = 8;
const galleryEntranceStagger = .055;
const galleryEntranceEase = [.16, 1, .3, 1] as const;

function prefersFullRow(id: string) {
  let hash = 0;
  for (const character of id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
  return (hash >>> 0) % 3 === 0;
}

export function MobileAlbumMasonryGallery({ albumId, mediaCount, active, mediaKind }: {
  albumId: string;
  mediaCount: number;
  active: boolean;
  mediaKind?: MediaKindFilter;
}) {
  const { t } = useLocale();
  const motionEnabled = useAnimationStore((state) => state.enabled);
  const reduceMotion = useReducedMotion();
  const animate = motionEnabled && !reduceMotion;
  const empty = mediaCount === 0;
  const query = useInfiniteAlbumMedia(albumId, 20, !empty, mediaKind);
  const pages = query.data?.pages;
  const media = empty ? [] : pages?.flatMap((page) => page.items) ?? [];
  const entranceTileCount = Math.min(pages?.[0]?.items.length ?? 0, galleryEntranceLimit);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [failedPreviews, setFailedPreviews] = useState<Record<string, string>>({});
  const [previewId, setPreviewId] = useState<string | null>(null);
  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } = query;
  const noMatchingMedia = !empty && !query.isPending && !query.isError && !media.length;
  const canLoadMore = Boolean(hasNextPage && pages?.at(-1)?.items.length);
  const loadMore = useCallback(() => void fetchNextPage({ cancelRefetch: false }), [fetchNextPage]);
  const closePreview = useCallback(() => setPreviewId(null), []);
  const sentinel = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPreviewId(null);
    galleryRef.current?.closest<HTMLElement>(".mobile-album-detail__tab-panel")?.scrollTo({ top: 0 });
  }, [mediaKind]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !active || empty || !canLoadMore || isFetching || isFetchNextPageError || previewId) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) loadMore();
    }, { root: target.closest('[role="tabpanel"]'), rootMargin: "0px 0px 160px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [active, empty, canLoadMore, isFetching, isFetchNextPageError, loadMore, previewId]);

  const columnHeights = [0, 0];
  const tiles = media.map((item, index) => {
    const portrait = (ratios[item.id] ?? 1) < .85;
    const fullRow = !portrait && columnHeights[0] === columnHeights[1]
      && (index === media.length - 1 || prefersFullRow(item.id));
    const column = columnHeights[0] <= columnHeights[1] ? 0 : 1;
    const row = columnHeights[column] + 1;
    const rowSpan = fullRow || portrait ? 2 : 1;
    columnHeights[column] += rowSpan;
    if (fullRow) columnHeights[1] += rowSpan;
    return { item, fullRow, column, row, rowSpan };
  });

  return (
    <div ref={galleryRef} className="mobile-album-masonry">
      <div className="mobile-album-masonry__grid" role="group" aria-label={t("Gallery")}>
        <AnimatePresence mode="popLayout">
          {tiles.map(({ item, fullRow, column, row, rowSpan }, index) => {
            const src = mediaPreviewUrl(item.id);
            const enterFromSide = animate && active && index < entranceTileCount;
            const fromLeft = fullRow ? index % 2 === 0 : column === 0;
            const entranceX = `${fromLeft ? "-" : ""}${fullRow ? 36 : 72}%`;
            return (
              <motion.div key={item.id} className="mobile-album-masonry__tile" data-full-row={fullRow || undefined}
                style={{ gridColumn: `${column + 1} / span ${fullRow ? 2 : 1}`, gridRow: `${row} / span ${rowSpan}` }}
                layout={animate}
                exit={animate ? { opacity: 0, pointerEvents: "none" } : undefined}
                transition={animate ? { duration: .24, ease: "easeOut" } : { duration: 0 }}>
                <motion.div className="mobile-album-masonry__content"
                  initial={enterFromSide ? { opacity: 0, x: entranceX, y: 16 } : animate && active && { opacity: 0 }}
                  animate={{ opacity: 1, x: "0%", y: 0 }}
                  transition={enterFromSide
                    ? { duration: .48, delay: index * galleryEntranceStagger, ease: galleryEntranceEase }
                    : { duration: animate && active ? .24 : 0, ease: "easeOut" }}>
                <button type="button" className="mobile-album-masonry__open"
                  aria-label={item.originalFilename} aria-haspopup="dialog" onClick={() => setPreviewId(item.id)}>
                  {failedPreviews[item.id] === src ? (
                    <span className="mobile-album-masonry__placeholder"><ImageIcon aria-hidden="true" /></span>
                  ) : (
                    <LoadingImage src={src} alt="" loading="lazy" decoding="async"
                      onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
                        if (!naturalWidth || !naturalHeight) return;
                        const ratio = naturalWidth / naturalHeight;
                        setRatios((current) => current[item.id] === ratio ? current : { ...current, [item.id]: ratio });
                      }}
                      onError={() => setFailedPreviews((current) => ({ ...current, [item.id]: src }))} />
                  )}
                  {item.mediaKind === "video" && (
                    <span className="mobile-album-masonry__video" aria-hidden="true"><VideoIcon /></span>
                  )}
                </button>
                </motion.div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      {empty || noMatchingMedia ? <EmptyState title={t(empty || !mediaKind ? "No media yet" : mediaKind === "video" ? "No videos in this album" : "No images in this album")}
        hint={t(empty || !mediaKind ? "Images and videos added to this album will appear here."
          : mediaKind === "video" ? "Videos added to this album will appear here."
          : mediaKind === "image" ? "Images added to this album will appear here."
            : "Images and videos added to this album will appear here.")} />
        : query.isPending && !media.length ? <Spinner label={t("Loading media...")} />
        : query.isError && !query.data ? (
          <ErrorState message={t("Could not load media.")} onRetry={() => void query.refetch()} />
        ) : null}
      {!empty && canLoadMore && <div ref={sentinel} className="mobile-album-masonry__sentinel" aria-hidden="true" />}
      {!empty && query.isFetchingNextPage && <Spinner label={t("Loading media...")} />}
      {!empty && isFetchNextPageError && (
        <Button className="mobile-album-masonry__more" type="button" variant="secondary" disabled={isFetching} onClick={loadMore}>
          {t("Try again")}
        </Button>
      )}
      {previewId && <MobileMediaPreviewDialog immersive media={media} initialMediaId={previewId}
        total={pages?.[0]?.total} loadingMore={query.isFetching}
        loadMoreError={query.isFetchNextPageError} onLoadMore={canLoadMore ? loadMore : undefined}
        onClose={closePreview} />}
    </div>
  );
}
