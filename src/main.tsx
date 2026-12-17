import "@fontsource-variable/plus-jakarta-sans/index.css";
import "./styles.css";

import { createRoot } from "react-dom/client";

import App from "./App";

function applyThemeBeforeRender() {
  try {
    const stored = window.localStorage.getItem("jingxu.theme");
    const theme =
      stored === "light" || stored === "dark"
        ? stored
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  } catch {
    document.documentElement.dataset.theme = "light";
  }
}

applyThemeBeforeRender();

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root element");

createRoot(container).render(<App />);
