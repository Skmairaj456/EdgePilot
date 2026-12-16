import { createContext, useContext } from "react";

type Shell = { openSearch: () => void; openNavigation: () => void };
export const ShellContext = createContext<Shell>({
  openSearch: () => undefined,
  openNavigation: () => undefined,
});
export const useShell = () => useContext(ShellContext);
