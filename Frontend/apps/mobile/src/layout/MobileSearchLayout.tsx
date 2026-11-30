import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useLocale } from "@/context/LocaleContext";
import { MobileHeaderSearch } from "./MobileHeaderSearch";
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
  const label = t(section === "users" ? "Search users" : "Search saved places");

  useLayoutEffect(() => {
    setSearch({ section, value: "" });
  }, [section, visible]);

  return <MobileSearchContext.Provider value={{ value, setValue, inputRef }}>
    <div className="mobile-search-layout">
      {visible && <MobileHeaderSearch key={section} value={value} onChange={setValue} label={label} inputRef={inputRef} />}
      <Outlet />
    </div>
  </MobileSearchContext.Provider>;
}
