import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBlocker, useLocation, useNavigate, useViewTransitionState } from "react-router-dom";
import { MobilePageLink as Link, useOpenMobilePage, type MobileAlbumCreateEntry } from "../layout/mobilePageNavigation";
import { useLocale } from "@/context/LocaleContext";
import { showToast } from "@/components/ui/Toast";
import { AlbumDateView, type CaptionAction } from "@/features/albums/components/AlbumDateView";
import { AlbumDateSheet } from "@/features/albums/components/AlbumDateSheet";
import { albumService } from "@/features/albums/services/albumService";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAnimationStore } from "@/store/animationStore";
import { useMobileMenuAction } from "../layout/MobileMenuAction";
import { MobileAlbumFormDialog } from "./MobileAlbumFormDialog";
import { albumDayKey, useAlbumsPage } from "@/pages/albums/useAlbumsPage";
import { MobileAlbumOverview, MobileAlbumYearControl } from "./MobileAlbumOverview";
import { MobileAlbumSearch } from "./MobileAlbumSearch";
import { formatMobileAlbumDateTitle, MobileAlbumBackgroundContext, MobileAlbumDateTitleContext } from "./MobileGalleryLayout";
import { format, parseISO } from "date-fns";
import { useAlbumDateCount, useInvalidateAlbums } from "@/features/albums/hooks/useAlbums";
import type { Album } from "@/features/albums/types";

export function MobileAlbumsPage() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const date = params.get("date");
  return <MobileAlbumsContent key={date ?? "overview"} initialDate={date ?? undefined} />;
}

function MobileAlbumsContent({ initialDate }: { initialDate?: string }) {
  const { t, language } = useLocale();
  const isBackground = useContext(MobileAlbumBackgroundContext);
  const setHeaderDateTitle = useContext(MobileAlbumDateTitleContext);
  const location = useLocation();
  const navigate = useNavigate();
  const openPage = useOpenMobilePage();
  const transitioningWithDetail = useViewTransitionState("/album/:albumId");
  const transitioningWithNotifications = useViewTransitionState("/notifications");
  const transitioningWithProfile = useViewTransitionState("/profile");
  const transitioningWithSettings = useViewTransitionState("/setting");
  const [restoringFrames, setRestoringFrames] = useState(transitioningWithDetail || transitioningWithNotifications
    || transitioningWithProfile || transitioningWithSettings);
  const [search, setSearch] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [captionAction, setCaptionAction] = useState<CaptionAction | null>(null);
  const [headerTitle, setHeaderTitle] = useState<HTMLElement | null>(null);
  const monthTrigger = useRef<HTMLButtonElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const motionEnabled = useAnimationStore((state) => state.enabled);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const invalidateAlbums = useInvalidateAlbums();
  const [visibleAlbum, setVisibleAlbum] = useState<{ index: number; date: string } | null>(null);
  const createEntry = location.state?.mobileAlbumCreate as MobileAlbumCreateEntry | undefined;
  const creating = Boolean(createEntry);
  const wasCreating = useRef(false);
  const saving = useRef(false);
  const { albumsQuery, today, selectedDate, selectedDateKey, selectDate, albumDateCounts, items, albumIndex,
    selectAlbumIndex, rememberOpenedAlbum, createAlbum, favoriteBusyAlbumId, toggleFavorite } =
    useAlbumsPage({
      listLocationKey: createEntry?.listLocationKey,
      rememberSelection: true,
      initialDate,
      initialAlbumId: location.state?.mobileAlbumSelection,
      onAlbumCreated: (albumId) => openPage(`/album/${albumId}`, undefined, { replace: true }),
    });
  const [year, setYear] = useState(() => today.getFullYear());
  const dateCountQuery = useAlbumDateCount(initialDate ? selectedDateKey : undefined, selectedDate.getTimezoneOffset());
  const albumCount = dateCountQuery.data?.count;
  const dateIsKnownEmpty = items.length === 0 && (
    albumCount === 0 || (albumCount === undefined && albumsQuery.data !== undefined && !albumsQuery.hasNextPage)
  );
  const loadingPlaceholderCount = dateIsKnownEmpty ? 0 : dateCountQuery.isPending ? (items.length ? 0 : 2)
    : albumCount === undefined ? Math.max(0, albumDateCounts.get(selectedDateKey) ?? 2)
    : Math.max(0, albumCount - items.length);
  const loadingDateAlbums = Boolean(initialDate && !dateIsKnownEmpty &&
    (albumsQuery.isPending || (dateCountQuery.isPending && !items.length)));
  const showCreateAction = !albumsQuery.isPending && (!albumsQuery.isError || items.length > 0);
  const dateTitle = formatMobileAlbumDateTitle(selectedDate, language);
  const dateLabel = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric" }).format(selectedDate);
  const listLocationKey = createEntry?.listLocationKey ?? location.key;
  const openCreate = useCallback(() => {
    void navigate(location, { state: {
      ...location.state, mobileAlbumCreate: { albumDate: initialDate ? selectedDateKey : format(new Date(), "yyyy-MM-dd"), listLocationKey: location.key },
    } });
  }, [initialDate, location, navigate, selectedDateKey]);
  const saveCaption = useCallback(async (album: Album, caption: string) => {
    await albumService.updateCaption(album.id, caption);
    await invalidateAlbums();
  }, [invalidateAlbums]);
  const selectAlbum = (album: Album) => {
    const date = albumDayKey(album);
    if (!date) {
      showToast.error(t("Could not load albums."));
      return;
    }
    setRestoringFrames(false);
    setSearch("");
    if (initialDate) selectDate(parseISO(date), album.id);
    else void navigate(`/album?date=${date}`, { state: { mobileAlbumSelection: album.id } });
  };
  const addButton = useMobileMenuAction(t(captionAction ? "Save caption" : "Add album"),
    captionAction?.save ?? (showCreateAction ? openCreate : undefined), captionAction?.busy ?? false, initialDate ? {
    position: items.length ? Math.min(visibleAlbum?.date === selectedDateKey ? visibleAlbum.index : 0, items.length - 1) + 1 : 0,
    total: items.length, dateKey: selectedDateKey,
    onMoveUp: () => {
      setRestoringFrames(false);
      selectAlbumIndex(0);
      pageRef.current?.querySelector<HTMLElement>(".album-date-view__viewport")?.scrollTo({ top: 0 });
    },
  } : undefined, captionAction ? "save" : undefined);
  const blocker = useBlocker(() => creating && saving.current);
  useLayoutEffect(() => {
    setHeaderTitle(initialDate && !isBackground ? document.getElementById("mobile-album-date-title") : null);
  }, [initialDate, isBackground]);
  useLayoutEffect(() => {
    if (!initialDate || !setHeaderDateTitle) return;
    setHeaderDateTitle({ key: listLocationKey, title: dateTitle, date: selectedDateKey });
  }, [initialDate, listLocationKey, dateTitle, selectedDateKey, setHeaderDateTitle]);
  const closeCreate = () => {
    // Successful submission replaces the dialog entry after the form calls onClose.
    if (!saving.current) void navigate(-1);
  };

  useEffect(() => {
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);

  const lastPage = albumsQuery.data?.pages.at(-1);
  const cursor = lastPage?.hasMore ? lastPage.nextCursor : null;
  const hasMore = Boolean(cursor && !albumsQuery.data?.pageParams.includes(cursor));
  const loadMore = () => {
    if (hasMore && !albumsQuery.isFetching && !albumsQuery.isFetchNextPageError)
      void albumsQuery.fetchNextPage({ cancelRefetch: false });
  };

  useEffect(() => {
    if (wasCreating.current && !creating) addButton?.current?.focus({ preventScroll: true });
    wasCreating.current = creating;
  }, [addButton, creating]);

  return (
    <main ref={pageRef} className="mobile-albums-page gallery-page album-date-view" aria-label={t("Album")}
      data-restoring-frames={restoringFrames || undefined} data-date-view={Boolean(initialDate) || undefined}
      data-searching={Boolean(search.trim()) || undefined}>
      {!isBackground && headerTitle && createPortal(<button ref={monthTrigger} className="mobile-header__date-button" type="button"
        aria-label={dateLabel} aria-haspopup="dialog" aria-expanded={pickerOpen} onClick={() => setPickerOpen(true)} />, headerTitle)}
      {initialDate && pickerOpen && <AlbumDateSheet today={today} selectedDate={selectedDate}
        albumDateCounts={albumDateCounts} history={albumsQuery} animate={motionEnabled && !reducedMotion}
        onSelect={(date) => { setRestoringFrames(false); selectDate(date); }}
        onDismiss={() => { setPickerOpen(false); monthTrigger.current?.focus({ preventScroll: true }); }} />}
      <MobileAlbumSearch history={albumsQuery} value={search} onChange={setSearch} onSelect={selectAlbum}
        active={!isBackground}>
        {!initialDate && !search.trim() && <MobileAlbumYearControl today={today} year={year} onChange={setYear} />}
      </MobileAlbumSearch>
      {initialDate ? !search.trim() && <AlbumDateView AlbumLink={Link} today={today} selectedDate={selectedDate} onDateChange={(date) => {
        setRestoringFrames(false);
        selectDate(date);
      }}
        albumDateCounts={albumDateCounts} albumHistory={albumsQuery} albums={items}
        albumIndex={albumIndex} onAlbumIndexChange={(index) => {
          setRestoringFrames(false);
          selectAlbumIndex(index);
        }} onAlbumOpen={rememberOpenedAlbum}
        favoriteBusyAlbumId={favoriteBusyAlbumId} onFavorite={(albumId, isFavorited) => void toggleFavorite(albumId, isFavorited)}
        onEditCaption={saveCaption} onCaptionActionChange={setCaptionAction}
        mobileNavigation mobileBackground={isBackground}
        onMobileVisibleIndexChange={(index) => {
          setVisibleAlbum((current) =>
            current?.index === index && current.date === selectedDateKey ? current : { index, date: selectedDateKey });
          if (index !== albumIndex) selectAlbumIndex(index);
        }}
        onMobileLoadMore={loadMore}
        mobileHasMore={hasMore} mobileLoading={loadingDateAlbums} mobilePlaceholderCount={loadingPlaceholderCount}
        dateCountFailed={dateCountQuery.isError && !dateCountQuery.data}
        onRetryDateCount={() => void dateCountQuery.refetch()}
        revealFeaturedText={transitioningWithDetail || restoringFrames}
        restoringMobilePreviews={restoringFrames}
        pending={albumsQuery.isPending} failed={albumsQuery.isError} fetching={albumsQuery.isFetching}
        paginationFailed={albumsQuery.isFetchNextPageError}
        onRetry={() => void (albumsQuery.isFetchNextPageError ? albumsQuery.fetchNextPage() : albumsQuery.refetch())} /> : !search.trim() && <MobileAlbumOverview today={today} year={year} history={albumsQuery}
          albumDateCounts={albumDateCounts} onSelectDate={(date) => void navigate(`/album?date=${format(date, "yyyy-MM-dd")}`)}
          onSelectAlbum={selectAlbum} />}
      {!isBackground && createEntry && <MobileAlbumFormDialog
        onClose={closeCreate}
        onSubmit={async (input) => {
          saving.current = true;
          try {
            const openCreatedAlbum = await createAlbum(input, createEntry.albumDate);
            return () => {
              saving.current = false;
              openCreatedAlbum();
            };
          } catch (error) {
            saving.current = false;
            throw error;
          }
        }} />}
    </main>
  );
}
