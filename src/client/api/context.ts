import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { EdgePilotApi } from "./client.ts";

export const ApiContext = createContext<EdgePilotApi | null>(null);

export function useApi(): EdgePilotApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error("ApiContext is missing");
  return api;
}

type State<T> = { key: string | null; data?: T; error?: Error };
export type Resource<T> = { data: T | undefined; error: Error | undefined; retry: () => void };

/**
 * Loads data and reloads it when `key` or the API's data changes. `key` must name everything the
 * loader depends on. With `keep`, the previous result stays on screen while a new one loads.
 */
export function useResource<T>(
  key: string,
  load: (api: EdgePilotApi) => Promise<T>,
  { keep = false } = {},
): Resource<T> {
  const api = useApi();
  const version = useSyncExternalStore(api.subscribe, api.version);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State<T>>({ key: null });
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });

  useEffect(() => {
    let current = true;
    latest.current(api).then(
      (data) => current && setState({ key, data }),
      (error: unknown) =>
        current && setState({ key, error: error instanceof Error ? error : new Error("Unknown") }),
    );
    return () => {
      current = false;
    };
  }, [api, key, version, attempt]);

  const fresh = state.key === key;
  return {
    data: fresh || keep ? state.data : undefined,
    error: fresh ? state.error : undefined,
    retry: () => setAttempt((n) => n + 1),
  };
}
