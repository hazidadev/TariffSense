"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** False during prerender/hydration, true once running in the browser. */
export function useIsClient(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
