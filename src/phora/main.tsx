import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import "./phora.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Without it the app still works, only not offline.
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}phora/sw.js`).catch(() => {});
}
