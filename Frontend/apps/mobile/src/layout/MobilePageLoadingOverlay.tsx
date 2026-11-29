import { useLocale } from "@/context/LocaleContext";
import { UiResourceProgress } from "@/features/ui-resources/UiResourceProgress";
import { useUiRouteProgress } from "@/features/ui-resources/uiRoute";
import "./mobile-page-loading.css";

export function MobilePageLoadingOverlay({ complete }: { complete: boolean }) {
  const { t } = useLocale();
  const progress = useUiRouteProgress(window.location.pathname);
  return <div className="mobile-page-loading" data-complete={complete || undefined} aria-hidden={complete || undefined}>
    <div className="mobile-page-loading__content">
      <UiResourceProgress label={t("Loading page...")}
        heading={null} loaded={progress?.loaded} total={progress?.total} stepped complete={complete} />
    </div>
  </div>;
}
