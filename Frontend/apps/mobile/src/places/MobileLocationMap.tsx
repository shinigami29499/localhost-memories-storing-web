import Map, { GeolocateControl } from "@/features/locations/components/TomTomMap";
import { MapCamera } from "@/features/locations/components/MapCamera";
import { tomTomKey } from "@/features/locations/services/tomTomConfig";
import "./mobile-map-controls.css";
import { ErrorState, showToast } from "@/components/ui";
import { AnimateIcon } from "@/components/animate-ui/icons/icon";
import { MapPin } from "@/components/animate-ui/icons/map-pin";
import { Home } from "@/components/animate-ui/icons/home";
import { LibraryBig } from "lucide-react";
import { Settings } from "@/components/animate-ui/icons/settings";
import { ChevronDown } from "@/components/animate-ui/icons/chevron-down";
import { MobileLocationSearch as LocationSearch } from "./MobileLocationSearch";
import { MobileHomeLocationMarker as HomeLocationMarker } from "./MobileHomeLocationMarker";
import { MobileMapLoadingOverlay as MapLoadingOverlay } from "./MobileMapLoadingOverlay";
import { MobileMapDraftMarker as MapDraftMarker } from "./MobileMapDraftMarker";
import { MobilePhotoPin } from "./MobilePhotoPin";
import { MobilePhotoClusterMarker } from "./MobilePhotoClusterMarker";
import { useLocale } from "@/context/LocaleContext";
import { findPlaceAt } from "@/features/locations/utils/findPlaceAt";
import { viewportBounds } from "@/features/locations/utils/mapBounds";
import { MapSelectionToolbar } from "./MobileMapSelectionToolbar";
import { useLocationMapController, PhotoMarkers, type Props } from "@/features/locations/components/LocationMapShared";

function MapContent(props: Props) {
  const {
  MarkerPreview,
  media, selected, focused, draft, editable, editing, relocating, onConfirmRelocation, homeLocation, homeLocationReady, homePicking, homeRelocationDraft, homeActionDisabled,
  onSelect, onEdit, onCancelSelection, canMove, onMove, onPick, onPickHome, onMoveHome, onConfirmHomeRelocation, onCancelHomeRelocation, onHomeClick, onBrowseAlbums, onBoundsChange,
} = props;
  const { t, mapRef, scenesRef, loaded, setLoaded, failed, setFailed, showMarkers, setShowMarkers, homeRequest, setHomeRequest, homeHovered, onHomeHoverChange, homeSelected, setHomeSelected, markerDragging, setMarkerDragging, focusRequest, setFocusRequest, initialLocations, markerMedia, draftDiffers, cameraTarget, selectSearchResult } = useLocationMapController(props);

  if (failed)
    return <ErrorState message="The map could not load. Check your connection and try again. Setting photo locations requires the map." onRetry={() => setFailed(false)} />;

  return (
    <div className="locations__map map-controls" data-relocating={relocating || undefined} role="region" aria-label={t("Photo locations")}>
      <Map
        ref={mapRef}
        homeLocation={homeLocation}
        homeLocationReady={homeLocationReady}
        initialLocations={cameraTarget?.location ? undefined : initialLocations}
        cursor={(editable || homePicking || homeRelocationDraft) ? "crosshair" : undefined}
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
          const point = event.lngLat.wrap();
          const location = place ?? { latitude: point.lat, longitude: point.lng };
          if (homeRelocationDraft) onMoveHome?.(location);
          else if (homePicking) onPickHome(location);
          else if (editable) onPick(location);
        }}
      >
        <GeolocateControl
          disabled={!loaded}
          onGeolocate={(event) => {
            const location = {
              latitude: event.coords.latitude,
              longitude: event.coords.longitude,
            };
            if (homeRelocationDraft) onMoveHome?.(location);
            else if (homePicking) onPickHome(location);
            else if (editable) onPick(location);
          }}
          onError={() => showToast.error(t("Could not determine your current location. Check location permission and try again."))}
        />
        <MapCamera selected={cameraTarget?.location} selectionId={cameraTarget?.id}
          ready={loaded} homeLocation={homeLocation} homeRequest={homeRequest} focusRequest={focusRequest} />
        {loaded && homeRelocationDraft && (
          <MapSelectionToolbar editAction="confirm" label={t("Home location")}
            onEdit={onConfirmHomeRelocation}
            onCancel={onCancelHomeRelocation} />
        )}
        {loaded && !homeRelocationDraft && selected?.location && !homePicking && (
          <MapSelectionToolbar
            onEdit={relocating ? onConfirmRelocation : canMove(selected) ? () => onEdit(selected) : undefined}
            editAction={relocating ? "confirm" : "edit"} onCancel={onCancelSelection} />
        )}
        {homeLocation && !relocating && (
          <HomeLocationMarker location={homeLocation} variant="locations" onHoverChange={onHomeHoverChange} onSelectionChange={setHomeSelected} onDragChange={setMarkerDragging}
            onRelocate={onMoveHome} onClick={() => {
            onHomeClick();
            mapRef.current?.jumpTo({
              center: [homeLocation.longitude, homeLocation.latitude],
              zoom: Math.max(mapRef.current.getZoom(), 18),
            });
          }} />
        )}
        {showMarkers && <PhotoMarkers ClusterComponent={MobilePhotoClusterMarker} PinComponent={MobilePhotoPin} MarkerPreview={MarkerPreview} homeLocation={homeLocation} homeHovered={homeHovered || homeSelected} onHomeHoverChange={onHomeHoverChange} media={markerMedia} selected={selected} ready={loaded} hidePreview={!!relocating || !!homeRelocationDraft || markerDragging} hideCount={!!homeRelocationDraft} onDragChange={setMarkerDragging}
          onSelect={(item) => {
            if (selected?.id !== item.id) setFocusRequest((request) => request + 1);
            onSelect(item);
          }} canMove={(item) => canMove(item)} onMove={onMove} />}
          {editable && draft && (relocating || editing && draftDiffers) && (
          <MapDraftMarker location={draft} label={t("Click the map or drag to set a location")}
            draggable={editable} onPick={onPick} />
        )}
        {homeRelocationDraft && <MapDraftMarker location={homeRelocationDraft} label={t("Change home location")}
          draggable onPick={(location) => onMoveHome?.(location)} />}
      </Map>
      <MapLoadingOverlay ready={loaded} className="map-loading-overlay" />
      <LocationSearch
        disabled={!loaded}
        onFocus={() => {
          if (window.matchMedia("(max-width: 640px)").matches) {
            if (scenesRef.current) scenesRef.current.open = false;
          }
        }}
        onSelect={selectSearchResult}
      />
      <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
        <button
          type="button"
          className="locations__add-marker-control"
          aria-label={t("Go to albums")}
          disabled={!loaded || homeActionDisabled}
          onClick={() => {
            if (scenesRef.current) scenesRef.current.open = false;
            onBrowseAlbums();
          }}
        >
          <LibraryBig size={20} aria-hidden="true" />
        </button>
      </AnimateIcon>
      <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
        <button
          type="button"
          className="locations__map-home-control"
          aria-label={t(homeLocation ? "Go to home" : "Set home location")}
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
      <details ref={scenesRef} className="locations__scenes" aria-label={t("Map settings")}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          if (event.target instanceof Element && event.target.closest("summary")) return;
          if (scenesRef.current) scenesRef.current.open = false;
        }}>
        <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
          <summary
            className="locations__scenes-title"
            aria-label={t("Setting")}
          >
            <Settings size={20} aria-hidden="true" />
            <span>{t("Setting")}</span>
            <span className="locations__scenes-chevron" aria-hidden="true">
              <ChevronDown size={16} animate={false} />
            </span>
          </summary>
        </AnimateIcon>
        <div className="locations__scene-list">
          <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
            <button type="button" className="locations__scene" aria-pressed={showMarkers}
              onClick={() => setShowMarkers((visible) => !visible)}>
              <span className="locations__scene-icon" aria-hidden="true">
                <MapPin size={20} />
              </span>
              <span className="locations__scene-copy">
                <strong>{t("Photo markers")}</strong>
              </span>
            </button>
          </AnimateIcon>
        </div>
      </details>
    </div>
  );
}

export function MobileLocationMap(props: Props) {
  const { t } = useLocale();
  if (!tomTomKey) return <p className="locations__map-message" role="status">{t("Set VITE_TOMTOM_API_KEY to enable the map.")}</p>;
  return <MapContent {...props} />;
}
