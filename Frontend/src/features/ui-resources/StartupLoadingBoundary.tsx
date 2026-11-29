import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useLocation, useNavigation } from "react-router-dom";
import { useLoadingOverlay } from "../../hooks/useLoadingOverlay";

const PendingFallbacks = createContext<Dispatch<SetStateAction<number>> | null>(null);
const DismissStartup = createContext<(() => void) | null>(null);

export function useDismissStartupOnNavigation() {
  const { pathname } = useLocation();
  const pendingPath = useNavigation().location?.pathname;
  const initialPath = useRef(pathname);
  const dismiss = useContext(DismissStartup);

  useLayoutEffect(() => {
    if (pathname !== initialPath.current || (pendingPath && pendingPath !== initialPath.current)) {
      dismiss?.();
    }
  }, [dismiss, pathname, pendingPath]);
}

export function StartupLoadingSignal() {
  const setPending = useContext(PendingFallbacks);
  useLayoutEffect(() => {
    setPending?.((count) => count + 1);
    return () => setPending?.((count) => count - 1);
  }, [setPending]);
  return null;
}

export function StartupLoadingBoundary({ children, renderOverlay }: {
  children: ReactNode;
  renderOverlay: (complete: boolean) => ReactNode;
}) {
  const [pending, setPending] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const dismiss = useCallback(() => setDismissed(true), []);
  const visible = useLoadingOverlay(pending > 0 && !dismissed);
  return <PendingFallbacks.Provider value={setPending}>
    <DismissStartup.Provider value={dismiss}>{children}</DismissStartup.Provider>
    {visible && !dismissed && renderOverlay(pending === 0)}
  </PendingFallbacks.Provider>;
}
