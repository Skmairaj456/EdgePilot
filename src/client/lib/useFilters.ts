import { useSearchParams } from "react-router";

/** Filters kept in the address, so that a filtered list can be shared, reloaded, and gone back to. */
export function useFilters() {
  const [params, setParams] = useSearchParams();

  const set = (name: string, value: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        if (name !== "page") next.delete("page");
        return next;
      },
      { replace: name === "q" },
    );
  const list = <T extends string>(name: string, allowed: readonly T[]): T[] => {
    const chosen = params.get(name)?.split(",") ?? [];
    return allowed.filter((value) => chosen.includes(value));
  };
  const toggle = <T extends string>(name: string, value: T, allowed: readonly T[]) => {
    const chosen = list(name, allowed);
    const next = chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value];
    set(name, next.join(",") || null);
  };
  return {
    q: params.get("q") ?? "",
    get: (name: string) => params.get(name),
    key: params.toString(),
    set,
    list,
    toggle,
    clear: () => setParams({}),
  };
}
export type Filters = ReturnType<typeof useFilters>;
