import { Image } from "lucide-react";
import { isValid, parseISO } from "date-fns";
import { useEffect, useMemo, type ReactNode } from "react";
import { ErrorState } from "@/components/ui";
import { LoadingImage } from "@/components/ui/LoadingImage";
import { useLocale } from "@/context/LocaleContext";
import type { useInfiniteAlbums } from "@/features/albums/hooks/useAlbums";
import type { Album } from "@/features/albums/types";
import { useDelayedPlaceholder } from "@/hooks/useDelayedPlaceholder";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { mediaPreviewUrl } from "@/utils/media";
import { albumDayKey } from "@/pages/albums/useAlbumsPage";
import { MobileHeaderSearch } from "../layout/MobileHeaderSearch";
import { formatMobileAlbumDateTitle } from "./MobileGalleryLayout";
import "./mobile-album-overview.css";

type Props = {
  history: ReturnType<typeof useInfiniteAlbums>;
  value: string;
  onChange: (value: string) => void;
  onSelect: (album: Album) => void;
  active: boolean;
  children?: ReactNode;
};

export function MobileAlbumSearch({ history, value, onChange, onSelect, active, children }: Props) {
  const { t, language } = useLocale();
  const query = value.trim();
  const debouncedSearch = useDebouncedValue(query);
  const searchTerm = query ? debouncedSearch.toLocaleLowerCase(language) : "";
  const pending = query !== debouncedSearch;
  const lastPage = history.data?.pages.at(-1);
  const cursor = lastPage?.hasMore ? lastPage.nextCursor : null;
  const hasMore = Boolean(cursor && !history.data?.pageParams.includes(cursor));
  const { fetchNextPage, isFetching } = history;
  const failed = history.isError || history.isFetchNextPageError;
  useEffect(() => {
    if (query && !pending && hasMore && !isFetching && !failed) void fetchNextPage({ cancelRefetch: false });
  }, [fetchNextPage, hasMore, isFetching, failed, query, pending]);
  const matchingAlbums = useMemo(() => {
    if (!searchTerm) return [];
    const seen = new Set<string>();
    return (history.data?.pages ?? []).flatMap((page) => page.items).filter((album) => {
      if (seen.has(album.id)) return false;
      seen.add(album.id);
      return album.name.toLocaleLowerCase(language).includes(searchTerm);
    });
  }, [history.data, language, searchTerm]);
  const loading = history.isPending || (hasMore && !failed);
  const searching = Boolean(query);
  const showLoading = useDelayedPlaceholder(loading, query);

  return <>
    {children && <div className="mobile-album-overview__toolbar">{children}</div>}
    {active && <MobileHeaderSearch label={t("Search albums")} value={value} onChange={onChange}>
      {(dismiss) => searching && <div className="mobile-album-overview__search-results" onMouseDown={(event) => {
        if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
      }}>
      {failed && <ErrorState message={t("Could not load albums.")} onRetry={() => {
        if (history.isFetchNextPageError) void history.fetchNextPage();
        else void history.refetch();
      }} />}
      {showLoading && <p role="status">{t("Loading albums...")}</p>}
      {matchingAlbums.length > 0 ? <ul key={searchTerm} className="mobile-album-overview__results" aria-busy={pending || loading}>
        {matchingAlbums.map((album, index) => {
          const day = albumDayKey(album);
          const date = day ? parseISO(day) : undefined;
          return (
          <li key={album.id} style={{ animationDelay: `${Math.min(index * 60, 360)}ms` }}>
            <button type="button" onClick={() => { onSelect(album); dismiss(); }} className="mobile-album-overview__result">
              <span className="mobile-album-overview__result-thumb" aria-hidden="true">
                {album.previewMediaId ? <LoadingImage src={mediaPreviewUrl(album.previewMediaId)} alt="" /> : <Image />}
              </span>
              <span className="mobile-album-overview__result-text">
                <span className="mobile-album-overview__result-name">{album.name}</span>
                <span className="mobile-album-overview__result-owner">
                  {album.owner.username}
                  {date && isValid(date) && <><span className="mobile-album-overview__result-dot" aria-hidden="true">{"\u00b7"}</span><time dateTime={day}>{formatMobileAlbumDateTitle(date, language)}</time></>}
                </span>
              </span>
            </button>
          </li>
          );
        })}
      </ul> : !pending && !loading && !failed
        ? <p className="mobile-album-overview__no-results" role="status">{t("No matching albums.")}</p>
        : null}
    </div>}
    </MobileHeaderSearch>}
  </>;
}
