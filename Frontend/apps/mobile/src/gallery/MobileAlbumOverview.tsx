import { eachDayOfInterval, endOfMonth, format, isAfter, startOfDay } from "date-fns";
import { ChevronLeft, ChevronRight, Image, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ErrorState, IconButton } from "@/components/ui";
import { LoadingImage } from "@/components/ui/LoadingImage";
import { useLocale } from "@/context/LocaleContext";
import type { useInfiniteAlbums } from "@/features/albums/hooks/useAlbums";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAnimationStore } from "@/store/animationStore";
import { mediaPreviewUrl } from "@/utils/media";
import { MobilePageLink } from "../layout/mobilePageNavigation";
import "./mobile-album-overview.css";

type Props = {
  today: Date;
  history: ReturnType<typeof useInfiniteAlbums>;
  albumDateCounts: ReadonlyMap<string, number>;
  onSelectDate: (date: Date) => void;
};

export function MobileAlbumOverview({ today, history, albumDateCounts, onSelectDate }: Props) {
  const { t, language } = useLocale();
  const [year, setYear] = useState(today.getFullYear());
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const animationEnabled = useAnimationStore((state) => state.enabled);
  const lastPage = history.data?.pages.at(-1);
  const cursor = lastPage?.hasMore ? lastPage.nextCursor : null;
  const hasMore = Boolean(cursor && !history.data?.pageParams.includes(cursor));
  const { fetchNextPage, isFetching, isError } = history;
  useEffect(() => {
    if (hasMore && !isFetching && !isError) void fetchNextPage({ cancelRefetch: false });
  }, [fetchNextPage, hasMore, isFetching, isError]);
  const albums = useMemo(() => {
    const seen = new Set<string>();
    return (history.data?.pages ?? []).flatMap((page) => page.items).filter((album) => {
      if (seen.has(album.id)) return false;
      seen.add(album.id);
      return true;
    });
  }, [history.data]);
  useEffect(() => {
    if (albums.length < 2 || paused || interacting || reducedMotion || !animationEnabled) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % albums.length), 5000);
    return () => window.clearInterval(timer);
  }, [albums.length, paused, interacting, reducedMotion, animationEnabled]);
  const preview = albums[index % Math.max(albums.length, 1)];
  const firstYear = Math.min(2020, ...Array.from(albumDateCounts.keys(), (date) => Number(date.slice(0, 4))).filter(Number.isFinite));
  const years = Array.from({ length: today.getFullYear() - firstYear + 1 }, (_, offset) => today.getFullYear() - offset);
  const todayKey = format(today, "yyyy-MM-dd");
  const fullDate = new Intl.DateTimeFormat(language, { dateStyle: "full" });
  const monthName = new Intl.DateTimeFormat(language, { month: "long" });
  const weekdayName = new Intl.DateTimeFormat(language, { weekday: "short" });
  const months = Array.from({ length: 12 }, (_, offset) => 11 - offset);
  if (year === today.getFullYear()) {
    months.sort((a, b) => Number(a > today.getMonth()) - Number(b > today.getMonth()) || b - a);
  }
  const loadingHistory = history.isPending || (hasMore && !history.isError);
  const failed = history.isError || history.isFetchNextPageError;

  return <div className="mobile-album-overview">
    <section className="mobile-album-overview__preview" aria-label={t("Album preview")}
      onMouseEnter={() => setInteracting(true)} onMouseLeave={() => setInteracting(false)}
      onFocus={() => setInteracting(true)} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false);
      }}>
      {preview ? <>
        <MobilePageLink to={`/album/${preview.id}`} className="mobile-album-overview__cover">
          {preview.previewMediaId ? <LoadingImage src={mediaPreviewUrl(preview.previewMediaId)} alt="" /> : <Image aria-hidden="true" />}
          <span>{preview.name}</span>
        </MobilePageLink>
        {albums.length > 1 && <div className="mobile-album-overview__controls">
          <IconButton aria-label={t("Previous album")} onClick={() => setIndex((current) => (current - 1 + albums.length) % albums.length)}><ChevronLeft /></IconButton>
          <span>{index % albums.length + 1} / {albums.length}</span>
          <IconButton aria-label={t("Next album")} onClick={() => setIndex((current) => (current + 1) % albums.length)}><ChevronRight /></IconButton>
          <IconButton aria-label={t(paused ? "Resume preview" : "Pause preview")} aria-pressed={paused}
            onClick={() => setPaused(!paused)}>{paused ? <Play /> : <Pause />}</IconButton>
        </div>}
      </> : <div className="mobile-album-overview__empty">{t(history.isPending ? "Loading albums..." : failed ? "Could not load albums." : "No albums yet")}</div>}
    </section>
    <div className="mobile-album-overview__year">
      <h2>{t("Album calendar")}</h2>
      <label>{t("Year")}
        <select value={year} onChange={(event) => setYear(Number(event.target.value))}>
          {years.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>
    </div>
    {failed && <ErrorState message={t("Could not load albums.")} onRetry={() => {
      if (history.isFetchNextPageError) void history.fetchNextPage();
      else void history.refetch();
    }} />}
    {loadingHistory && <p role="status">{t("Loading albums...")}</p>}
    <div className="mobile-album-overview__legend" aria-hidden="true">
      <span>{t("Less")}</span>
      {[0, 1, 2, 3].map((level) => <span className="mobile-album-overview__legend-swatch" data-level={level} key={level} />)}
      <span>{t("More")}</span>
    </div>
    <div className="mobile-album-overview__months" aria-busy={loadingHistory}>
      {months.map((month) => {
        const start = new Date(year, month, 1);
        const end = endOfMonth(start);
        const future = isAfter(start, startOfDay(today));
        const dates = eachDayOfInterval({ start, end });
        const latestKey = [...albumDateCounts.keys()].filter((key) => key.startsWith(format(start, "yyyy-MM")) && key <= todayKey).sort().at(-1);
        const latest = latestKey ? new Date(`${latestKey}T00:00:00`) : isAfter(end, today) ? today : end;
        return <section className="mobile-album-overview__month" key={month}>
          <button type="button" className="mobile-album-overview__month-heading" disabled={future || loadingHistory || failed}
            onClick={() => onSelectDate(latest)}>{monthName.format(start)} <ChevronRight size={18} aria-hidden="true" /></button>
          <div className="mobile-album-overview__days" role="group" aria-label={monthName.format(start)}>
            {Array.from({ length: 7 }, (_, weekday) => <span className="mobile-album-overview__weekday" key={weekday} aria-hidden="true">
              {weekdayName.format(new Date(2026, 0, 4 + weekday))}
            </span>)}
            {dates.map((day) => {
              const key = format(day, "yyyy-MM-dd");
              const count = albumDateCounts.get(key) ?? 0;
              return <button key={key} type="button" className="mobile-album-overview__day"
                data-level={Math.min(count, 3)} disabled={isAfter(day, startOfDay(today)) || loadingHistory || failed}
                style={day.getDate() === 1 ? { gridColumnStart: day.getDay() + 1 } : undefined}
                aria-label={`${fullDate.format(day)}, ${t(count === 1 ? "1 album" : "{count} albums", { count })}`}
                onClick={() => onSelectDate(day)}>{day.getDate()}</button>;
            })}
          </div>
        </section>;
      })}
    </div>
  </div>;
}
