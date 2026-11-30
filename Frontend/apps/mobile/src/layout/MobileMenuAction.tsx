import { ArrowUpToLine, Image, LayoutGrid, LoaderCircle, Save, Video } from "lucide-react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type Dispatch, type Ref, type RefObject, type SetStateAction } from "react";
import { Plus } from "@/components/animate-ui/icons/plus";
import { PencilLine } from "@/components/animate-ui/icons/pencil-line";
import { IconButton } from "@/components/ui/IconButton";
import { useLocale } from "@/context/LocaleContext";

type AlbumPosition = { position: number; total: number; dateKey: string; onMoveUp: () => void };

const MOBILE_MENU_ACTION_TIMEOUT_MS = 2000;

export interface MenuAction {
  label: string;
  onClick: () => void;
  busy: boolean;
  albumPosition?: AlbumPosition;
  icon?: "save" | "filter-all" | "filter-video" | "filter-image" | "edit-location";
}

export type DetailMenuAction = MenuAction & { hidden: boolean };

export const MobileMenuActionContext = createContext<{
  buttonRef: RefObject<HTMLButtonElement | null>;
  setAction: Dispatch<SetStateAction<MenuAction | null>>;
  setDetailAction: Dispatch<SetStateAction<DetailMenuAction | null>>;
} | null>(null);

interface MenuActionProps {
  label: string;
  onClick?: () => void;
  ref?: Ref<HTMLButtonElement>;
  expanded: boolean;
  inert?: boolean;
  textOnly: boolean;
  busy?: boolean;
  albumPosition?: AlbumPosition;
  icon?: MenuAction["icon"];
}

export function MobileMenuActionButton({ label, onClick, ref, expanded, inert, textOnly, busy, albumPosition, icon }: MenuActionProps) {
  const { t } = useLocale();
  const maskId = useId();
  const revealMaskId = useId();
  const [armed, setArmed] = useState(false);
  const gesture = useRef<{ id: number; x: number; y: number; held: boolean } | null>(null);
  const holdTimer = useRef<number | undefined>(undefined);
  const suppressClick = useRef(false);
  const canMoveUp = Boolean(!icon && albumPosition && albumPosition.position > 1 && !busy);
  const hasRing = Boolean(albumPosition && albumPosition.total > 0);
  const ringPosition = useRef({ position: 0, total: 1 });
  if (albumPosition && hasRing) ringPosition.current = { position: albumPosition.position, total: albumPosition.total };
  const segment = 1 / ringPosition.current.total;
  const gap = ringPosition.current.total === 1 ? 0 : Math.min(0.018, segment * 0.25);
  const clearHold = () => window.clearTimeout(holdTimer.current);
  useLayoutEffect(() => { setArmed(false); }, [albumPosition?.dateKey, albumPosition?.position, albumPosition?.total, expanded, icon]);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), MOBILE_MENU_ACTION_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [armed]);
  useEffect(() => () => clearHold(), []);

  return <IconButton ref={ref} size="fab" className="mobile-menu-bar__add" data-expanded={expanded || undefined}
    data-mobile-menu-action={expanded ? "expanded" : "collapsed"}
    data-text-only={textOnly || undefined} data-unavailable={!onClick || undefined}
    data-album-position={Boolean(albumPosition) || undefined} data-album-ring={hasRing || undefined}
    data-armed={armed || undefined} data-caption-save={icon === "save" || undefined}
    data-gallery-filter={icon?.startsWith("filter-") || undefined}
    data-location-edit={icon === "edit-location" || undefined}
    aria-label={armed ? t("Move up") : label}
    aria-description={albumPosition && !icon ? t(canMoveUp
      ? "Album {current} of {total}. Swipe up, hold, or press Arrow Up to return to the first album."
      : "Album {current} of {total}.", {
      current: albumPosition.position, total: albumPosition.total,
    }) : undefined}
    disabled={!onClick || busy} inert={inert} aria-busy={busy || undefined}
    onPointerDown={(event) => {
      if (!canMoveUp || !event.isPrimary || event.button !== 0) return;
      suppressClick.current = false;
      gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, held: false };
      event.currentTarget.setPointerCapture(event.pointerId);
      holdTimer.current = window.setTimeout(() => {
        if (!gesture.current) return;
        gesture.current.held = true;
        suppressClick.current = true;
        setArmed(true);
      }, 500);
    }}
    onPointerMove={(event) => {
      const start = gesture.current;
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) clearHold();
    }}
    onPointerUp={(event) => {
      const start = gesture.current;
      if (start?.id !== event.pointerId) return;
      clearHold();
      gesture.current = null;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.hypot(dx, dy) > 10 || start.held) suppressClick.current = true;
      if (dy <= -32 && Math.abs(dy) > Math.abs(dx)) setArmed(true);
      else if (event.pointerType === "touch" && armed && !start.held && Math.hypot(dx, dy) <= 10) {
        suppressClick.current = true;
        setArmed(false);
        albumPosition?.onMoveUp();
      }
    }}
    onPointerCancel={() => { clearHold(); gesture.current = null; }}
    onKeyDown={(event) => {
      if (canMoveUp && event.key === "ArrowUp") {
        event.preventDefault();
        setArmed(true);
      } else if (event.key === "Escape") setArmed(false);
    }}
    onClick={(event) => {
      if (event.detail !== 0 && suppressClick.current) { suppressClick.current = false; return; }
      if (armed && canMoveUp) { setArmed(false); albumPosition?.onMoveUp(); }
      else onClick?.();
    }}>
    <svg className="mobile-menu-bar__album-ring" viewBox="0 0 56 56" fill="none">
      <defs>
        <mask id={maskId}>
          <circle className="mobile-menu-bar__album-segments" cx="28" cy="28" r="26.75" pathLength="1" stroke="var(--ui-white)" strokeWidth="2.5"
            strokeDasharray={gap > 0 ? `${segment - gap} ${gap}` : undefined} strokeDashoffset={-gap / 2} />
        </mask>
        <mask id={revealMaskId}>
          <circle className="mobile-menu-bar__album-reveal" cx="28" cy="28" r="26.75" pathLength="1"
            stroke="var(--ui-white)" strokeWidth="2.5" strokeDasharray="1 1" />
        </mask>
      </defs>
      <g mask={`url(#${revealMaskId})`}>
        <g mask={`url(#${maskId})`}>
          <circle className="mobile-menu-bar__album-track" cx="28" cy="28" r="26.75" stroke="#ff5e00" />
          <circle className="mobile-menu-bar__album-progress" cx="28" cy="28" r="26.75" pathLength="1"
            stroke="#ff5e00" strokeDasharray="1 1"
            strokeDashoffset={1 - ringPosition.current.position / ringPosition.current.total} />
        </g>
      </g>
    </svg>
    {!textOnly && <span className="mobile-menu-bar__action-icons">
      <span className="mobile-menu-bar__plus"><Plus aria-hidden="true" animate={onClick ? undefined : false}
        animateOnHover animateOnTap={false} animateOnView={false} /></span>
      <ArrowUpToLine className="mobile-menu-bar__move-up" aria-hidden="true" />
      {busy && icon === "save"
        ? <LoaderCircle className="mobile-menu-bar__save mobile-menu-bar__save--busy" aria-hidden="true" />
        : <Save className="mobile-menu-bar__save" aria-hidden="true" />}
      <span className="mobile-menu-bar__filter" aria-hidden="true">
        {icon === "filter-video" ? <Video /> : icon === "filter-image" ? <Image /> : <LayoutGrid />}
      </span>
      <span className="mobile-menu-bar__edit-location" aria-hidden="true">
        <PencilLine size={24} animateOnHover animateOnTap={false} />
      </span>
    </span>}
    {expanded && <span className="mobile-menu-bar__add-label">{label}</span>}
  </IconButton>;
}

export function useMobileMenuAction(label: string, onClick?: () => void, busy = false, albumPosition?: AlbumPosition, icon?: MenuAction["icon"]) {
  const context = useContext(MobileMenuActionContext);
  const setAction = context?.setAction;
  const moveUp = useRef(albumPosition?.onMoveUp);
  moveUp.current = albumPosition?.onMoveUp;
  const position = albumPosition?.position;
  const total = albumPosition?.total;
  const dateKey = albumPosition?.dateKey;

  useLayoutEffect(() => {
    if (!setAction || !onClick) return;
    const action: MenuAction = { label, onClick, busy, icon, albumPosition: position !== undefined && total !== undefined && dateKey !== undefined
      ? { position, total, dateKey, onMoveUp: () => moveUp.current?.() } : undefined };
    setAction(action);
    return () => setAction((current) => current === action ? null : current);
  }, [label, onClick, busy, icon, setAction, position, total, dateKey]);

  return context?.buttonRef;
}
