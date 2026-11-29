import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImageIcon } from "@/components/animate-ui/icons/image";
import { VideoIcon } from "@/components/animate-ui/icons/video";
import { Button, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { LoadingImage } from "@/components/ui/LoadingImage";
import { useLocale } from "@/context/LocaleContext";
import { useInfiniteAlbumMedia } from "@/features/albums/hooks/useAlbums";
import { useAnimationStore } from "@/store/animationStore";
import { mediaPreviewUrl } from "@/utils/media";
import { MobileMediaPreviewDialog } from "./MobileMediaPreviewDialog";
import "./mobile-album-masonry-gallery.css";

function prefersFullRow(id: string) {
  let hash = 0;
  for (const character of id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
  return (hash >>> 0) % 3 === 0;
}

export function MobileAlbumMasonryGallery({ albumId, mediaCount, active }: {
  albumId: string;
  mediaCount: number;
  active: boolean;
}) {
  const { t } = useLocale();
  const motionEnabled = useAnimationStore((state) => state.enabled);
  const reduceMotion = useReducedMotion();
  const animate = motionEnabled && !reduceMotion;
  const empty = mediaCount === 0;
  const query = useInfiniteAlbumMedia(albumId, 20, !empty);
  const pages = query.data?.pages;
  const media = empty ? [] : pages?.flatMap((page) => page.items) ?? [];
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [failedPreviews, setFailedPreviews] = useState<Record<string, string>>({});
  const [previewId, setPreviewId] = useState<string | null>(null);
  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } = query;
  const canLoadMore = Boolean(hasNextPage && pages?.at(-1)?.items.length);
  const loadMore = useCallback(() => void fetchNextPage({ cancelRefetch: false }), [fetchNextPage]);
  const closePreview = useCallback(() => setPreviewId(null), []);
  const sentinel = useRef<HTMLDivElement>(null);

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
    <div className="mobile-album-masonry">
      <div className="mobile-album-masonry__grid" role="group" aria-label={t("Gallery")}>
        <AnimatePresence initial={false} mode="popLayout">
          {tiles.map(({ item, fullRow, column, row, rowSpan }) => {
            const src = mediaPreviewUrl(item.id);
            return (
              <motion.div key={item.id} className="mobile-album-masonry__tile" data-full-row={fullRow || undefined}
                style={{ gridColumn: `${column + 1} / span ${fullRow ? 2 : 1}`, gridRow: `${row} / span ${rowSpan}` }}
                layout={animate}
                exit={animate ? { opacity: 0, pointerEvents: "none" } : undefined}
                transition={animate ? { duration: .24, ease: "easeOut" } : { duration: 0 }}>
                <motion.div className="mobile-album-masonry__content"
                  initial={{ opacity: animate ? 0 : 1 }} animate={{ opacity: 1 }}
                  transition={animate ? { duration: .24, ease: "easeOut" } : { duration: 0 }}>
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
      {empty ? <EmptyState title={t("No media yet")} />
        : query.isPending && !media.length ? <Spinner label={t("Loading media...")} />
        : query.isError && !query.data ? (
          <ErrorState message={t("Could not load media.")} onRetry={() => void query.refetch()} />
        ) : !media.length ? <EmptyState title={t("No media yet")} /> : null}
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
