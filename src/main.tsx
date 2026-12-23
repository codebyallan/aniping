import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-jp";
import "./index.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "@/App";
import { installMotionTokens } from "@/lib/motion";

installMotionTokens();

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root was not found in index.html");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
