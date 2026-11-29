import { registerUiModule } from "@/features/ui-resources/uiModules";
import { PushTransition } from "@/hooks/PushTransition";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
Button,
EmptyState,
ErrorState,
SelectField,
Spinner,
showToast,
} from "@/components/ui";
import { MobileConfirmationDialog as ConfirmationDialog } from "../gallery/MobileConfirmationDialog";
import { CalendarCheck } from "@/components/animate-ui/icons/calendar-check";
import { Pencil } from "@/components/animate-ui/icons/pencil";
import { useLocale } from "@/context/LocaleContext";
import { ApiError } from "@/services/api";
import { useMapPanelLoading } from "@/features/locations/components/useMapPanelLoading";
import { MobileMapLoadingOverlay as MapLoadingOverlay } from "./MobileMapLoadingOverlay";
import { PageDataPlaceholder } from "@/components/ui/PageDataPlaceholder";
import "./mobile-map-controls.css";
import { placeService } from "@/features/place/services/placeService";
import { MobilePlaceDialog as PlaceDialog } from "./MobilePlaceDialog";
import { MobileSinglePlaceVisitHistory as SinglePlaceVisitHistory } from "./MobileSinglePlaceVisitHistory";
import { MobilePlaceVisitHistory as PlaceVisitHistory } from "./MobilePlaceVisitHistory";
import {
MobilePlaceEditor as PlaceEditor
} from "./MobilePlaceEditor";
import type { PlaceCoordinate } from "@/features/place/types";
import { StarRating } from "@/features/place/components/StarRating";
import "./mobile-places.css";
import { emptyValues,usePlacePageController } from "@/pages/place/usePlacePageController";
import { MobilePlaceMarkerPreview } from "./MobilePlaceMarkerPreview";
import { MobileSavedPlacesList } from "./MobileSavedPlacesList";
import { useMobileSearch } from "../layout/MobileSearchContext";

const PlaceMap = lazy(registerUiModule("Place map", () => import("./MobilePlaceMap").then((module) => ({ default: module.MobilePlaceMap }))));

export function MobilePlacePage() {
  const {
    t, view, requestView, saved, setPlaceSearch, minimumRating, setActiveRating,
    handleMapBounds, mapPlacesQuery, query, save, remove,
    checkInMutation, removeVisitMutation, editor, setEditor, editorOpen, setEditorOpen, selectedId,
    setSelectedId, detailsOpen, setDetailsOpen, visitHistory, historyQuery, historyVisits, historySentinel,
    formError, setFormError, placeToDelete, setPlaceToDelete, confirmingDetailDeleteId, setConfirmingDetailDeleteId,
    placeToMove, setPlaceToMove, moveConfirmationOpen, setMoveConfirmationOpen, workspaceRef, places,
    selected, selectedVisits, canEdit, canChangeMarker, mapPlaces, clearPreview, checkIn, savedPlaces,
    removeVisit, startEdit, selectPlace, pickOnMap, cancelMapPick, movePlace, deletePlace, confirmMove,
    submit, confirmDelete,
  } = usePlacePageController({ placesOnly: true });
  const mapLoading = useMapPanelLoading(!saved);
  const { value: search, filterRef, filterAction } = useMobileSearch();
  const [filterOpen, setFilterOpen] = useState(false);
  const [minimumRatingDraft, setMinimumRatingDraft] = useState("0");
  const openFilters = useCallback(() => {
    setMinimumRatingDraft(String(minimumRating));
    setFilterOpen(true);
  }, [minimumRating]);
  useEffect(() => {
    filterAction.current = openFilters;
    return () => {
      if (filterAction.current === openFilters) filterAction.current = null;
    };
  }, [filterAction, openFilters]);
  const ratingOptions = Array.from({ length: 6 }, (_, rating) => ({
    value: String(rating),
    label: rating === 0 ? t("Any rating") : t(`${rating} star${rating === 1 ? "" : "s"} or higher`),
  }));
  const { hasNextPage, isFetching, isPlaceholderData, isError, fetchNextPage } = mapPlacesQuery;
  const savedPlacesSentinel = useRef<HTMLDivElement>(null);
  const {
    hasNextPage: hasMoreSavedPlaces,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage: fetchNextSavedPage,
  } = savedPlaces;

  useEffect(() => {
    if (view === "saved") setPlaceSearch(search);
  }, [view, search, setPlaceSearch]);

  useEffect(() => {
    const target = savedPlacesSentinel.current;
    if (view !== "saved" || !target || !hasMoreSavedPlaces || isFetchingNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void fetchNextSavedPage();
    }, { root: target.closest(".place__view-content"), rootMargin: "200px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [view, hasMoreSavedPlaces, isFetchingNextPage, isFetchNextPageError, fetchNextSavedPage]);

  useEffect(() => {
    if (!saved && hasNextPage && !isFetching && !isPlaceholderData && !isError) void fetchNextPage();
  }, [saved, hasNextPage, isFetching, isPlaceholderData, isError, fetchNextPage]);

  const startCreate = useCallback((coordinate: PlaceCoordinate | null) => {
    clearPreview();
    setFormError(null);
    setEditor({ coordinate, values: { ...emptyValues } });
    setEditorOpen(!!coordinate);
  }, [clearPreview, setEditor, setEditorOpen, setFormError]);

  return (
    <main className={`place${saved ? " place--saved" : ""}`}>
        <div className="place__content">
          <div className="place__scroll-inner">
            <div className="place__view-content" data-push-page-content aria-busy={view === "history" && historyQuery.isPending || undefined}>
            <PushTransition transitionKey={view} />
            {!saved && (
              <div ref={workspaceRef} className="place__workspace">
                <div className="place__map-panel">
                  <Suspense fallback={null}>
                    <PlaceMap
                      onLoadingSettledChange={mapLoading.setReady}
                      MarkerPreview={MobilePlaceMarkerPreview}
                      onBoundsChange={handleMapBounds}
                      places={mapPlaces}
                      selectedId={selectedId}
                      draft={placeToMove?.coordinate ?? editor?.coordinate ?? null}
                      relocatingPlace={placeToMove?.place ?? null}
                      picking={!!editor && !editorOpen}
                      editorOpen={editorOpen}
                      submitting={save.isPending || remove.isPending}
                      onSelect={selectPlace}
                      onEdit={(place) => {
                        void placeService.get(place.id).then(startEdit).catch(() => showToast.error(t("Could not load places.")));
                      }}
                      onEditDraft={() => setEditorOpen(true)}
                      onConfirmRelocation={() => setMoveConfirmationOpen(true)}
                      onCancelRelocation={() => { setMoveConfirmationOpen(false); setPlaceToMove(null); }}
                      onCancelSelection={clearPreview}
                      onCancelDraft={cancelMapPick}
                      canChange={canChangeMarker}
                      onMove={movePlace}
                      onDelete={deletePlace}
                      onStartCreate={startCreate}
                      onPick={(coordinate, placeName) => {
                        if (placeToMove) setPlaceToMove((current) => current ? { ...current, coordinate } : current);
                        else pickOnMap(coordinate, placeName);
                      }}
                    />
                  </Suspense>
                  <MapLoadingOverlay ready={mapLoading.ready} className="map-loading-overlay" />
                  {mapPlacesQuery.isError && (
                    <div className="place__map-data-error">
                      <ErrorState message={t(mapPlacesQuery.isFetchNextPageError ? "Could not load more places." : "Could not load places.")}
                        onRetry={() => void (mapPlacesQuery.isFetchNextPageError ? fetchNextPage() : mapPlacesQuery.refetch())} />
                    </div>
                  )}
                </div>
              </div>
            )}
            {saved && (
            view === "history" ? (
              <div className="place__history-panel">
                {historyQuery.isError && !historyVisits.length ? (
                  <ErrorState
                    message={t("Could not load visit history.")}
                    onRetry={() => void historyQuery.refetch()}
                  />
                ) : historyQuery.isPending ? <PageDataPlaceholder label={t("Loading...")} /> : historyVisits.length ? (
                  <PlaceVisitHistory
                    DialogComponent={PlaceDialog}
                    visits={historyVisits}
                    onShowOnMap={(visit) => { setSelectedId(visit.placeId); setDetailsOpen(false); requestView("map"); }}
                    showVisitor
                    showVisitorName
                    onRemove={removeVisit}
                    removingVisitId={removeVisitMutation.isPending ? removeVisitMutation.variables : null}
                  />
                ) : (
                  <EmptyState title="No visits yet" hint="Your visit history will appear here after a check-in." />
                )}
                {visitHistory.isFetchNextPageError && <ErrorState message={t("Could not load more visits.")} onRetry={() => void visitHistory.fetchNextPage()} />}
                {visitHistory.hasNextPage && <div ref={historySentinel}>{visitHistory.isFetchingNextPage && <Spinner />}</div>}
              </div>
            ) : query.isError && !places.length ? (
              <ErrorState message="Could not load places." onRetry={() => void query.refetch()} />
            ) : query.isPending ? (
              <PageDataPlaceholder label={t("Loading places...")} />
            ) : places.length ? (
              <>
                <MobileSavedPlacesList
                  places={places}
                  selectedId={selectedId}
                  editing={!!editor}
                  editingId={editor?.id}
                  viewMoreLabel={t("View more")}
                  onSelect={selectPlace}
                />
                {hasMoreSavedPlaces && <div ref={savedPlacesSentinel}>
                  {isFetchingNextPage && <Spinner label="Loading places..." />}
                  {isFetchNextPageError && <ErrorState message="Could not load more places." onRetry={() => void fetchNextSavedPage()} />}
                </div>}
              </>
            ) : (
              <EmptyState title={minimumRating > 0
                ? "No saved places match your filters."
                : search.trim() ? "No saved places match your search." : "No saved places yet"} />
            )
            )}
            </div>

            {filterOpen && (
              <PlaceDialog title={t("Filter saved places")} className="place__dialog--filters" onClose={() => {
                setFilterOpen(false);
                filterRef.current?.focus();
              }}>
                <div className="mobile-place-filters">
                  <SelectField label={t("Minimum rating")} value={minimumRatingDraft} options={ratingOptions}
                    onChange={setMinimumRatingDraft} />
                  <div className="dialog-actions mobile-place-filters__actions">
                    <Button type="button" variant="danger" className="dialog-action dialog-action--danger"
                      onClick={() => { setActiveRating(0); setMinimumRatingDraft("0"); setFilterOpen(false); }}>
                      {t("Clear rating filter")}
                    </Button>
                    <Button type="button" className="dialog-action dialog-action--normal"
                      onClick={() => { setActiveRating(Number(minimumRatingDraft)); setFilterOpen(false); }}>
                      {t("Apply filters")}
                    </Button>
                  </div>
                </div>
              </PlaceDialog>
            )}

            {editorOpen && editor?.coordinate && (
              <PlaceDialog
                title={t(editor.id ? "Edit place" : "New place")}
                className="place__dialog--editor"
                closeDisabled={save.isPending}
                onClose={() => {
                  if (!save.isPending) {
                    setEditor(null);
                    setEditorOpen(false);
                    setFormError(null);
                  }
                }}
              >
                <PlaceEditor
                  values={editor.values}
                  coordinate={editor.coordinate}
                  saving={save.isPending}
                  isNew={!editor.id}
                  error={formError}
                  onChange={(values) => setEditor((current) => current ? { ...current, values } : current)}
                  onSubmit={() => void submit()}
                  onCancel={() => { setEditor(null); setEditorOpen(false); setFormError(null); }}
                />
              </PlaceDialog>
            )}

            {selected && !editor && detailsOpen && (
              <PlaceDialog
                className="place__dialog--details"
                title={selected.name}
                subtitle={t("Added by {username}", { username: selected.owner.username })}
                icon={
                  <span
                    className="place__chip"
                    style={{ "--marker-color": selected.markerColor } as CSSProperties}
                    aria-hidden="true"
                  >
                    {selected.markerIcon}
                  </span>
                }
                onClose={() => { setConfirmingDetailDeleteId(null); clearPreview(); }}
              >
                <div>
                  {selected.address && <p className="place__address">{selected.address}</p>}
                  <div className="place__details-rating">
                    <span className="place__average-rating">{selected.rating.toFixed(1)}</span>
                    <StarRating value={selected.rating} hideReadout />
                    {selectedVisits.data && <span className="place__check-in-count">
                      {t(selectedVisits.data.total === 1 ? "{count} check-in" : "{count} check-ins", { count: selectedVisits.data.total })}
                    </span>}
                  </div>
                  <div className="place__form-actions place__details-check-in">
                    <Button
                      type="button"
                      className="dialog-action dialog-action--normal place__check-in-action"
                      busy={checkInMutation.isPending}
                      onClick={() => void checkIn(selected)}
                    >
                      <CalendarCheck size={16} aria-hidden="true" />
                      {t("Check in")}
                    </Button>
                  </div>
                  <SinglePlaceVisitHistory DialogComponent={PlaceDialog} placeId={selected.id} onShowOnMap={saved ? (visit) => { setSelectedId(visit.placeId); setDetailsOpen(false); requestView("map"); } : undefined} />
                  {canEdit(selected) && (
                    <>
                      <div className="dialog-actions place__details-actions">
                        {confirmingDetailDeleteId === selected.id ? <>
                          <Button type="button" variant="danger" className="dialog-action dialog-action--danger" autoFocus disabled={remove.isPending}
                            onClick={() => setConfirmingDetailDeleteId(null)}>{t("Cancel")}</Button>
                          <Button type="button" variant="danger" className="dialog-action dialog-action--danger-confirm" busy={remove.isPending}
                            onClick={() => void remove.mutateAsync(selected.id).then(() => {
                              setConfirmingDetailDeleteId(null);
                              clearPreview();
                              showToast.delete(t("Place deleted."));
                            }).catch((error: unknown) => {
                              showToast.error(error instanceof ApiError ? error.message : t("Could not complete this action. Please retry."));
                            })}>{t("Delete place")}</Button>
                        </> : <>
                          <Button type="button" variant="danger" className="dialog-action dialog-action--danger" onClick={() => setConfirmingDetailDeleteId(selected.id)}>
                            {t("Delete")}
                          </Button>
                          <Button type="button" className="dialog-action dialog-action--normal place__edit-action" onClick={() => startEdit(selected)}>
                            <Pencil size={16} aria-hidden="true" />
                            {t("Edit")}
                          </Button>
                        </>}
                      </div>
                      {confirmingDetailDeleteId === selected.id && <p className="dialog-actions__note place__details-delete-note">
                        {t("{name} will be removed from the map.", { name: selected.name })}
                      </p>}
                    </>
                  )}
                </div>
              </PlaceDialog>
            )}

            {placeToMove && moveConfirmationOpen && (
              <ConfirmationDialog
                title="Move this place?"
                confirmLabel="Move place"
                onConfirm={confirmMove}
                onClose={() => setMoveConfirmationOpen(false)}
              >
                <p>{t("{name} will move to {latitude}, {longitude}.", {
                  name: placeToMove.place.name,
                  latitude: placeToMove.coordinate.latitude.toFixed(6),
                  longitude: placeToMove.coordinate.longitude.toFixed(6),
                })}</p>
              </ConfirmationDialog>
            )}
            {placeToDelete && (
              <ConfirmationDialog
                title="Delete this place?"
                confirmLabel="Delete place"
                danger
                onConfirm={confirmDelete}
                onClose={() => setPlaceToDelete(null)}
              >
                <p>{t("{name} will be removed from the map.", { name: placeToDelete.name })}</p>
              </ConfirmationDialog>
            )}
          </div>
        </div>
    </main>
  );
}
