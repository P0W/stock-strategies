import { useState } from "react";
import { store } from "./session";

const savedTheme = () => store.get("theme") ??
  (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
document.documentElement.dataset.theme = savedTheme();

/** The current theme, the one a switch would change to, and the switch itself. */
export const useTheme = () => {
  const [theme, setTheme] = useState(savedTheme);
  const next = theme === "dark" ? "light" : "dark";
  const flip = () => {
    document.documentElement.dataset.theme = next;
    store.set("theme", next);
    setTheme(next);
  };
  return { theme, next, flip };
};
