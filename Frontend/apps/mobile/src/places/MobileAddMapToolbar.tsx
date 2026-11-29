import { PageActionBar } from "../layout/MobilePageActionBar";
import { PageActionButton } from "@/components/layout/PageActionButton";
import { AnimateIcon } from "@/components/animate-ui/icons/icon";
import { Plus } from "@/components/animate-ui/icons/plus";
import { useLocale } from "@/context/LocaleContext";
import "@/features/locations/components/mapActions.css";

export function MobileAddMapToolbar({ onAdd, disabled }: { onAdd: () => void; disabled?: boolean }) {
  const { t } = useLocale();
  return <PageActionBar className="gallery-page__actions map-action__toolbar map-action__toolbar--add" role="group" aria-label={t("Map actions")}>
    <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
      <PageActionButton aria-label={t("Add")} disabled={disabled} onClick={onAdd}>
        <Plus size={20} aria-hidden="true" />
      </PageActionButton>
    </AnimateIcon>
  </PageActionBar>;
}
