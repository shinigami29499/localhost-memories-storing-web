import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Box, LocateFixed, Map as MapIcon, PencilLine } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { GeoJSONSource } from "maplibre-gl";
import { Button, IconButton, showToast } from "@/components/ui";
import { UserAvatar } from "@/components/common/UserAvatar";
import { useLocale } from "@/context/LocaleContext";
import type { Album } from "@/features/albums/types";
import Map, { Marker, requestMapPosition, useMap, type MapRef } from "@/features/locations/components/TomTomMap";
import { tomTomKey } from "@/features/locations/services/tomTomConfig";
import { reverseGeocode } from "@/features/locations/services/tomTomLocationDetails";
import type { HomeLocation } from "@/features/locations/types";
import { MobileLocationSearch } from "../places/MobileLocationSearch";
import { useAnimationStore } from "@/store/animationStore";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import "./mobile-album-location.css";

interface Props {
  location: HomeLocation | null;
  owner: Album["owner"];
  editing: boolean;
  readOnly?: boolean;
  saving?: boolean;
  onClose?: () => void;
  onConfirm?: (location: HomeLocation) => void;
  origin?: DOMRect | null;
  getReturnBounds?: () => DOMRect | null;
  returnFocus?: HTMLElement | null;
  onNavigate?: () => void;
  closing?: boolean;
  onExited?: () => void;
  exitAction?: { label: string; icon: ReactNode };
  hasExitSideAction?: boolean;
}

const sideExit = "var(--album-location-side-offscreen)";
const sideEasing = "cubic-bezier(.42, 0, .58, 1)";
const exitMotion = { duration: 600, easing: sideEasing };
const slideEasing = "cubic-bezier(.4, 0, .2, 1)";
const pinClearance = "album-location-pin-clearance";
const savedLocationZoom = 17;
const previewLocationZoom = 18;
const currentLocationZoom = 18;

function AlbumPinClearance({ latitude, longitude }: HomeLocation) {
  const { current: map } = useMap();
  const pinData = useEffectEvent(() => ({
    type: "Feature" as const,
    properties: {},
    geometry: { type: "Point" as const, coordinates: [longitude, latitude] },
  }));
  useEffect(() => {
    if (!map) return;
    const reserve = () => {
      if (map.getSource(pinClearance)) return;
      if (!map.hasImage(pinClearance)) {
        const width = 48;
        const height = 44;
        map.addImage(pinClearance, { width, height, data: new Uint8Array(width * height * 4) });
      }
      map.addSource(pinClearance, { type: "geojson", data: pinData() });
      // The invisible icon reserves screen space for the HTML pin.
      map.addLayer({
        id: pinClearance, type: "symbol", source: pinClearance,
        layout: {
          "icon-image": pinClearance, "icon-anchor": "bottom",
          "icon-allow-overlap": true, "icon-ignore-placement": false,
        },
      });
    };
    if (map.isStyleLoaded()) reserve();
    else map.once("idle", reserve);
    map.on("style.load", reserve);
    return () => {
      map.off("style.load", reserve);
      map.off("idle", reserve);
      if (map.getLayer(pinClearance)) map.removeLayer(pinClearance);
      if (map.getSource(pinClearance)) map.removeSource(pinClearance);
      if (map.hasImage(pinClearance)) map.removeImage(pinClearance);
    };
  }, [map]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>(pinClearance)?.setData(pinData());
  }, [map, latitude, longitude]);
  return null;
}

export function MobileAlbumLocationMap({
  location, owner, editing, readOnly = false, saving, onClose, onConfirm, origin, getReturnBounds, returnFocus, onNavigate,
  closing = false, onExited, exitAction, hasExitSideAction = false,
}: Props) {
  const { t } = useLocale();
  const mapRef = useRef<MapRef>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const initialized = useRef(false);
  const positionRequest = useRef(0);
  const motionEnabled = useAnimationStore((state) => state.enabled);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const callbacks = useRef({ onClose, saving });
  callbacks.current = { onClose, saving };
  const [draft, setDraft] = useState(location);
  const [replacesEdit] = useState(hasExitSideAction);
  const [loaded, setLoaded] = useState(false);
  const [threeDimensional, setThreeDimensional] = useState(false);
  const [failed, setFailed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const address = useQuery({
    queryKey: ["tomtom-reverse-geocode", draft?.latitude, draft?.longitude],
    queryFn: ({ signal }) => reverseGeocode(draft!, signal),
    enabled: editing && readOnly && loaded && !!draft && !closing,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => () => {
    positionRequest.current += 1;
  }, []);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    if (closing) positionRequest.current += 1;
  }, [closing]);

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useLayoutEffect(() => {
    const button = editorRef.current?.querySelector<HTMLButtonElement>(".mobile-album-location__confirm");
    if (!editing || !button || !motionEnabled || reducedMotion) return;
    const target = button.getBoundingClientRect();
    const source = origin ?? editorRef.current?.querySelector(".mobile-album-location__actions")?.getBoundingClientRect();
    if (!source) return;
    const animation = button.animate([
      { width: `${source.width}px`, transform: `translate(${source.left - target.left}px, ${source.top - target.top}px)` },
      { width: `${target.width}px`, transform: "translate(0, 0)" },
    ], { duration: 400, easing: "cubic-bezier(.22, 1, .36, 1)" });
    return () => animation.cancel();
  }, [editing, origin, motionEnabled, reducedMotion]);

  const exited = useRef(onExited);
  exited.current = onExited;
  const hasExitLabel = Boolean(exitAction);
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editing || !closing || saving || !editor) return;
    if (!motionEnabled || reducedMotion) {
      exited.current?.();
      return;
    }
    const animations: Animation[] = [];
    const run = (selector: string, keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      const element = editor.querySelector<HTMLElement>(selector);
      if (element) animations.push(element.animate(keyframes, { fill: "forwards", ...options }));
    };
    run(":scope > .tomtom-map", [{ opacity: 1 }, { opacity: 0 }], exitMotion);
    run(":scope > .mobile-album-location__backdrop", [{ opacity: 1 }, { opacity: 0 }], exitMotion);
    run(".mobile-album-location__search", [{ opacity: 1 }, { opacity: 0 }], exitMotion);
    const exitSide = (selector: string, translate?: string) => {
      const button = editor.querySelector<HTMLElement>(selector);
      if (!button) return;
      const style = getComputedStyle(button);
      animations.push(button.animate([
        { opacity: style.opacity, translate: style.translate },
        { opacity: 0, translate: translate ?? style.translate },
      ], { ...exitMotion, fill: "forwards" }));
    };
    exitSide(".mobile-album-location__actions > .mobile-album-location__back", `calc(-1 * ${sideExit}) 0`);
    if (!replacesEdit) {
      exitSide(".mobile-album-location__locate", hasExitSideAction ? undefined : `${sideExit} 0`);
    }
    run(".mobile-album-location__details--readonly", [{ opacity: 1 }, { opacity: 0 }],
      exitMotion);
    const confirm = editor.querySelector<HTMLElement>(".mobile-album-location__confirm");
    const target = getReturnBounds?.() ?? origin;
    if (confirm && target) {
      const current = confirm.getBoundingClientRect();
      const { transform, width } = getComputedStyle(confirm);
      const offset = new DOMMatrixReadOnly(transform === "none" ? undefined : transform);
      animations.push(confirm.animate([
        { width, transform },
        { width: `${target.width}px`, transform: `translate(${target.left - current.left + offset.e}px, ${target.top - current.top + offset.f}px)` },
      ], { ...exitMotion, fill: "forwards" }));
    }
    const swapLabel = (selector: string, end: Keyframe) => {
      const label = editor.querySelector<HTMLElement>(selector);
      if (!label) return;
      const { translate, opacity } = getComputedStyle(label);
      animations.push(label.animate([{ translate, opacity }, end], { duration: 250, easing: slideEasing, fill: "forwards" }));
    };
    if (hasExitLabel) {
      swapLabel(".mobile-album-location__confirm-current", { translate: "0 var(--album-location-label-shift)", opacity: 0 });
      swapLabel(".mobile-album-location__confirm-next", { translate: "0 0", opacity: 1 });
    }
    let cancelled = false;
    void Promise.all(animations.map((animation) => animation.finished)).then(() => {
      if (!cancelled) exited.current?.();
    }, () => undefined);
    return () => {
      cancelled = true;
      animations.forEach((animation) => animation.cancel());
    };
  }, [editing, closing, saving, motionEnabled, reducedMotion, origin, getReturnBounds, hasExitSideAction, hasExitLabel, replacesEdit]);

  useEffect(() => {
    if (!editing) return;
    const shell = document.querySelector<HTMLElement>(".mobile-shell");
    const previousInert = shell?.inert;
    const previousFocus = returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (shell) shell.inert = true;
    editorRef.current?.querySelector<HTMLElement>("button")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !callbacks.current.saving) {
        event.preventDefault();
        callbacks.current.onClose?.();
      } else if (event.key === "Tab") {
        const focusable = Array.from(editorRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ) ?? []).filter((element) => element.getClientRects().length > 0);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (first && last && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      if (shell) shell.inert = previousInert ?? false;
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [editing, returnFocus]);

  const focusLocation = (point: HomeLocation, zoom = 16, animate = false) => {
    positionRequest.current += 1;
    setLocating(false);
    if (!readOnly) setDraft({ latitude: point.latitude, longitude: point.longitude });
    const map = mapRef.current;
    if (!map) return;
    const camera = { center: [point.longitude, point.latitude] as [number, number], zoom };
    if (animate && motionEnabled && !reducedMotion) {
      map.easeTo({ ...camera, duration: 600, easing: (t) => t * t * (3 - 2 * t) });
    } else {
      map.jumpTo(camera);
    }
  };
  const locate = (animate = false) => {
    const request = ++positionRequest.current;
    setLocating(true);
    requestMapPosition(({ coords }) => {
      if (!active.current || request !== positionRequest.current) return;
      focusLocation({ latitude: coords.latitude, longitude: coords.longitude }, currentLocationZoom, animate);
    }, () => {
      if (!active.current || request !== positionRequest.current) return;
      setLocating(false);
      showToast.error(t("Could not determine your current location. Check location permission and try again."));
    });
  };
  const addressContent = address.isFetching ? <p role="status">{t("Finding address...")}</p>
    : address.isError ? <p role="alert">{t("Could not find address. Check your connection and try again.")}
      {" "}<button type="button" onClick={() => void address.refetch()}>{t("Try again")}</button></p>
      : <p role="status">{address.data?.label || t("No address found for this location.")}</p>;
  const content = (
    <div ref={editorRef} className={`mobile-album-location${editing ? " mobile-album-location--editor" : ""}`}
      role={editing ? "dialog" : "region"} aria-modal={editing || undefined} aria-label={t("Location")}
      data-read-only={readOnly || undefined} data-closing={closing || undefined} inert={closing || undefined}>
      {editing && <div className="mobile-album-location__backdrop" aria-hidden="true" />}
      {!tomTomKey ? <p role="status">{t("Set VITE_TOMTOM_API_KEY to enable the map.")}</p> : failed ? (
        <p role="alert">{t("The map could not load. Check your connection and try again.")}</p>
      ) : (
        <Map ref={mapRef} homeLocation={null} homeLocationReady interactive={editing} flat={!threeDimensional}
          streetLabelsOnly={!editing}
          onLoad={({ target }) => {
            setLoaded(true);
            if (initialized.current) return;
            initialized.current = true;
            if (location) {
              target.jumpTo({
                center: [location.longitude, location.latitude],
                zoom: editing ? savedLocationZoom : previewLocationZoom,
              });
            } else if (editing && !readOnly) locate();
          }}
          onMoveEnd={() => {}}
          onError={() => { setLoaded(false); setFailed(true); }}
          onClick={(event) => {
            if (!editing || readOnly) return;
            positionRequest.current += 1;
            setLocating(false);
            const point = event.lngLat.wrap();
            setDraft({ latitude: point.lat, longitude: point.lng });
          }}>
          {draft && <Marker latitude={draft.latitude} longitude={draft.longitude} anchor="bottom" style={editing ? { zIndex: 1 } : undefined}>
            <span className="mobile-album-location__marker" role="img" aria-label={t("Location")}>
              <UserAvatar user={owner} className="mobile-album-location__marker-avatar" />
            </span>
          </Marker>}
          {editing && draft && <AlbumPinClearance {...draft} />}
        </Map>
      )}
      {editing && <>
        {!readOnly && <div className="mobile-album-location__search">
          <MobileLocationSearch appearance="bar" disabled={!loaded || saving} onSelect={focusLocation} />
          <IconButton shape="circle" size="button" className="mobile-album-location__dimension"
            aria-label={t("3D map")} aria-pressed={threeDimensional} disabled={!loaded || saving}
            onClick={() => setThreeDimensional((current) => !current)}>
            {threeDimensional ? <MapIcon size={20} aria-hidden="true" /> : <Box size={20} aria-hidden="true" />}
          </IconButton>
        </div>}
        {readOnly ? <header className="mobile-album-location__details mobile-album-location__details--readonly">
          <IconButton shape="circle" size="button" className="mobile-album-location__back" aria-label={t("Back")} onClick={onClose}>
            <ArrowLeft size={20} aria-hidden="true" />
          </IconButton>
          {loaded && draft ? addressContent : <p>{t("Location")}</p>}
        </header> : null}
        {offline && <p className="mobile-album-location__offline" role="status">{t("Offline: map and location services may be unavailable.")}</p>}
        {!loaded && !failed && tomTomKey && <p className="mobile-album-location__loading" role="status">{t("Loading map...")}</p>}
        <div className="mobile-album-location__actions">
          {!readOnly && <IconButton shape="circle" size="button" className="mobile-album-location__back" aria-label={t("Back")} disabled={saving} onClick={onClose}>
            <ArrowLeft size={20} aria-hidden="true" />
          </IconButton>}
          <Button type="button" className="mobile-album-location__confirm" busy={saving} disabled={!draft || !loaded}
            onClick={() => {
              if (readOnly) onNavigate?.();
              else if (draft) onConfirm?.(draft);
            }}>
            <span className="mobile-album-location__confirm-text">
              <span className="mobile-album-location__confirm-current">{t(readOnly ? "Navigate" : "Confirm")}</span>
              {exitAction && <span className="mobile-album-location__confirm-next" aria-hidden="true">
                {exitAction.icon}<span>{exitAction.label}</span>
              </span>}
            </span>
          </Button>
          <IconButton shape="circle" size="button" className="mobile-album-location__locate"
            data-replaces-edit={replacesEdit || undefined} aria-label={t("Find my location")}
            disabled={!loaded || locating || saving} onClick={() => locate(true)}>
            <LocateFixed size={20} className="mobile-album-location__locate-icon" />
            {replacesEdit && <PencilLine size={24} className="mobile-album-location__edit-icon" />}
          </IconButton>
        </div>
      </>}
    </div>
  );
  return editing ? createPortal(content, document.body) : content;
}
