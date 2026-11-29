import { useEffect } from "react";
import Map, { GeolocateControl } from "../../locations/components/TomTomMap";
import { MapCamera } from "../../locations/components/MapCamera";
import { tomTomKey } from "../../locations/services/tomTomConfig";
import "../../locations/components/mapControls.css";
import { Button, ErrorState, showToast } from "../../../components/ui";
import { AnimateIcon } from "../../../components/animate-ui/icons/icon";
import { Home } from "../../../components/animate-ui/icons/home";
import { Settings } from "../../../components/animate-ui/icons/settings";
import { ChevronDown } from "../../../components/animate-ui/icons/chevron-down";
import { Key } from "../../../components/animate-ui/icons/key";
import { MapPin } from "../../../components/animate-ui/icons/map-pin";
import { useLocale } from "../../../context/LocaleContext";
import { PlaceDialog } from "./PlaceDialog";
import { LocationSearch } from "../../locations/components/LocationSearch";
import { HomeLocationMarker } from "../../locations/components/HomeLocationMarker";
import { MapLoadingOverlay } from "../../locations/components/MapLoadingOverlay";
import { MapDraftMarker } from "../../locations/components/MapDraftMarker";
import { findPlaceAt } from "../../locations/utils/findPlaceAt";
import { PhotoMarkers } from "../../locations/components/LocationMap";
import { MapSelectionToolbar } from "../../locations/components/MapSelectionToolbar";
import { viewportBounds } from "../../locations/utils/mapBounds";
import { usePlaceMapController, PlaceMarkers, type Props } from "./PlaceMapShared";
export type { PlaceMapSettings, PlaceMarkerPreviewProps } from "./PlaceMapShared";

function MapContent(props: Props) {
  const {
  DialogComponent = PlaceDialog,
  MarkerPreview,
  PhotoMarkerPreview,
  places, photos = [], selectedPhoto, photoRelocating = false, selectedId, draft, picking, editorOpen, relocatingPlace, homeLocation,
  homeLocationReady, homePicking, homeRelocationDraft, homeActionDisabled, onSelect, onPick, onPickHome, onMoveHome, onConfirmHomeRelocation, onCancelHomeRelocation,
  onHomeClick, onCreateAtCurrentLocation, onBrowseAlbums,
  canChange, onMove, onDelete, onEdit, onEditDraft, onConfirmRelocation, onCancelRelocation, onCancelSelection, onCancelDraft,
  canMovePhoto, onSelectPhoto, onMovePhoto, onEditPhoto, onConfirmPhotoMove, settingsRef, onBoundsChange, onAddToolbarChange,
} = props;
  const { t, mapRef, scenesRef, loaded, setLoaded, failed, setFailed, showMarkers, setShowMarkers, showPhotoMarkers, setShowPhotoMarkers, addChoiceOpen, setAddChoiceOpen, homeRequest, setHomeRequest, homeHovered, onHomeHoverChange, homeSelected, setHomeSelected, markerDragging, setMarkerDragging, focusRequest, setFocusRequest, relocating, photoDraftChanged, mapPlaces, addPlace, focusCoordinate, selected, selectSearchResult } = usePlaceMapController(props);

  useEffect(() => {
    props.onLoadingSettledChange?.(loaded || failed);
  }, [props.onLoadingSettledChange, loaded, failed]);

  if (failed)
    return <ErrorState message="The map could not load. Check your connection and try again. Adding places requires the map." onRetry={() => { setLoaded(false); setFailed(false); }} />;

  return (
    <div className="place__map map-controls" data-relocating={relocating || undefined} role="region" aria-label={t("Places map")}>
      <Map
        ref={mapRef}
        homeLocation={homeLocation}
        homeLocationReady={homeLocationReady}
        initialLocations={selected || selectedPhoto ? undefined : places}
        cursor={picking || homePicking || relocating || homeRelocationDraft ? "crosshair" : undefined}
        onLoad={(event) => {
          setLoaded(true);
          onBoundsChange?.(viewportBounds(event.target.getBounds()));
        }}
        onMoveEnd={(event) => onBoundsChange?.(viewportBounds(event.target.getBounds()))}
        onError={() => { setLoaded(false); setFailed(true); }}
        onClick={(event) => {
          if (scenesRef.current?.open
            || document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')) return;
          const place = findPlaceAt(event);
          const point = place
            ? { latitude: place.latitude, longitude: place.longitude }
            : (() => {
                const wrapped = event.lngLat.wrap();
                return { latitude: wrapped.lat, longitude: wrapped.lng };
              })();
          if (homeRelocationDraft) {
            onMoveHome?.(point);
            return;
          }
          if (homePicking) {
            onPickHome(point);
            return;
          }
          if (photoRelocating) {
            onMovePhoto(selectedPhoto!, point);
            return;
          }
          if (relocating) {
            onPick(point);
            return;
          }
          if (place) {
            onPick(point, place.placeName);
            return;
          }
          onPick(point);
        }}
      >
        <GeolocateControl
          disabled={!loaded}
          onGeolocate={(event) => {
            const coordinate = {
              latitude: event.coords.latitude,
              longitude: event.coords.longitude,
            };
            if (homeRelocationDraft) onMoveHome?.(coordinate);
            else if (homePicking) onPickHome(coordinate);
            else if (!relocating) onPick(coordinate);
          }}
          onError={() => showToast.error(t("Could not determine your current location. Check location permission and try again."))}
        />
        <MapCamera selected={selected ?? selectedPhoto?.location ?? draft} selectionId={selected?.id ?? selectedPhoto?.id}
          ready={loaded} homeLocation={homeLocation} homeRequest={homeRequest} focusRequest={focusRequest} />
        {loaded && homeRelocationDraft && (
          <MapSelectionToolbar editAction="confirm" label={t("Home location")}
            onEdit={onConfirmHomeRelocation}
            onCancel={onCancelHomeRelocation} />
        )}
        {loaded && !homeRelocationDraft && !homePicking && (selected && !picking || selectedPhoto && !picking || !selected && !selectedPhoto && (picking || relocating || editorOpen) && draft) && (
          <MapSelectionToolbar
            onEdit={selected
              ? canChange(selected) ? () => onEdit(selected) : undefined
              : selectedPhoto ? photoRelocating ? onConfirmPhotoMove : canMovePhoto(selectedPhoto) ? () => onEditPhoto(selectedPhoto) : undefined
              : relocating ? onConfirmRelocation : () => { if (draft) focusCoordinate(draft); onEditDraft(); }}
            editAction={photoRelocating || relocatingPlace || (!selected && !selectedPhoto) ? "confirm" : "edit"}
            onCancel={photoRelocating ? onCancelSelection : relocatingPlace ? onCancelRelocation : selected || selectedPhoto ? onCancelSelection : onCancelDraft} />
        )}
        {homeLocation && !relocating && (
          <HomeLocationMarker location={homeLocation} variant="place" onHoverChange={onHomeHoverChange} onSelectionChange={setHomeSelected} onDragChange={setMarkerDragging}
            onRelocate={onMoveHome} onClick={() => {
            onHomeClick();
            mapRef.current?.jumpTo({
              center: [homeLocation.longitude, homeLocation.latitude],
              zoom: Math.max(mapRef.current.getZoom(), 18),
            });
          }} />
        )}
        {showMarkers && !photoRelocating && (
          <PlaceMarkers places={mapPlaces} selectedId={selectedId} ready={loaded}
            MarkerPreview={MarkerPreview}
            homeLocation={homeLocation} homeHovered={homeHovered || homeSelected} onHomeHoverChange={onHomeHoverChange}
            hidePreview={relocating || !!homeRelocationDraft || markerDragging} hideCount={!!homeRelocationDraft} onDragChange={setMarkerDragging}
            canChange={(place) => !relocating && canChange(place)} onMove={onMove} onDelete={onDelete} onSelect={(item) => {
            if (relocating) return;
            setFocusRequest((request) => request + 1);
            onSelect(item);
          }} />
        )}
        {showPhotoMarkers && <PhotoMarkers MarkerPreview={PhotoMarkerPreview}
          media={photoRelocating && selectedPhoto ? photos.filter((item) => item.id === selectedPhoto.id) : photos}
          selected={selectedPhoto} ready={loaded} homeLocation={homeLocation} homeHovered={homeHovered || homeSelected}
          onHomeHoverChange={onHomeHoverChange} hidePreview={photoRelocating || !!homeRelocationDraft || markerDragging} hideCount={!!homeRelocationDraft} onDragChange={setMarkerDragging}
          onSelect={(photo) => {
            if (selectedPhoto?.id !== photo.id) setFocusRequest((request) => request + 1);
            onSelectPhoto(photo);
          }}
          canMove={(photo) => canMovePhoto(photo)} onMove={onMovePhoto} />}
        {draft && (picking || !!relocatingPlace || photoDraftChanged) && (
          <MapDraftMarker location={draft} label={t("Click the map or drag to set a location")}
            draggable={picking || relocating} onPick={onPick}
            onClick={picking ? onCancelDraft : undefined} />
        )}
        {homeRelocationDraft && <MapDraftMarker location={homeRelocationDraft} label={t("Change home location")}
          draggable onPick={(coordinate) => onMoveHome?.(coordinate)} />}
      </Map>
      {!props.onLoadingSettledChange && <MapLoadingOverlay ready={loaded} className="map-loading-overlay" />}
      <LocationSearch
        disabled={!loaded}
        onFocus={() => {
          if (window.matchMedia("(max-width: 640px)").matches) {
            if (scenesRef.current) scenesRef.current.open = false;
          }
        }}
        onSelect={selectSearchResult}
      />
      {addChoiceOpen && <DialogComponent title={t("Add")} onClose={() => setAddChoiceOpen(false)}>
        <div className="place__add-choices">
          <Button onClick={() => { setAddChoiceOpen(false); onBrowseAlbums(); }}>{t("Go to albums")}</Button>
          <Button onClick={() => { setAddChoiceOpen(false); addPlace(); }}>{t("Add place")}</Button>
        </div>
      </DialogComponent>}
      <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
        <button
          type="button"
          className="place__map-home-control"
          aria-label={t(homeLocation ? "Go to home" : "Home location")}
          disabled={!loaded || !homeLocationReady || homeActionDisabled}
          onClick={() => {
            if (homeLocation) {
              setHomeRequest((request) => request + 1);
              if (scenesRef.current) scenesRef.current.open = false;
            }
            onHomeClick();
          }}
        >
          <Home size={18} aria-hidden="true" />
        </button>
      </AnimateIcon>
      <details ref={scenesRef} className="place__scenes" aria-label={t("Map settings")}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          if (event.target instanceof Element && event.target.closest("summary")) return;
          if (scenesRef.current) scenesRef.current.open = false;
        }}>
        <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
          <summary
            className="place__scenes-title"
            aria-label={t("Setting")}
          >
            <Settings size={20} aria-hidden="true" />
            <span className="place__scenes-label">{t("Setting")}</span>
            <span className="place__scenes-chevron" aria-hidden="true">
              <ChevronDown size={16} animate={false} />
            </span>
          </summary>
        </AnimateIcon>
        <div className="place__scene-list">
          <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
            <button type="button" className="place__scene" aria-pressed={showPhotoMarkers}
              onClick={() => {
                const next = !showPhotoMarkers;
                if (settingsRef) { settingsRef.current.showPhotoMarkers = next; if (next) settingsRef.current.showMarkers = false; }
                setShowPhotoMarkers(next);
                if (next) setShowMarkers(false);
              }}>
              <span className="place__scene-icon" aria-hidden="true"><MapPin size={20} /></span>
              <span className="place__scene-copy"><strong>{t("Photos")}</strong></span>
            </button>
          </AnimateIcon>
          <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
            <button type="button" className="place__scene" aria-pressed={showMarkers}
              onClick={() => {
                const next = !showMarkers;
                if (settingsRef) { settingsRef.current.showMarkers = next; if (next) settingsRef.current.showPhotoMarkers = false; }
                setShowMarkers(next);
                if (next) setShowPhotoMarkers(false);
              }}>
              <span className="place__scene-icon" aria-hidden="true"><Key size={20} /></span>
              <span className="place__scene-copy"><strong>{t("Places")}</strong></span>
            </button>
          </AnimateIcon>
        </div>
      </details>
    </div>
  );
}

export function PlaceMap(props: Props) {
  const { t } = useLocale();
  useEffect(() => {
    if (!tomTomKey) props.onLoadingSettledChange?.(true);
  }, [props.onLoadingSettledChange]);
  if (!tomTomKey) return <p className="place__map-message" role="status">{t("Set VITE_TOMTOM_API_KEY to enable the map.")}</p>;
  return <MapContent {...props} />;
}
