import { useEffect, type ReactNode } from "react";
import { preloadUi, readSkipUiPreload, registerUiServiceWorker } from "./uiResources";

export function UiBootstrap({ children }: { children: ReactNode }) {
  useEffect(() => {
    registerUiServiceWorker();
    if (import.meta.env.MODE === "test" || readSkipUiPreload()) return;

    const controller = new AbortController();
    const cancel = (event: PageTransitionEvent) => { if (!event.persisted) controller.abort(); };
    window.addEventListener("pagehide", cancel);
    void preloadUi(controller.signal, () => {}, () => {}).then((ready) => {
      if (!ready && !controller.signal.aborted) console.error("UI asset preloading failed.");
    });
    return () => { controller.abort(); window.removeEventListener("pagehide", cancel); };
  }, []);

  return children;
}
