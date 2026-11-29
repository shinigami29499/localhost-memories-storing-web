import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ErrorState } from "@/components/ui";
import { useLocale } from "@/context/LocaleContext";
import { MapCamera } from "@/features/locations/components/MapCamera";
import Map, { requestMapPosition, type MapRef } from "@/features/locations/components/TomTomMap";
import { tomTomKey } from "@/features/locations/services/tomTomConfig";
import { findPlaceAt } from "@/features/locations/utils/findPlaceAt";
import { viewportBounds } from "@/features/locations/utils/mapBounds";
import { PlaceMarkers, type Props as SharedMapProps } from "@/features/place/components/PlaceMapShared";
import type { PlaceCoordinate } from "@/features/place/types";
import { useMobileMenuAction } from "../layout/MobileMenuAction";
import { MobileMapDraftMarker } from "./MobileMapDraftMarker";
import { MapSelectionToolbar } from "./MobileMapSelectionToolbar";
import { MobilePlaceClusterMarker } from "./MobilePlaceClusterMarker";
import { MobilePlaceMarker } from "./MobilePlaceMarker";
import "./mobile-map-controls.css";

interface Props extends Pick<SharedMapProps,
  | "onLoadingSettledChange" | "MarkerPreview" | "onBoundsChange" | "places" | "selectedId"
  | "draft" | "picking" | "editorOpen" | "relocatingPlace" | "onSelect" | "onEdit" | "onEditDraft"
  | "onConfirmRelocation" | "onCancelRelocation" | "onCancelSelection" | "onCancelDraft"
  | "canChange" | "onMove" | "onDelete" | "onPick"> {
  submitting: boolean;
  onStartCreate: (coordinate: PlaceCoordinate | null) => void;
}

export function MobilePlaceMap({
  onLoadingSettledChange, MarkerPreview, onBoundsChange, places, selectedId, draft, picking,
  editorOpen, relocatingPlace, onSelect, onEdit, onEditDraft, onConfirmRelocation,
  onCancelRelocation, onCancelSelection, onCancelDraft, canChange, onMove, onDelete, onPick,
  submitting, onStartCreate,
}: Props) {
  const { t } = useLocale();
  const mapRef = useRef<MapRef>(null);
  const locatingRef = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [markerDragging, setMarkerDragging] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const selected = places.find((place) => place.id === selectedId);
  const visiblePlaces = relocatingPlace ? places.filter((place) => place.id === relocatingPlace.id) : places;

  const addPlace = useCallback(() => {
    const map = mapRef.current;
    if (!map || locatingRef.current) return;
    locatingRef.current = true;
    setLocating(true);
    const finish = (coordinate: PlaceCoordinate | null) => {
      if (mapRef.current !== map) return;
      locatingRef.current = false;
      setLocating(false);
      onStartCreate(coordinate);
    };
    requestMapPosition(
      ({ coords }) => finish({ latitude: coords.latitude, longitude: coords.longitude }),
      () => finish(null),
    );
  }, [onStartCreate]);
  const canAdd = loaded && !failed && !submitting && !picking && !editorOpen && !relocatingPlace;
  useMobileMenuAction(t("Add place"), canAdd ? addPlace : undefined, locating);

  useEffect(() => {
    onLoadingSettledChange?.(!tomTomKey || loaded || failed);
  }, [onLoadingSettledChange, loaded, failed]);

  if (!tomTomKey) return <p className="place__map-message" role="status">{t("Set VITE_TOMTOM_API_KEY to enable the map.")}</p>;

  if (failed) {
    return <ErrorState message="The map could not load. Check your connection and try again. Adding places requires the map."
      onRetry={() => setFailed(false)} />;
  }

  return (
    <div className="place__map map-controls" data-relocating={!!relocatingPlace || undefined} role="region" aria-label={t("Places map")}>
      <Map
        ref={mapRef}
        homeLocation={null}
        homeLocationReady
        initialLocations={selected ? undefined : places}
        cursor={picking || relocatingPlace ? "crosshair" : undefined}
        onLoad={(event) => {
          setLoaded(true);
          onBoundsChange?.(viewportBounds(event.target.getBounds()));
        }}
        onMoveEnd={(event) => onBoundsChange?.(viewportBounds(event.target.getBounds()))}
        onError={() => { setLoaded(false); setFailed(true); }}
        onClick={(event) => {
          if ((!picking && !relocatingPlace) || document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')) return;
          const place = findPlaceAt(event);
          const point = place ?? event.lngLat.wrap();
          const coordinate = "latitude" in point ? { latitude: point.latitude, longitude: point.longitude }
            : { latitude: point.lat, longitude: point.lng };
          onPick(coordinate, relocatingPlace ? undefined : place?.placeName);
        }}
      >
        <MapCamera selected={selected ?? draft} selectionId={selected?.id} ready={loaded}
          homeLocation={null} homeRequest={0} focusRequest={focusRequest} />
        <PlaceMarkers ClusterComponent={MobilePlaceClusterMarker} MarkerComponent={MobilePlaceMarker}
          places={visiblePlaces} selectedId={selectedId} ready={loaded} MarkerPreview={MarkerPreview}
          hidePreview={picking || !!relocatingPlace || markerDragging} onDragChange={setMarkerDragging}
          canChange={(place) => !relocatingPlace && !picking && canChange(place)} onMove={onMove} onDelete={onDelete}
          onSelect={(place) => {
            if (relocatingPlace || picking || locating) return;
            setFocusRequest((request) => request + 1);
            onSelect(place);
          }} />
        {draft && (picking || relocatingPlace) && (
          <MobileMapDraftMarker location={draft} label={t("Click the map or drag to set a location")}
            draggable onPick={onPick} onClick={picking ? onCancelDraft : undefined} />
        )}
      </Map>
      {loaded && selected && !picking && !relocatingPlace && !editorOpen && (
        <MapSelectionToolbar inline onEdit={canChange(selected) && !locating ? () => onEdit(selected) : undefined}
          onCancel={onCancelSelection} />
      )}
      {loaded && draft && (picking || relocatingPlace) && (
        <MapSelectionToolbar inline editAction="confirm" onEdit={relocatingPlace ? onConfirmRelocation : onEditDraft}
          onCancel={relocatingPlace ? onCancelRelocation : onCancelDraft} />
      )}
      {picking && !draft && (
        <div className="place__notice place__map-pick-notice" role="status">
          <span>{t("Click the map or a place label to drop the marker for this place.")}</span>
          <Button type="button" variant="secondary" onClick={onCancelDraft}>{t("Cancel")}</Button>
        </div>
      )}
    </div>
  );
}
