import { eachDayOfInterval, endOfMonth, format, isAfter, startOfDay } from "date-fns";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, Image } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { ErrorState } from "@/components/ui";
import { LoadingImage } from "@/components/ui/LoadingImage";
import { useLocale } from "@/context/LocaleContext";
import type { useInfiniteAlbums } from "@/features/albums/hooks/useAlbums";
import type { Album } from "@/features/albums/types";
import { useDelayedPlaceholder } from "@/hooks/useDelayedPlaceholder";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { albumDayKey } from "@/pages/albums/useAlbumsPage";
import { useAnimationStore } from "@/store/animationStore";
import { mediaPreviewUrl } from "@/utils/media";
import { MobileFilterPill } from "../layout/MobileFilterPill";
import { formatMobileAlbumDateTitle } from "./MobileGalleryLayout";
import "./mobile-album-overview.css";

type Props = {
  today: Date;
  year: number;
  history: ReturnType<typeof useInfiniteAlbums>;
  albumDateCounts: ReadonlyMap<string, number>;
  onSelectDate: (date: Date) => void;
  onSelectAlbum: (album: Album) => void;
};

const dayRoll = {
  enter: (direction: number) => ({ y: `${direction * 100}%` }),
  center: { y: "0%" },
  exit: (direction: number) => ({ y: `${-direction * 100}%` }),
};

export function MobileAlbumYearControl({ today, year, onChange }: Pick<Props, "today" | "year"> & {
  onChange: (year: number) => void;
}) {
  const { t } = useLocale();
  const currentYear = today.getFullYear();
  const years = Array.from({ length: currentYear - 2020 + 1 }, (_, index) => currentYear - index);
  return <div className="mobile-filter-pills mobile-album-overview__year" role="group" aria-label={t("Year")}>
    {years.map((option) => <MobileFilterPill key={option} selected={year === option} onSelect={() => onChange(option)}>
      {option}
    </MobileFilterPill>)}
  </div>;
}

export function MobileAlbumOverview({ today, year, history, albumDateCounts, onSelectDate, onSelectAlbum }: Props) {
  const { t, language } = useLocale();
  const [monthSelection, setMonthSelection] = useState<{ year: number; index: number; direction: number } | null>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const animationEnabled = useAnimationStore((state) => state.enabled);
  const animate = animationEnabled && !reducedMotion;
  useEffect(() => { setMonthSelection(null); }, [year]);
  const lastPage = history.data?.pages.at(-1);
  const cursor = lastPage?.hasMore ? lastPage.nextCursor : null;
  const hasMore = Boolean(cursor && !history.data?.pageParams.includes(cursor));
  const { fetchNextPage, isFetching } = history;
  const failed = history.isError || history.isFetchNextPageError;
  const loadingHistory = history.isPending || (hasMore && !failed);
  const showLoadingHistory = useDelayedPlaceholder(loadingHistory, "album-overview");
  useEffect(() => {
    if (hasMore && !isFetching && !failed) void fetchNextPage({ cancelRefetch: false });
  }, [fetchNextPage, hasMore, isFetching, failed]);
  const albums = useMemo(() => {
    const seen = new Set<string>();
    return (history.data?.pages ?? []).flatMap((page) => page.items).filter((album) => {
      if (seen.has(album.id)) return false;
      seen.add(album.id);
      return true;
    });
  }, [history.data]);
  const previews = useMemo(() => {
    const shuffled = albums.filter((album) => albumDayKey(album)?.startsWith(`${year}-`));
    for (let i = shuffled.length - 1; i > 0; i--) {
      const other = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[other]] = [shuffled[other], shuffled[i]];
    }
    return shuffled.slice(0, 7);
  }, [albums, year]);
  const fullDate = new Intl.DateTimeFormat(language, { dateStyle: "full" });
  const monthName = new Intl.DateTimeFormat(language, { month: "long" });
  const weekdayName = new Intl.DateTimeFormat(language, { weekday: "short" });
  const monthIndex = monthSelection?.year === year ? monthSelection.index
    : year === today.getFullYear() ? 11 - today.getMonth() : 0;
  const start = new Date(year, 11 - monthIndex, 1);
  const end = endOfMonth(start);
  const dates = eachDayOfInterval({ start, end });
  const visibleSlots = Math.ceil((start.getDay() + dates.length) / 7) * 7;
  const monthKey = format(start, "yyyy-MM");
  const direction = monthSelection?.year === year ? monthSelection.direction : 1;
  const changeMonth = (index: number) => {
    if (index >= 0 && index < 12 && index !== monthIndex) {
      setMonthSelection({ year, index, direction: index > monthIndex ? -1 : 1 });
    }
  };
  const startSwipe = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    swipeStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const finishSwipe = (event: TouchEvent<HTMLDivElement>) => {
    const swipe = swipeStart.current;
    swipeStart.current = null;
    if (!swipe || event.changedTouches.length !== 1) return;
    const { clientX, clientY } = event.changedTouches[0];
    const horizontal = clientX - swipe.x;
    if (Math.abs(horizontal) < 40 || Math.abs(horizontal) <= Math.abs(clientY - swipe.y)) return;
    event.preventDefault();
    const direction = event.currentTarget.matches(":dir(rtl)") ? -1 : 1;
    changeMonth(monthIndex - Math.sign(horizontal) * direction);
  };
  return <div className="mobile-album-overview">
    <div className="mobile-album-overview__intro">
    {failed && <ErrorState message={t("Could not load albums.")} onRetry={() => {
      if (history.isFetchNextPageError) void history.fetchNextPage();
      else void history.refetch();
    }} />}
    {showLoadingHistory && <p role="status">{t("Loading albums...")}</p>}
    <AlbumYearPreview key={year} previews={previews} animate={animate}
      showEmpty={!loadingHistory && !failed} onSelectAlbum={onSelectAlbum} />
    </div>
    <div className="mobile-album-overview__months" aria-busy={loadingHistory}
      onTouchStart={startSwipe} onTouchEnd={finishSwipe} onTouchCancel={() => { swipeStart.current = null; }}>
      <section className="mobile-album-overview__month">
        <div className="mobile-album-overview__month-header">
          <h2 className="mobile-album-overview__month-heading" aria-live="polite">
            <span className="sr-only">{monthName.format(start)}</span>
            <span className="mobile-album-overview__month-label" aria-hidden="true">
              {animate ? <AnimatePresence initial={false}>
                <motion.span key={monthKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  transition={{ duration: .22 }}>{monthName.format(start)}</motion.span>
              </AnimatePresence> : monthName.format(start)}
            </span>
          </h2>
          <button type="button" className="mobile-album-overview__month-nav" aria-label={t("Previous month")}
            disabled={monthIndex === 11} onClick={() => changeMonth(monthIndex + 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
          <button type="button" className="mobile-album-overview__month-nav" aria-label={t("Next month")}
            disabled={monthIndex === 0} onClick={() => changeMonth(monthIndex - 1)}><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        <div className="mobile-album-overview__days" role="group" aria-label={monthName.format(start)}>
            {Array.from({ length: 7 }, (_, weekday) => <span className="mobile-album-overview__weekday" key={weekday} aria-hidden="true">
              {weekdayName.format(new Date(2026, 0, 4 + weekday))}
            </span>)}
            {Array.from({ length: 42 }, (_, slot) => {
              const day = dates[slot - start.getDay()];
              const count = day ? albumDateCounts.get(format(day, "yyyy-MM-dd")) ?? 0 : 0;
              return <button key={slot} type="button" className="mobile-album-overview__day"
                hidden={slot >= visibleSlots}
                data-empty={!day || undefined} data-level={day ? Math.min(count, 3) : undefined}
                data-has-albums={count > 0 || undefined}
                disabled={!day || isAfter(day, startOfDay(today)) || loadingHistory || failed}
                aria-hidden={!day || undefined}
                aria-label={day ? `${fullDate.format(day)}, ${t(count === 1 ? "1 album" : "{count} albums", { count })}` : undefined}
                onClick={() => { if (day) onSelectDate(day); }}>
                <span className="mobile-album-overview__day-number" aria-hidden="true">
                  {animate ? <AnimatePresence initial={false} custom={direction}>
                    {day && <motion.span key={day.getDate()} variants={dayRoll} custom={direction}
                      initial="enter" animate="center" exit="exit"
                      transition={{ duration: .26, ease: [.4, 0, .2, 1] }}>{day.getDate()}</motion.span>}
                  </AnimatePresence> : day?.getDate()}
                </span>
              </button>;
            })}
        </div>
        <div className="mobile-album-overview__legend" aria-hidden="true">
          <span>{t("Less")}</span>
          {[0, 1, 2, 3].map((level) => <span className="mobile-album-overview__legend-swatch" data-level={level} key={level} />)}
          <span>{t("More")}</span>
        </div>
      </section>
    </div>
  </div>;
}

function AlbumYearPreview({ previews, animate, showEmpty, onSelectAlbum }: {
  previews: Album[];
  animate: boolean;
  showEmpty: boolean;
  onSelectAlbum: Props["onSelectAlbum"];
}) {
  const { t, language } = useLocale();
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [carouselRef, carousel] = useEmblaCarousel({ loop: true, watchFocus: false });
  useEffect(() => {
    if (!carousel) return;
    const select = () => setIndex(carousel.selectedScrollSnap());
    const press = () => setDragging(true);
    const release = () => setDragging(false);
    select();
    carousel.on("select", select).on("reInit", select).on("pointerDown", press).on("pointerUp", release);
    return () => {
      carousel.off("select", select).off("reInit", select).off("pointerDown", press).off("pointerUp", release);
    };
  }, [carousel]);
  useEffect(() => {
    if (!carousel || previews.length < 2 || hovered || focused || dragging || !animate) return;
    const timer = window.setTimeout(() => carousel.scrollNext(), 4000);
    return () => window.clearTimeout(timer);
  }, [carousel, previews, index, hovered, focused, dragging, animate]);
  return <section className="mobile-album-overview__preview" aria-label={t("Album preview")}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
    {previews.length ? <>
      <div ref={carouselRef} className="mobile-album-overview__viewport"
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          if (event.key === "ArrowRight") carousel?.scrollNext(!animate);
          else carousel?.scrollPrev(!animate);
          event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[carousel?.selectedScrollSnap() ?? 0]?.focus({ preventScroll: true });
        }}>
        <div className="mobile-album-overview__track">
          {previews.map((preview, position) => <button key={preview.id} type="button"
            onClick={() => onSelectAlbum(preview)}
            className="mobile-album-overview__cover" aria-hidden={position !== index} tabIndex={position === index ? 0 : -1}
            aria-label={`${preview.name}, ${preview.owner.username}, ${formatMobileAlbumDateTitle(new Date(preview.createdAt), language)}`}
            data-press-motion="off" draggable={false}>
            {preview.previewMediaId ? <LoadingImage className="loading-image--motion"
              src={mediaPreviewUrl(preview.previewMediaId)} alt="" draggable={false} /> : <Image aria-hidden="true" />}
          </button>)}
        </div>
        {previews.length > 1 && <div className="mobile-album-overview__dots" aria-hidden="true">
          {previews.map((preview, position) => <span key={preview.id} data-active={position === index || undefined} />)}
        </div>}
      </div>
    </> : showEmpty && <div className="mobile-album-overview__empty">{t("No albums yet")}</div>}
  </section>;
}
