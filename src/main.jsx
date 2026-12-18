import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { AuthProvider } from "./lib/AuthContext.jsx";
import { CoupleProvider } from "./lib/CoupleContext.jsx";
import "./index.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <CoupleProvider>
        <App />
      </CoupleProvider>
    </AuthProvider>
  </StrictMode>
);
