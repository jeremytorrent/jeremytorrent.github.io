import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { WatchState } from './types';

const pages = [
  'cards',
  'favorites',
  'documents',
  'review',
  'archives',
  'settings',
  'papers',
  'alerts',
  'research',
  'map',
];
// Keep existing bookmarks and links sent before the language change working.
const previousPages = [
  'fiches',
  'favoris',
  'documents',
  'reviser',
  'archives',
  'espace',
  'articles',
  'veille',
  'recherche',
  'carte',
];
export const startRoute = {
  mode: 0,
  selected: '',
  domain: '',
  query: '',
  kind: '',
  reading: '',
  filter: 'recent',
  watchTab: 'inbox' as WatchState,
  focus: '',
  question: '',
};
export type Route = typeof startRoute;
function firstRoute(): Route {
  const hash = location.hash.slice(1);
  const mode = ['analyse-doi', 'doi-analysis', 'verify-security'].includes(hash)
    ? 5
    : Math.max(0, pages.indexOf(hash), previousPages.indexOf(hash));
  return { ...startRoute, mode };
}
function address(route: Route) {
  return location.pathname + location.search + '#' + (route.selected ? 'card' : pages[route.mode]);
}

type Visit = { key: string; route: Route; y: number; previous?: string };
// The browser only persists a random ID and a section name. Even private searches
// and article IDs are kept in this signed-in tab's memory, not in URLs or storage.
export function useLibraryNavigation() {
  const [current, setCurrent] = useState<Visit>(() => ({
    key: crypto.randomUUID(),
    route: firstRoute(),
    y: 0,
  }));
  const here = useRef(current);
  const visits = useRef(new Map<string, Visit>());
  const scrollTo = useRef<number | null>(null);

  function show(visit: Visit, restore: boolean) {
    visits.current.set(visit.key, visit);
    here.current = visit;
    if (restore) scrollTo.current = visit.y;
    setCurrent(visit);
  }

  function change(patch: Partial<Route>, push = true) {
    const old = here.current;
    const route = { ...old.route, ...patch };
    if (Object.keys(patch).every((k) => route[k as keyof Route] === old.route[k as keyof Route])) return;
    if (!push) {
      show({ ...old, route }, false);
      return;
    }
    old.y = window.scrollY;
    const visit = { key: crypto.randomUUID(), route, y: 0, previous: old.key };
    // Saving a dialog into a new detail view consumes its temporary history entry.
    if (history.state?.jtLayer) history.replaceState({ jt: visit.key }, '', address(route));
    else history.pushState({ jt: visit.key }, '', address(route));
    show(visit, true);
  }

  useLayoutEffect(() => {
    if (scrollTo.current === null) return;
    window.scrollTo(0, scrollTo.current);
    scrollTo.current = null;
  }, [current]);

  useLayoutEffect(() => {
    const oldScroll = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    visits.current.set(here.current.key, here.current);
    history.replaceState({ jt: here.current.key }, '');
    function restore(event: PopStateEvent) {
      const old = here.current;
      if (event.state?.jtLayer) {
        // Going forward into an already closed dialog should not reopen a discarded draft.
        if (!document.querySelector('dialog[open]')) {
          history.replaceState({ jt: old.key }, '', address(old.route));
        }
        return;
      }
      if (event.state?.jt === old.key) return;
      old.y = window.scrollY;
      let next = visits.current.get(event.state?.jt);
      if (!next) {
        next = { key: crypto.randomUUID(), route: firstRoute(), y: 0 };
        history.replaceState({ jt: next.key }, '');
      }
      show(next, true);
    }
    window.addEventListener('popstate', restore);
    return () => {
      history.scrollRestoration = oldScroll;
      window.removeEventListener('popstate', restore);
    };
  }, []);

  function back() {
    if (here.current.previous && visits.current.has(here.current.previous)) history.back();
    else change({ selected: '' }, false);
  }
  return { route: current.route, change, back, visitKey: current.key };
}

// Give browser Back the same effect as Escape, including validation of unsaved notes.
export function useDialogHistory(ref: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !history.state?.jt) return;
    const token = crypto.randomUUID();
    const layer = { jt: history.state.jt, jtLayer: token };
    history.pushState(layer, '');
    function closeByHistory(event: PopStateEvent) {
      if (event.state?.jtLayer === token || !dialog?.open) return;
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      requestAnimationFrame(() => {
        // The user declined to abandon edits, or a save is still pending.
        if (
          dialog.isConnected &&
          dialog.open &&
          history.state?.jt === layer.jt &&
          !history.state?.jtLayer
        )
          history.pushState(layer, '');
      });
    }
    window.addEventListener('popstate', closeByHistory);
    return () => {
      window.removeEventListener('popstate', closeByHistory);
      if (history.state?.jtLayer === token) history.back();
    };
  }, [ref]);
}
