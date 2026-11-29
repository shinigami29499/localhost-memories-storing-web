import { AnimateIcon, AnimatedAction, useAnimateIconOnChange } from "@/components/animate-ui/icons/icon";
import { PageActionButton } from "@/components/layout/PageActionButton";
import { PageActionBar } from "../layout/MobilePageActionBar";
import { XIcon } from "@/components/animate-ui/icons/x";
import { Pencil } from "@/components/animate-ui/icons/pencil";
import { Check } from "@/components/animate-ui/icons/check";
import { useLocale } from "@/context/LocaleContext";
import "@/features/locations/components/mapActions.css";

export function MapSelectionToolbar({ onEdit, onCancel, editAction = "edit", label, inline = false }: {
  onEdit?: () => void;
  onCancel?: () => void;
  editAction?: "edit" | "confirm";
  label?: string;
  inline?: boolean;
}) {
  const { t } = useLocale();
  const editLabel = editAction === "confirm" ? "Confirm" : "Edit";
  const revision = useAnimateIconOnChange(`${editAction}:${Boolean(onEdit)}:${Boolean(onCancel)}`, true);
  const Toolbar = inline ? "div" : PageActionBar;
  const className = inline ? "gallery-selection-bar map-action__toolbar map-action__toolbar--inline"
    : "gallery-page__actions map-action__toolbar";
  return (
    <Toolbar className={className} role="group" aria-label={label ?? t("Map selection")}>
      <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
        <PageActionButton aria-label={t(editLabel)} disabled={!onEdit} onClick={onEdit}>
          <AnimatedAction animationRevision={revision}>
            {editAction === "confirm" ? <Check size={20} aria-hidden="true" /> : <Pencil size={20} aria-hidden="true" />}
          </AnimatedAction>
        </PageActionButton>
      </AnimateIcon>
      <span className="gallery-selection-bar__divider" aria-hidden="true" />
      <AnimateIcon animateOnHover animateOnTap completeOnStop asChild>
        <PageActionButton aria-label={t("Cancel")} disabled={!onCancel} onClick={onCancel}>
          <AnimatedAction animationRevision={revision}><XIcon size={20} aria-hidden="true" /></AnimatedAction>
        </PageActionButton>
      </AnimateIcon>
    </Toolbar>
  );
}
