import { useCallback, useEffect, useState } from "react";
import { logError } from "./log";

const SW_PATH = "/sw.js";

let initialized = false;
let deferredPrompt = null;
let appInstalled = false;
let registrationPromise = null;
const installListeners = new Set();

function notifyInstallListeners() {
  installListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // UI subscribers are independent; one failing must not block others.
    }
  });
}

export function isStandaloneDisplay() {
  if (typeof window === "undefined") return false;
  const media = (query) =>
    Boolean(window.matchMedia && window.matchMedia(query).matches);
  return Boolean(
    window.navigator?.standalone === true ||
      media("(display-mode: standalone)") ||
      media("(display-mode: minimal-ui)") ||
      media("(display-mode: fullscreen)")
  );
}

export function detectInstallPlatform() {
  if (typeof navigator === "undefined") return "desktop";
  const userAgent = navigator.userAgent || "";
  const touchMac =
    /Macintosh/i.test(userAgent) && Number(navigator.maxTouchPoints) > 1;
  if (/iPad|iPhone|iPod/i.test(userAgent) || touchMac) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return "desktop";
}

export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }

  if (!registrationPromise) {
    registrationPromise = navigator.serviceWorker
      .register(SW_PATH, {
        scope: "/",
        updateViaCache: "none",
      })
      .catch((error) => {
        registrationPromise = null;
        throw error;
      });
  }

  return registrationPromise;
}

export async function getServiceWorkerRegistration() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }

  const registration = await registerServiceWorker();
  if (!registration) return null;
  if (registration.active) return registration;

  // Wait for the worker to activate so pushManager is ready to use.
  return navigator.serviceWorker.ready;
}

export function initPwa() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's install prompt for the explicit Install Me To U
    // button instead of letting it interrupt the app unannounced.
    event.preventDefault();
    deferredPrompt = event;
    notifyInstallListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    appInstalled = true;
    notifyInstallListeners();
  });

  const startRegistration = () => {
    registerServiceWorker().catch((error) => {
      logError("pwa:register", error);
    });
  };

  if (document.readyState === "complete") {
    startRegistration();
  } else {
    window.addEventListener("load", startRegistration, { once: true });
  }
}

export function usePwaInstall() {
  initPwa();

  const [state, setState] = useState(() => ({
    canInstall: Boolean(deferredPrompt),
    installed: appInstalled || isStandaloneDisplay(),
    platform: detectInstallPlatform(),
  }));
  const [prompting, setPrompting] = useState(false);

  useEffect(() => {
    const refresh = () =>
      setState({
        canInstall: Boolean(deferredPrompt),
        installed: appInstalled || isStandaloneDisplay(),
        platform: detectInstallPlatform(),
      });

    installListeners.add(refresh);
    window.addEventListener("appinstalled", refresh);
    window.addEventListener("pageshow", refresh);

    const queries = [
      "(display-mode: standalone)",
      "(display-mode: minimal-ui)",
      "(display-mode: fullscreen)",
    ]
      .map((query) => window.matchMedia?.(query))
      .filter(Boolean);

    queries.forEach((mediaQuery) => {
      if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener("change", refresh);
      } else if (mediaQuery.addListener) {
        mediaQuery.addListener(refresh);
      }
    });

    refresh();

    return () => {
      installListeners.delete(refresh);
      window.removeEventListener("appinstalled", refresh);
      window.removeEventListener("pageshow", refresh);
      queries.forEach((mediaQuery) => {
        if (mediaQuery.removeEventListener) {
          mediaQuery.removeEventListener("change", refresh);
        } else if (mediaQuery.removeListener) {
          mediaQuery.removeListener(refresh);
        }
      });
    };
  }, []);

  const promptInstall = useCallback(async () => {
    initPwa();
    if (appInstalled || isStandaloneDisplay()) {
      return { outcome: "installed" };
    }

    const promptEvent = deferredPrompt;
    if (!promptEvent) return { outcome: "unavailable" };

    setPrompting(true);
    try {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      deferredPrompt = null;

      if (choice?.outcome === "accepted") {
        appInstalled = true;
      }

      notifyInstallListeners();
      return { outcome: choice?.outcome || "dismissed" };
    } catch (error) {
      logError("pwa:prompt", error);
      deferredPrompt = null;
      notifyInstallListeners();
      return { outcome: "unavailable" };
    } finally {
      setPrompting(false);
    }
  }, []);

  return {
    canInstall: state.canInstall && !state.installed,
    installed: state.installed,
    platform: state.platform,
    prompting,
    promptInstall,
  };
}
