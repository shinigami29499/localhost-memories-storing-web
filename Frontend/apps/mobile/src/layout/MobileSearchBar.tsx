import { useRef, type ReactNode, type RefObject } from "react";
import { SwappingText } from "@animate-ui/react/primitives/texts/swapping";
import { useReducedMotion } from "motion/react";
import { Search } from "@/components/animate-ui/icons/search";
import { CircleX } from "@/components/animate-ui/icons/circle-x";
import { useLocale } from "@/context/LocaleContext";
import { useAnimationStore } from "@/store/animationStore";
import "./mobile-search.css";

type Props = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  animatePlaceholder?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  clearInside?: boolean;
  className?: string;
  children?: ReactNode;
  disabled?: boolean;
  onFocus?: () => void;
  onDismiss?: () => void;
  describedBy?: string;
};

export function MobileSearchBar({ value, onChange, label, animatePlaceholder = true, inputRef, clearInside, className, children, disabled, onFocus, onDismiss, describedBy }: Props) {
  const { t } = useLocale();
  const placeholder = t("Search...");
  const localInputRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? localInputRef;
  const enabled = useAnimationStore((state) => state.enabled);
  const reducedMotion = useReducedMotion();
  const animate = animatePlaceholder && enabled && !reducedMotion;
  const canClear = Boolean(clearInside && value);
  const showEndAction = canClear || Boolean(onDismiss);

  return <form className={`mobile-users__search mobile-search${className ? ` ${className}` : ""}`} role="search"
    onSubmit={(event) => { event.preventDefault(); ref.current?.blur(); }}>
    <div className="mobile-search__field">
      <Search size={24} aria-hidden="true" />
      <div className={`mobile-search__input-wrap${showEndAction ? " mobile-search__input-wrap--clear" : ""}`}>
        <input ref={ref} type="search" aria-label={label} placeholder={placeholder} value={value}
          disabled={disabled} onFocus={onFocus} aria-describedby={describedBy}
          maxLength={120} onChange={(event) => onChange(event.target.value)} />
        {!value && <span className="mobile-search__placeholder" aria-hidden="true">
          {animate ? <SwappingText text={placeholder} stagger={0.025} /> : placeholder}
        </span>}
        {showEndAction && <button type="button" className="mobile-search__clear"
          aria-label={t(canClear ? "Clear search" : "Close")} onClick={() => {
            if (canClear) { onChange(""); ref.current?.focus(); }
            else onDismiss?.();
          }}>
          <CircleX size={18} aria-hidden="true" />
        </button>}
      </div>
    </div>
    {children}
  </form>;
}
