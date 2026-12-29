import { useCallback, useEffect, useState } from "react";

// The app's sections, each with its own address so that the phone's back button and shared links work.
export const PAGES = {
  today: "",
  plan: "plan",
  terms: "terminy",
  absences: "nieobecnosci",
  settings: "ustawienia",
};
const BY_PATH = Object.fromEntries(Object.entries(PAGES).map(([page, path]) => [path, page]));

export function pageFromPath(pathname = "/") {
  const [first = "", second = ""] = pathname.replace(/^\/+|\/+$/g, "").split("/");
  const page = BY_PATH[first.toLowerCase()];
  return page ? { page, sub: page === "plan" || page === "today" ? "" : second } : { page: "today", sub: "" };
}

export function pathFor(page, sub = "") {
  const path = PAGES[page] ?? "";
  return `/${path}${path && sub ? `/${sub}` : ""}`;
}

// The shown section and its subpage (e.g. a group of settings), kept in the address; other query parameters
// (such as a browsed plan) stay as they are.
export function usePage() {
  const [state, setState] = useState(() => pageFromPath(window.location.pathname));
  useEffect(() => {
    const onPop = () => setState(pageFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((page, sub = "", { replace = false } = {}) => {
    setState(previous => (previous.page === page && previous.sub === sub ? previous : { page, sub }));
    const target = pathFor(page, sub);
    if (target === window.location.pathname) return;
    try {
      const method = replace ? "replaceState" : "pushState";
      window.history[method](window.history.state, "", `${target}${window.location.search}${window.location.hash}`);
    } catch { /* the address is a convenience only */ }
    window.scrollTo?.(0, 0);
  }, []);
  return { ...state, go };
}
