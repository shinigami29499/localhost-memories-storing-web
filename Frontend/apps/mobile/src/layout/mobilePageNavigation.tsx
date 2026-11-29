import { useCallback, type KeyboardEvent, type MouseEvent } from "react";
import { Link, type LinkProps, useLocation, useNavigate, useNavigation } from "react-router-dom";
import { useAnimationStore } from "@/store/animationStore";

export type MobileAlbumCreateEntry = { albumDate: string; listLocationKey: string };
type OpenPageOptions = { beforeNavigate?: () => void; replace?: boolean; viewTransition?: boolean };

export const hasMobileBackHistory = () => (window.history.state?.idx ?? 0) > 0;

export function mobileSection(pathname: string) {
  const segment = pathname.split("/")[1];
  if (segment === "album") return "gallery";
  if (segment === "user" || segment === "users") return "users";
  return segment === "location" ? segment : null;
}

export const isMobileAlbumDetail = (pathname: string) => /^\/album\/[^/]+\/?$/.test(pathname);
export const isMobileNotifications = (pathname: string) => /^\/notifications\/?$/.test(pathname);
export const isMobileProfile = (pathname: string) => /^\/profile\/?$/.test(pathname);
const isGalleryList = (pathname: string) => /^\/album\/?$/.test(pathname);
const pageTransitionEnabled = () => useAnimationStore.getState().enabled
  && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const hasCollapsedMenuAction = (pathname: string) =>
  !isMobileAlbumDetail(pathname) && !isMobileProfile(pathname) && !isMobileNotifications(pathname);

export function useOpenMobilePage() {
  const location = useLocation();
  const navigation = useNavigation();
  const navigate = useNavigate();
  return (to: string, event?: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>, options?: OpenPageOptions) => {
    if (event && (event.defaultPrevented || ("button" in event && event.button !== 0)
      || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    event?.preventDefault();
    options?.beforeNavigate?.();
    if (to === location.pathname + location.search + location.hash) {
      if (navigation.state === "loading") void navigate(to, { replace: true, state: location.state });
      return;
    }
    const sharesMenuAction = (isMobileProfile(to) && hasCollapsedMenuAction(location.pathname))
      || (isMobileProfile(location.pathname) && hasCollapsedMenuAction(to))
      || (isGalleryList(location.pathname) && isMobileAlbumDetail(to));
    const viewTransition = options?.viewTransition ?? (sharesMenuAction && pageTransitionEnabled());
    void navigate(to, { replace: options?.replace, viewTransition });
  };
}

type MobilePageLinkProps = Omit<LinkProps, "to" | "relative" | "replace" | "state" | "preventScrollReset" | "viewTransition">
  & { to: string };

export function MobilePageLink({ to, onClick, ...props }: MobilePageLinkProps) {
  const openPage = useOpenMobilePage();
  return <Link {...props} to={to} onClick={(event) => {
    onClick?.(event);
    if (!props.reloadDocument && (!props.target || props.target === "_self")) openPage(to, event);
  }} />;
}

export function useMobileBack() {
  const navigate = useNavigate();
  return useCallback(() => {
    const immersiveViewer = document.querySelector<HTMLDialogElement>("dialog[data-immersive][open]");
    if (immersiveViewer) {
      if (immersiveViewer.dispatchEvent(new Event("cancel", { cancelable: true }))) immersiveViewer.close();
    } else if (hasMobileBackHistory()) {
      void navigate(-1);
    }
  }, [navigate]);
}
