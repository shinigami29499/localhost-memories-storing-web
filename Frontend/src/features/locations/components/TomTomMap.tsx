import {
  createContext, useContext, useEffectEvent, useLayoutEffect, useRef, useState,
  type CSSProperties, type ReactNode, type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Map as MapLibre, Marker as MapLibreMarker, type MapMouseEvent, type MarkerOptions } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useLocale } from "../../../context/LocaleContext";
import { useAuthStore } from "../../../store/authStore";
import { TOMTOM_GEOPOLITICAL_VIEW, TOMTOM_ORIGIN, tomTomKey } from "../services/tomTomConfig";
import type { HomeLocation } from "../types";

export type MapRef = MapLibre;
type MapEvent = { target: MapLibre };
const MapContext = createContext<MapLibre | null>(null);

interface MapSession {
  map: MapLibre;
  ready: boolean;
  initialCameraPending: boolean;
  theme: string;
  hiddenLabelLayers: string[];
  lastLocation: HomeLocation | null;
  locationListeners: Set<(location: HomeLocation) => void>;
}

let session: MapSession | undefined;

const preconnect = document.createElement("link");
preconnect.rel = "preconnect";
preconnect.href = TOMTOM_ORIGIN;
preconnect.crossOrigin = "anonymous";
if (tomTomKey) document.head.append(preconnect);

function disposeMap() {
  const previous = session;
  session = undefined;
  previous?.map.remove();
}

const unsubscribeAuth = useAuthStore.subscribe((current, previous) => {
  if (current.user?.id !== previous.user?.id) disposeMap();
});
function onPageHide(event: PageTransitionEvent) {
  if (!event.persisted) disposeMap();
}
window.addEventListener("pagehide", onPageHide);
if (import.meta.hot) import.meta.hot.dispose(() => {
  preconnect.remove();
  window.removeEventListener("pagehide", onPageHide);
  unsubscribeAuth();
  disposeMap();
});

function mapTheme() {
  const { mobileTheme, theme } = document.documentElement.dataset;
  return (mobileTheme ?? theme) === "dark" ? "dark" : "light";
}

function styleUrl(theme: ReturnType<typeof mapTheme>) {
  return `${TOMTOM_ORIGIN}/maps/orbis/assets/styles/0.*/style?apiVersion=1&map=basic_street-${theme}`;
}

function updateBuildingMode(map: MapLibre, flat: boolean) {
  const layer = "3D - Building";
  if (!map.getLayer(layer)) return;
  if (!flat) {
    const filter = map.getFilter(layer);
    // Orbis ships the extrusion with both visibility and a filter gate turned off.
    if (Array.isArray(filter) && filter[0] === "all" && filter[1] === false) {
      filter[1] = true;
      map.setFilter(layer, filter);
    }
  }
  map.setLayoutProperty(layer, "visibility", flat ? "none" : "visible");
}

function updateLabelMode(active: MapSession, streetLabelsOnly: boolean) {
  const { map, hiddenLabelLayers } = active;
  if (!streetLabelsOnly) {
    for (const id of hiddenLabelLayers) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible");
    }
    hiddenLabelLayers.length = 0;
    return;
  }
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type === "symbol" && layer.source === "vectorTiles" &&
        layer.id !== "TransitLabels - Road" && layer.layout?.visibility !== "none") {
      map.setLayoutProperty(layer.id, "visibility", "none");
      hiddenLabelLayers.push(layer.id);
    }
  }
}

function createSession(host: HTMLDivElement, home: HomeLocation | null, flat: boolean): MapSession {
  const container = document.createElement("div");
  container.style.cssText = "width:100%;height:100%";
  host.append(container);
  const theme = mapTheme();
  try {
    const map = new MapLibre({
      container,
      style: styleUrl(theme),
      center: home ? [home.longitude, home.latitude] : [105.8342, 21.0278],
      zoom: home ? 14 : 6,
      minZoom: 5,
      maxBounds: [[102.14, 8.18], [109.46, 23.39]],
      pitch: flat ? 0 : 38,
      maxPitch: flat ? 0 : 60,
      canvasContextAttributes: { antialias: true },
      pixelRatio: window.devicePixelRatio,
      trackResize: false,
      attributionControl: { compact: false },
      cancelPendingTileRequestsWhileZooming: true,
      maxTileCacheZoomLevels: 3,
      fadeDuration: 0,
      transformRequest: (resource) => {
        const url = new URL(resource, document.baseURI);
        if (url.origin === TOMTOM_ORIGIN || /^https:\/\/[a-d]\.api\.tomtom\.com$/.test(url.origin)) {
          if (tomTomKey) url.searchParams.set("key", tomTomKey);
          if (url.pathname.startsWith("/maps/orbis/map-display/tile/")) {
            url.searchParams.set("view", TOMTOM_GEOPOLITICAL_VIEW);
          }
        }
        return { url: url.href };
      },
    });
    container.querySelector(".maplibregl-ctrl-attrib-button")?.removeAttribute("title");
    const next: MapSession = {
      map, theme, ready: false, initialCameraPending: !home, hiddenLabelLayers: [], lastLocation: null, locationListeners: new Set(),
    };
    map.on("style.load", () => { next.hiddenLabelLayers.length = 0; });
    map.once("load", () => { next.ready = true; });
    return next;
  } catch (error) {
    container.remove();
    throw error;
  }
}

interface Props {
  ref: RefObject<MapRef | null>;
  homeLocation: HomeLocation | null;
  homeLocationReady: boolean;
  initialLocations?: readonly HomeLocation[];
  cursor?: string;
  interactive?: boolean;
  flat?: boolean;
  streetLabelsOnly?: boolean;
  onLoad: (event: MapEvent) => void;
  onMoveEnd: (event: MapEvent) => void;
  onError: () => void;
  onClick: (event: MapMouseEvent) => void;
  children: ReactNode;
}

export default function TomTomMap({
  ref, homeLocation, homeLocationReady, initialLocations, cursor, interactive = true, flat = false,
  streetLabelsOnly = false, children, ...events
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const loaded = useEffectEvent((event: MapEvent) => events.onLoad(event));
  const moved = useEffectEvent((event: MapEvent) => events.onMoveEnd(event));
  const clicked = useEffectEvent((event: MapMouseEvent) => {
    if (interactive) events.onClick(event);
  });
  const failed = useEffectEvent(() => events.onError());
  const acquire = useEffectEvent((element: HTMLDivElement) => session ??= createSession(element, homeLocation, flat));

  useLayoutEffect(() => {
    const element = host.current!;
    let active: MapSession;
    try {
      active = acquire(element);
    } catch {
      failed();
      return;
    }
    const renderer = active.map;
    const container = renderer.getContainer();
    element.append(container);
    ref.current = renderer;
    setMap(renderer);
    const updateStyle = () => {
      if (session !== active) return;
      const theme = mapTheme();
      if (theme === active.theme) return;
      active.theme = theme;
      renderer.setStyle(styleUrl(theme), { diff: false });
    };
    const themeObserver = new MutationObserver(updateStyle);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mobile-theme"] });
    updateStyle();

    const failInitialLoad = () => {
      if (active.ready || session !== active) return;
      disposeMap();
      failed();
    };
    const timeout = window.setTimeout(failInitialLoad, 15_000);
    const onLoad = (event: MapEvent) => {
      window.clearTimeout(timeout);
      loaded(event);
    };
    const onError = (event: { error: Error & { status?: number } }) => {
      if ([401, 403, 429].includes(event.error?.status ?? 0)) failInitialLoad();
    };
    const onClick = (event: MapMouseEvent) => {
      if (active.ready && !(event.originalEvent.target instanceof Element && event.originalEvent.target.closest(".maplibregl-marker"))) clicked(event);
    };
    const onMoveStart = (event: MapEvent & { layoutResize?: boolean }) => {
      if (!event.layoutResize) active.initialCameraPending = false;
    };
    const onMoveEnd = (event: MapEvent) => moved(event);
    const resize = () => {
      if (session === active) renderer.resize({ layoutResize: true });
    };
    resize();
    if (active.ready) onLoad({ target: renderer });
    else renderer.once("load", onLoad);
    renderer.on("error", onError);
    renderer.on("click", onClick);
    renderer.on("movestart", onMoveStart);
    renderer.on("moveend", onMoveEnd);
    const observer = new ResizeObserver(resize);
    observer.observe(element);

    return () => {
      observer.disconnect();
      themeObserver.disconnect();
      window.clearTimeout(timeout);
      renderer.off("load", onLoad);
      renderer.off("error", onError);
      renderer.off("click", onClick);
      renderer.off("movestart", onMoveStart);
      renderer.off("moveend", onMoveEnd);
      ref.current = null;
      if (container.parentNode === element) {
        if (session === active) renderer.stop();
        container.remove();
        queueMicrotask(() => {
          if (container.parentNode !== element) active.initialCameraPending = false;
        });
      }
    };
  }, [ref]);

  useLayoutEffect(() => {
    if (map) map.getCanvas().style.cursor = interactive ? cursor ?? "" : "default";
  }, [map, cursor, interactive]);

  useLayoutEffect(() => {
    const active = session;
    if (!map || active?.map !== map) return;
    const update = () => {
      if (map.getContainer().parentNode === host.current) updateLabelMode(active, streetLabelsOnly);
    };
    update();
    map.on("style.load", update);
    return () => { map.off("style.load", update); };
  }, [map, streetLabelsOnly]);

  useLayoutEffect(() => {
    if (!map || map.getContainer().parentNode !== host.current) return;
    // The renderer persists across previews and interactive screens.
    map.getCanvas().tabIndex = interactive ? 0 : -1;
    for (const handler of [map.dragPan, map.scrollZoom, map.boxZoom,
      map.doubleClickZoom, map.keyboard, map.touchZoomRotate]) {
      if (interactive) handler.enable();
      else handler.disable();
    }
    for (const handler of [map.dragRotate, map.touchPitch]) {
      if (interactive && !flat) handler.enable();
      else handler.disable();
    }
    if (flat) {
      map.keyboard.disableRotation();
      map.touchZoomRotate.disableRotation();
      if (map.getMaxPitch() !== 0) {
        map.jumpTo({ pitch: 0, bearing: 0 }, { layoutResize: true });
        map.setMaxPitch(0);
      }
    } else {
      map.keyboard.enableRotation();
      map.touchZoomRotate.enableRotation();
      if (map.getMaxPitch() === 0) {
        map.setMaxPitch(60);
        map.jumpTo({ pitch: 38 }, { layoutResize: true });
      }
    }
    const updateBuildings = () => updateBuildingMode(map, flat);
    updateBuildings();
    map.on("style.load", updateBuildings);
    return () => { map.off("style.load", updateBuildings); };
  }, [map, interactive, flat]);

  useLayoutEffect(() => {
    const active = session;
    if (!map || active?.map !== map || !active.initialCameraPending) return;
    if (homeLocation) {
      active.initialCameraPending = false;
      map.jumpTo({ center: [homeLocation.longitude, homeLocation.latitude], zoom: 14 });
      return;
    }
    if (!homeLocationReady || !initialLocations?.length) return;
    active.initialCameraPending = false;
    const first = initialLocations[0];
    let west = first.longitude, east = first.longitude;
    let south = first.latitude, north = first.latitude;
    for (const { latitude, longitude } of initialLocations) {
      west = Math.min(west, longitude);
      east = Math.max(east, longitude);
      south = Math.min(south, latitude);
      north = Math.max(north, latitude);
    }
    map.fitBounds([[west, south], [east, north]], { padding: 48, maxZoom: 16, duration: 0 });
  }, [map, homeLocation, homeLocationReady, initialLocations]);

  return <div className="tomtom-map" ref={host} style={{ position: "relative", width: "100%", height: "100%" }}>
    {map && <MapContext.Provider value={map}>{children}</MapContext.Provider>}
  </div>;
}

export function useMap() {
  return { current: useContext(MapContext) };
}

export function requestMapPosition(onPosition: PositionCallback, onError: () => void) {
  const active = session;
  if (!navigator.geolocation || !active) {
    onError();
    return;
  }
  navigator.geolocation.getCurrentPosition((position) => {
    if (active !== session) return;
    const { latitude, longitude } = position.coords;
    const location = { latitude, longitude };
    active.lastLocation = location;
    active.locationListeners.forEach((listener) => listener(location));
    onPosition(position);
  }, () => {
    if (active === session) onError();
  }, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 });
}

interface MarkerProps extends Pick<MarkerOptions, "anchor" | "draggable"> {
  latitude: number;
  longitude: number;
  children: ReactNode;
  style?: CSSProperties;
  onClick?: (event: { originalEvent: MouseEvent }) => void;
  onDrag?: (event: { lngLat: ReturnType<MapLibreMarker["getLngLat"]> }) => void;
  onDragEnd?: MarkerProps["onDrag"];
}

export function Marker({ latitude, longitude, anchor, draggable, children, style, onClick, onDrag, onDragEnd }: MarkerProps) {
  const { current: map } = useMap();
  const [element] = useState(() => document.createElement("div"));
  const marker = useRef<MapLibreMarker | null>(null);
  const position = useEffectEvent((): [number, number] => [longitude, latitude]);
  const click = useEffectEvent((event: MouseEvent) => onClick?.({ originalEvent: event }));
  const drag = useEffectEvent(() => onDrag?.({ lngLat: marker.current!.getLngLat() }));
  const dragEnd = useEffectEvent(() => onDragEnd?.({ lngLat: marker.current!.getLngLat() }));

  useLayoutEffect(() => {
    if (!map) return;
    const pin = new MapLibreMarker({ element, anchor }).setLngLat(position()).addTo(map);
    marker.current = pin;
    const handleClick = (event: MouseEvent) => click(event);
    const handleDrag = () => drag();
    const handleDragEnd = () => dragEnd();
    element.addEventListener("click", handleClick);
    pin.on("drag", handleDrag);
    pin.on("dragend", handleDragEnd);
    return () => {
      element.removeEventListener("click", handleClick);
      pin.off("drag", handleDrag);
      pin.off("dragend", handleDragEnd);
      pin.remove();
      marker.current = null;
    };
  }, [anchor, element, map]);

  useLayoutEffect(() => { marker.current?.setLngLat([longitude, latitude]); }, [anchor, map, longitude, latitude]);
  useLayoutEffect(() => { marker.current?.setDraggable(!!draggable); }, [anchor, map, draggable]);
  useLayoutEffect(() => {
    element.style.zIndex = style?.zIndex?.toString() ?? "";
    element.style.pointerEvents = style?.pointerEvents ?? "";
  }, [element, style?.zIndex, style?.pointerEvents]);
  return createPortal(children, element);
}

export function GeolocateControl({ disabled, onGeolocate, onError }: {
  disabled: boolean;
  onGeolocate: (event: GeolocationPosition) => void;
  onError: () => void;
}) {
  const { t } = useLocale();
  const { current: map } = useMap();
  const [location, setLocation] = useState(() => session?.lastLocation ?? null);
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  const callbacks = useRef({ onGeolocate, onError });
  useLayoutEffect(() => { callbacks.current = { onGeolocate, onError }; }, [onGeolocate, onError]);
  useLayoutEffect(() => {
    mounted.current = true;
    const active = session;
    active?.locationListeners.add(setLocation);
    return () => {
      mounted.current = false;
      active?.locationListeners.delete(setLocation);
    };
  }, []);

  const locate = () => {
    if (!map) return;
    setPending(true);
    requestMapPosition((position) => {
      if (!mounted.current) return;
      const { latitude, longitude } = position.coords;
      setPending(false);
      map.jumpTo({ center: [longitude, latitude], zoom: Math.max(14, map.getZoom()) });
      callbacks.current.onGeolocate(position);
    }, () => {
      if (!mounted.current) return;
      setPending(false);
      callbacks.current.onError();
    });
  };

  return <>
    {location && <Marker {...location}><span className="maplibregl-user-location-dot" aria-hidden="true" /></Marker>}
    <div className="maplibregl-ctrl-bottom-left">
      <div className="maplibregl-ctrl maplibregl-ctrl-group">
        <button className="maplibregl-ctrl-geolocate" type="button"
          aria-label={t("Find my location")} onClick={locate} disabled={disabled || pending}>
          <span className="maplibregl-ctrl-icon" aria-hidden="true" />
        </button>
      </div>
    </div>
  </>;
}
