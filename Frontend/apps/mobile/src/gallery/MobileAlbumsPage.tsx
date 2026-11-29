import { useCallback, useEffect, useRef, useState } from "react";
import { useBlocker, useLocation, useNavigate, useViewTransitionState } from "react-router-dom";
import { MobilePageLink as Link, useOpenMobilePage, type MobileAlbumCreateEntry } from "../layout/mobilePageNavigation";
import { useLocale } from "@/context/LocaleContext";
import { AlbumDateView } from "@/features/albums/components/AlbumDateView";
import { useMobileMenuAction } from "../layout/MobileMenuAction";
import { MobileAlbumFormDialog } from "./MobileAlbumFormDialog";
import { useAlbumsPage } from "@/pages/albums/useAlbumsPage";
import { MobileAlbumOverview } from "./MobileAlbumOverview";
import { format } from "date-fns";

export function MobileAlbumsPage() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const date = params.get("date");
  return <MobileAlbumsContent key={date ? "date" : "overview"} initialDate={date ?? undefined} />;
}

function MobileAlbumsContent({ initialDate }: { initialDate?: string }) {
  const { t } = useLocale();
  const location = useLocation();
  const navigate = useNavigate();
  const openPage = useOpenMobilePage();
  const transitioningWithDetail = useViewTransitionState("/album/:albumId");
  const returningFromNotifications = useViewTransitionState("/notifications");
  const [restoringFrames, setRestoringFrames] = useState(returningFromNotifications);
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
      onAlbumCreated: (albumId) => openPage(`/album/${albumId}`, undefined, { replace: true }),
    });
  const showCreateAction = !albumsQuery.isPending && (!albumsQuery.isError || items.length > 0);
  const openCreate = useCallback(() => {
    void navigate(location, { state: {
      ...location.state, mobileAlbumCreate: { albumDate: initialDate ? selectedDateKey : format(new Date(), "yyyy-MM-dd"), listLocationKey: location.key },
    } });
  }, [initialDate, location, navigate, selectedDateKey]);
  const addButton = useMobileMenuAction(t("Add album"), showCreateAction ? openCreate : undefined, false, initialDate ? {
    position: items.length ? albumIndex + 1 : 0, total: items.length, dateKey: selectedDateKey,
    onMoveUp: () => { setRestoringFrames(false); selectAlbumIndex(0); },
  } : undefined);
  const blocker = useBlocker(() => creating && saving.current);
  const closeCreate = () => {
    // Successful submission replaces the dialog entry after the form calls onClose.
    if (!saving.current) void navigate(-1);
  };

  useEffect(() => {
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);

  useEffect(() => {
    if (wasCreating.current && !creating) addButton?.current?.focus({ preventScroll: true });
    wasCreating.current = creating;
  }, [addButton, creating]);

  return (
    <main className="mobile-albums-page gallery-page album-date-view" aria-label={t("Album")}
      data-restoring-notifications={restoringFrames || undefined}>
      {initialDate ? <AlbumDateView AlbumLink={Link} today={today} selectedDate={selectedDate} onDateChange={(date) => {
        setRestoringFrames(false);
        selectDate(date);
      }}
        albumDateCounts={albumDateCounts} albumHistory={albumsQuery} albums={items}
        albumIndex={albumIndex} onAlbumIndexChange={(index) => {
          setRestoringFrames(false);
          selectAlbumIndex(index);
        }} onAlbumOpen={rememberOpenedAlbum}
        favoriteBusyAlbumId={favoriteBusyAlbumId} onFavorite={(albumId, isFavorited) => void toggleFavorite(albumId, isFavorited)}
        mobileNavigation revealFeaturedText={transitioningWithDetail || restoringFrames}
        pending={albumsQuery.isPending} failed={albumsQuery.isError} fetching={albumsQuery.isFetching}
        onRetry={() => void albumsQuery.refetch()} /> : <MobileAlbumOverview today={today} history={albumsQuery}
          albumDateCounts={albumDateCounts} onSelectDate={(date) => void navigate(`/album?date=${format(date, "yyyy-MM-dd")}`)} />}
      {createEntry && <MobileAlbumFormDialog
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
