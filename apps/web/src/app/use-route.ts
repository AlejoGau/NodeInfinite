import { useMemo, useSyncExternalStore } from 'react';

import { formatRoute, parseRoute, type Route } from './navigation';

/** Lo dispara navigate después de pushState/replaceState, que no emiten 'popstate'. */
export const NAVIGATE_EVENT = 'nodeinfinite:navigate';

let cachedKey: string | null = null;
let cachedRoute: Route = parseRoute({ pathname: '/', search: '' });

function currentLocationKey(): string {
  return window.location.pathname + window.location.search;
}

/** Cacheado por pathname + search: la misma URL devuelve el mismo objeto (useSyncExternalStore lo exige). */
function getRoute(): Route {
  const key = currentLocationKey();
  if (key !== cachedKey) {
    cachedKey = key;
    cachedRoute = parseRoute(window.location);
  }
  return cachedRoute;
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('popstate', listener);
  window.addEventListener(NAVIGATE_EVENT, listener);
  return () => {
    window.removeEventListener('popstate', listener);
    window.removeEventListener(NAVIGATE_EVENT, listener);
  };
}

function navigate(route: Route, options?: { readonly replace?: boolean }): void {
  const url = formatRoute(route);
  if (options?.replace) window.history.replaceState(null, '', url);
  else if (url !== currentLocationKey()) window.history.pushState(null, '', url);
  else return;
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function useRoute(): {
  readonly route: Route;
  navigate(route: Route, options?: { readonly replace?: boolean }): void;
} {
  const route = useSyncExternalStore(subscribe, getRoute, getRoute);
  return useMemo(() => ({ route, navigate }), [route]);
}
