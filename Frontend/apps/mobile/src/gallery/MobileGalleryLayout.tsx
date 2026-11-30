import { createContext, useContext, useRef, type ComponentType, type Dispatch, type SetStateAction } from "react";
import { NavigationType, Outlet, UNSAFE_LocationContext, useLocation, useRouteLoaderData, type Location } from "react-router-dom";
import "./mobile-gallery-shared.css";

export const MobileAlbumDateTitleContext = createContext<Dispatch<SetStateAction<{ key: string; title: string; date: string } | undefined>> | null>(null);
export const MobileAlbumBackgroundContext = createContext(false);

export function formatMobileAlbumDateTitle(date: Date, language: string) {
  return new Intl.DateTimeFormat(language, { day: "2-digit" }).format(date)
    + `, ${new Intl.DateTimeFormat(language, { month: "short" }).format(date)} ${date.getFullYear()}`;
}

export function MobileGalleryLayout() {
  const location = useLocation();
  const locationContext = useContext(UNSAFE_LocationContext);
  const List = useRouteLoaderData("mobile-gallery") as ComponentType;
  const list = useRef<typeof locationContext | null>(null);
  const isList = /^\/album\/?$/.test(location.pathname);
  if (isList) list.current = locationContext;
  const source = !isList ? location.state?.albumDateSource as Location | undefined : undefined;
  const listContext = isList ? locationContext : source && (list.current?.location.key === source.key
    ? list.current : { location: source, navigationType: NavigationType.Pop });
  const showBackground = Boolean(source);

  return (
    <div className="gallery-layout">
      <div className="gallery-layout__content" data-album-overlay={showBackground || undefined}>
        {listContext && (
          <div className="gallery-layout__list" inert={showBackground || undefined}
            aria-hidden={showBackground || undefined}>
            <UNSAFE_LocationContext.Provider value={listContext}>
              <MobileAlbumBackgroundContext.Provider value={showBackground}>
                <List />
              </MobileAlbumBackgroundContext.Provider>
            </UNSAFE_LocationContext.Provider>
          </div>
        )}
        {!isList && <Outlet />}
      </div>
    </div>
  );
}
