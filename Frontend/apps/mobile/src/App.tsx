import { isStartupPrepared, registerUiModule, takeStartupWelcome } from "@/features/ui-resources/uiModules";
import {
  Navigate,
  Outlet,
  RouterProvider,
  type RouteObject,
  createBrowserRouter,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnimateUIProvider } from "@animate-ui/react/provider";
import { ApiError } from "@/services/api";
import { albumKeys } from "@/features/albums/hooks/useAlbums";
import { albumService } from "@/features/albums/services/albumService";
import { useAnimationStore } from "@/store/animationStore";
import { useAuthStore } from "@/store/authStore";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider, showToast } from "@/components/ui";
import { useLocale } from "@/context/LocaleContext";
import { MobileSessionReplacedDialog } from "./MobileSessionReplacedDialog";
import { useMobileBack } from "./layout/mobilePageNavigation";
import { MobilePageLoadingOverlay } from "./layout/MobilePageLoadingOverlay";
import { StartupLoadingBoundary, StartupLoadingSignal, useDismissStartupOnNavigation } from "@/features/ui-resources/StartupLoadingBoundary";

import { uiRoute } from "@/features/ui-resources/uiRoute";
import { MobileGalleryLayout } from "./gallery/MobileGalleryLayout";
import { MobileSearchLayout } from "./layout/MobileSearchLayout";
const albumsRoute = uiRoute("MobileAlbumsPage.tsx", () => import("./gallery/MobileAlbumsPage").then((module) => module.MobileAlbumsPage));
const albumDetailRoute = uiRoute("MobileAlbumPage.tsx", () => import("./gallery/MobileAlbumPage").then((module) => module.MobileAlbumPage));
const usersRoute = uiRoute("MobileUsersPage.tsx", () => import("./users/MobileUsersPage").then((module) => module.MobileUsersPage));

const ErrorPage = lazy(registerUiModule("Error page", () => import("./MobileErrorPage").then((module) => ({ default: module.MobileErrorPage }))));
const errorPage = <Suspense fallback={<main role="alert">Page unavailable.</main>}><ErrorPage /></Suspense>;
const AuthenticatedLayout = lazy(registerUiModule("App navigation", () => import("./MobileLayout").then((module) => ({ default: module.AuthenticatedLayout }))));
const loginRoute = uiRoute("MobileLoginPage.tsx", () => import("./MobileLoginPage").then((module) => module.LoginPage));
const registerRoute = uiRoute("MobileRegisterPage.tsx", () => import("./MobileRegisterPage").then((module) => module.RegisterPage));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => !(error instanceof ApiError && error.status === 0) && failureCount < 1,
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
  },
});

function LegacyLocationRedirect() {
  const location = useLocation();
  return <Navigate replace to="/location" state={location.state} />;
}

function LegacyUserRedirect({ to }: { to: string }) {
  const { search, hash, state } = useLocation();
  return <Navigate replace to={{ pathname: to, search, hash }} state={state} />;
}

/** / is the protected Home page; unauthenticated visitors land on /login or /register. */
const routes: RouteObject[] = [
  {
    element: <RouteNotifications />,
    errorElement: errorPage,
    children: [
      {
        errorElement: errorPage,
        element: (
          <RequireAuth>
            <Suspense fallback={isStartupPrepared() ? null : <StartupLoadingSignal />}><AuthenticatedLayout /></Suspense>
          </RequireAuth>
        ),
        children: [
          { path: "/", ...uiRoute("MobileHomePage.tsx", () => import("./MobileHomePage").then((module) => module.HomePage)) },
          { path: "/notifications", ...uiRoute("MobileNotificationsPage.tsx", () => import("./MobileNotificationsPage").then((module) => module.MobileNotificationsPage)) },
          { path: "/notifications/settings", element: <Navigate replace to="/notifications" /> },
          {
            element: <MobileGalleryLayout />,
            children: [
              { path: "/album", ...albumsRoute },
            ],
          },
          {
            path: "/album/:albumId",
            ...albumDetailRoute,
            loader: async (args) => {
              const { albumId } = args.params;
              const prepareHeading = albumId && /^\/album\/?$/.test(window.location.pathname)
                && typeof document.startViewTransition === "function" && useAuthStore.getState().accessToken
                && useAnimationStore.getState().enabled
                && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              const [component] = await Promise.all([
                albumDetailRoute.loader(args),
                prepareHeading && queryClient.prefetchQuery({
                  queryKey: albumKeys.detail(albumId), queryFn: () => albumService.get(albumId), retry: false,
                }),
              ]);
              return component;
            },
          },
          { path: "/gallery", element: <Navigate replace to="/album" /> },
          { path: "/gallery/album", element: <Navigate replace to="/album" /> },
          { path: "/gallery/album/:albumId", element: <LegacyAlbumRedirect /> },
          { path: "/gallery/trash", element: <Navigate replace to="/album" /> },
          { path: "/gallery/videos", element: <Navigate replace to="/album" /> },
          { path: "/library/gallery", element: <Navigate replace to="/album" /> },
          { path: "/library/gallery/videos", element: <Navigate replace to="/album" /> },
          { path: "/gallery/favorites", element: <Navigate replace to="/album" /> },
          { path: "/library/gallery/favorites", element: <Navigate replace to="/album" /> },
          { path: "/library/gallery/trash", element: <Navigate replace to="/album" /> },
          { path: "/library/album", element: <Navigate replace to="/album" /> },
          { path: "/library/album/:albumId", element: <LegacyAlbumRedirect /> },
          { path: "/albums", element: <Navigate replace to="/album" /> },
          { path: "/albums/:albumId", element: <LegacyAlbumRedirect /> },
          { path: "/saved", element: <LegacyAlbumRedirect /> },
          { path: "/saved/:albumId", element: <LegacyAlbumRedirect /> },
          { path: "/upload", ...uiRoute("MobileUploadPage.tsx", () => import("./uploads/MobileUploadPage").then((module) => module.MobileUploadPage)) },
          { path: "/location/travel", ...uiRoute("MobileTravelPage.tsx", () => import("./places/MobileTravelPage").then((module) => module.MobileTravelPage)) },
          {
            element: <MobileSearchLayout />,
            children: [
              {
                path: "/location",
                ...uiRoute("MobilePlacePage.tsx", () => import("./places/MobilePlacePage").then((module) => module.MobilePlacePage)),
                children: [
                  { path: "map" },
                  { path: "saved" },
                  { path: "history" },
                ],
              },
              { path: "/user", ...usersRoute },
              { path: "/user/pending", ...usersRoute },
              { path: "/user/blocked", ...usersRoute },
            ],
          },
          { path: "/location/place", element: <LegacyLocationRedirect /> },
          { path: "/profile", ...uiRoute("MobileProfilePage.tsx", () => import("./MobileProfilePage").then((module) => module.ProfilePage)) },
          { path: "/setting", ...uiRoute("MobileSettingsPage.tsx", () => import("./settings/MobileSettingsPage").then((module) => module.SettingsPage)) },
          { path: "/uploads", element: <Navigate replace to="/upload" /> },
          { path: "/settings", element: <Navigate replace to="/setting" /> },
          { path: "/sync/upload", element: <Navigate replace to="/upload" /> },
          { path: "/uploads/new", element: <Navigate replace to="/upload" /> },
          { path: "/locations", element: <Navigate replace to="/location/travel" /> },
          { path: "/food", element: <Navigate replace to="/location" /> },
          { path: "/location/food", element: <Navigate replace to="/location" /> },
          { path: "/place", element: <Navigate replace to="/location" /> },
          { path: "/users", element: <LegacyUserRedirect to="/user" /> },
          { path: "/users/pending", element: <LegacyUserRedirect to="/user/pending" /> },
          { path: "/users/blocked", element: <LegacyUserRedirect to="/user/blocked" /> },
          { path: "/admin/users", element: <LegacyUserRedirect to="/user" /> },
        ],
      },
      {
        children: [
          { path: "/login", ...loginRoute, errorElement: errorPage },
          { path: "/register", ...registerRoute, errorElement: errorPage },
        ],
      },
      { path: "*", element: <Navigate replace to="/" /> },
    ],
  },
];

let router: ReturnType<typeof createBrowserRouter> | undefined;

function getRouter() {
  if (router) return router;
  router = createBrowserRouter(routes, { future: { v7_relativeSplatPath: true } });
  return router;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  return token ? children : <Navigate to="/login" replace />;
}

function RouteNotifications() {
  useDismissStartupOnNavigation();
  const location = useLocation();
  const navigate = useNavigate();
  const goBack = useMobileBack();
  const { t } = useLocale();
  const handledLocation = useRef<string | null>(null);

  useEffect(() => {
    if (location.pathname !== "/") return;
    const username = takeStartupWelcome();
    if (username) showToast.success(t("Welcome back, {username}", { username }), { highlight: [username] });
  }, [location.pathname, t]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapacitorApp.addListener("backButton", goBack);
    return () => { void listener.then((handle) => handle.remove()); };
  }, [goBack]);

  useEffect(() => {
    const state = location.state as { authToast?: { type: "login" | "logout"; username?: string } } | null;
    if (!state?.authToast || handledLocation.current === location.key) return;
    handledLocation.current = location.key;
    const { type, username } = state.authToast;
    if (type === "login" && username) {
      showToast.success(t("Login as {username} successfully", { username }), { highlight: [username] });
    }
    const { authToast: _, ...remainingState } = state;
    void navigate(location.pathname + location.search + location.hash, { replace: true, state: remainingState });
  }, [location, navigate, t]);

  return <Outlet />;
}

/** Session must carry the admin role; non-admins fall back to Home. */
function RequireAdmin({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  return user?.status === "active" && ["admin", "superadmin"].includes(user.role.toLowerCase()) ? children : <Navigate to="/" replace />;
}

function LegacyAlbumRedirect() {
  const { albumId } = useParams<{ albumId: string }>();
  const { search, hash } = useLocation();
  return <Navigate replace to={`${albumId ? `/album/${albumId}` : "/album"}${search}${hash}`} />;
}

export function App() {
  return (
      <LocaleProvider>
        <QueryClientProvider client={queryClient}>
          <MotionPreferences>
            <ToastProvider>
              <StartupLoadingBoundary renderOverlay={(complete) => <MobilePageLoadingOverlay complete={complete} />}>
                <RouterProvider router={getRouter()} fallbackElement={isStartupPrepared() ? null : <StartupLoadingSignal />} future={{ v7_startTransition: true }} />
              </StartupLoadingBoundary>
              <MobileSessionReplacedDialog />
            </ToastProvider>
          </MotionPreferences>
        </QueryClientProvider>
      </LocaleProvider>
  );
}

function MotionPreferences({ children }: { children: ReactNode }) {
  const enabled = useAnimationStore((state) => state.enabled);
  useEffect(() => {
    document.documentElement.dataset.motion = enabled ? "on" : "off";
  }, [enabled]);
  return <AnimateUIProvider tempo={1} reducedMotion={enabled ? "user" : "always"}>{children}</AnimateUIProvider>;
}

