import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { SwappingText } from "@animate-ui/react/primitives/texts/swapping";
import { Search } from "@/components/animate-ui/icons/search";
import { CircleX } from "@/components/animate-ui/icons/circle-x";
import { SlidersHorizontal } from "@/components/animate-ui/icons/sliders-horizontal";
import { IconButton } from "@/components/ui";
import { useLocale } from "@/context/LocaleContext";
import { useAnimationStore } from "@/store/animationStore";
import { MobileSearchContext } from "./MobileSearchContext";
import "./mobile-search.css";

type SearchSection = "places" | "users";

export function MobileSearchLayout() {
  const { pathname } = useLocation();
  const { t } = useLocale();
  const section: SearchSection = pathname.startsWith("/user") ? "users" : "places";
  const visible = section === "users" || /^\/location\/?(?:saved\/?)?$/.test(pathname);
  const [search, setSearch] = useState<{ section: SearchSection; value: string }>({ section, value: "" });
  const value = search.section === section ? search.value : "";
  const setValue = useCallback((next: string) => setSearch({ section, value: next }), [section]);
  const inputRef = useRef<HTMLInputElement>(null);
  const calendarRef = useRef<HTMLButtonElement>(null);
  const calendarAction = useRef<(() => void) | null>(null);
  const filterRef = useRef<HTMLButtonElement>(null);
  const filterAction = useRef<(() => void) | null>(null);
  const enabled = useAnimationStore((state) => state.enabled);
  const reducedMotion = useReducedMotion();
  const animate = enabled && !reducedMotion;
  const action = section === "places" ? "filter" : value ? "clear" : "calendar";
  const placeholder = t(section === "users" ? "Search users" : "Search places or users");
  const label = t(section === "users" ? "Search users" : "Search saved places");

  useLayoutEffect(() => {
    setSearch({ section, value: "" });
  }, [section]);

  return <MobileSearchContext.Provider value={{ value, setValue, inputRef, calendarRef, calendarAction, filterRef, filterAction }}>
    <div className="mobile-search-layout">
      {visible && <form className="mobile-users__search mobile-search" role="search"
        onSubmit={(event) => { event.preventDefault(); inputRef.current?.blur(); }}>
        <Search size={18} aria-hidden="true" />
        <div className={`mobile-search__input-wrap${section === "places" && value ? " mobile-search__input-wrap--clear" : ""}`}>
          <input ref={inputRef} type="search" aria-label={label} placeholder={placeholder} value={value}
            maxLength={120} onChange={(event) => setValue(event.target.value)} />
          {!value && <span className="mobile-search__placeholder" aria-hidden="true">
            {animate ? <SwappingText text={placeholder} stagger={0.025} /> : placeholder}
          </span>}
          {section === "places" && value && <button type="button" className="mobile-search__clear"
            aria-label={t("Clear search")} onClick={() => { setValue(""); inputRef.current?.focus(); }}>
            <CircleX size={18} aria-hidden="true" />
          </button>}
        </div>
        <div className="mobile-users__action-slot">
          <IconButton ref={section === "users" ? calendarRef : filterRef} className="mobile-users__search-action"
            aria-label={t(action === "clear" ? "Clear search" : action === "calendar" ? "Joined date" : "Filter saved places")}
            aria-haspopup={action === "clear" ? undefined : "dialog"}
            onClick={() => {
              if (action === "clear") { setValue(""); inputRef.current?.focus(); }
              else if (action === "calendar") calendarAction.current?.();
              else filterAction.current?.();
            }}>
            <AnimatePresence initial={false}>
              <motion.span key={action} className="mobile-search__action-icon"
                initial={animate ? { opacity: 0, scale: .8 } : false}
                animate={{ opacity: 1, scale: 1 }}
                exit={animate ? { opacity: 0, scale: .8 } : undefined}
                transition={{ duration: animate ? .18 : 0 }}>
                {action === "clear" ? <CircleX size={18} /> : action === "calendar" ? <CalendarDays /> : <SlidersHorizontal size={18} />}
              </motion.span>
            </AnimatePresence>
          </IconButton>
        </div>
      </form>}
      <Outlet />
    </div>
  </MobileSearchContext.Provider>;
}
