import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { AuthProvider } from "./lib/AuthContext.jsx";
import { CoupleProvider } from "./lib/CoupleContext.jsx";
import { initPwa } from "./lib/pwa";
import "./index.css";

// Capture early install prompts and register the privacy-safe service worker.
initPwa();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <CoupleProvider>
        <App />
      </CoupleProvider>
    </AuthProvider>
  </StrictMode>
);
