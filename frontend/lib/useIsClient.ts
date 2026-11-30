import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};
const getIsClient = () => true;
const getIsServer = () => false;

/** True after hydration; false during SSR. Avoids setState-in-effect. */
export function useIsClient(): boolean {
  return useSyncExternalStore(emptySubscribe, getIsClient, getIsServer);
}
