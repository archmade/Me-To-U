import { useEffect, useState } from "react";
import { Analytics } from "@vercel/analytics/react";
import Backdrop from "./components/Backdrop";
import FloatingHearts from "./components/FloatingHearts";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Toast from "./components/Toast";
import Button from "./components/Button";
import { Heart } from "./components/Icons";
import LandingPage from "./pages/LandingPage";
import RegisterPage from "./pages/RegisterPage";
import SignInPage from "./pages/SignInPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import WelcomePage from "./pages/WelcomePage";
import MessagesPage from "./pages/MessagesPage";
import GiftsLettersPage from "./pages/GiftsLettersPage";
import OnboardingPage from "./pages/OnboardingPage";
import JoinPage from "./pages/JoinPage";
import { navigate, useRoute } from "./router";
import { useAuth } from "./lib/AuthContext";
import { logError } from "./lib/log";
import { isPushSupported, pushPermission, syncExistingPushSubscription } from "./lib/push";

const TITLES = {
  "/": "Me to U — A little world made for two",
  "/register": "Create your account — Me to U",
  "/signup": "Create your account — Me to U",
  "/signin": "Sign in — Me to U",
  "/login": "Sign in — Me to U",
  "/reset-password": "Choose a new password — Me to U",
  "/onboarding": "Begin your little world — Me to U",
  "/join": "Join a private space — Me to U",
  "/welcome": "Your little world — Me to U",
  "/dashboard": "Your little world — Me to U",
  "/messages": "Messages — Me to U",
  "/gifts": "Gifts & love letters — Me to U",
};

function NotFound() {
  return (
    <main className="flex-1 px-4 pb-16 pt-32 sm:px-6 sm:pt-40">
      <div className="reveal mx-auto max-w-md rounded-[2rem] border border-white/80 bg-white/60 p-8 text-center shadow-[0_40px_80px_-50px_rgba(61,32,71,0.6)] backdrop-blur-xl sm:p-10">
        <Heart className="mx-auto size-5 text-blush-400" />
        <h1 className="mt-4 font-display text-4xl font-light tracking-[-0.01em] text-plum-900">
          This page slipped away.
        </h1>
        <p className="mt-3 text-[13.5px] leading-relaxed text-plum-500">
          The link may have changed, but our little world is still right here.
        </p>
        <Button onClick={() => navigate("/")} className="mt-6">
          Back to the beginning
        </Button>
      </div>
    </main>
  );
}

export default function App() {
  const route = useRoute();
  const { user } = useAuth();
  const [toast, setToast] = useState("");

  // Re-attach an already-granted browser push subscription to the signed-in
  // account on app load/sign-in. This never prompts for permission.
  useEffect(() => {
    if (!user?.id || !isPushSupported() || pushPermission() !== "granted") {
      return;
    }
    syncExistingPushSubscription().catch((error) => {
      logError("push:auto-sync", error);
    });
  }, [user?.id]);

  // Notification clicks ask the service worker to focus this window and post
  // a safe in-app route so React Router updates without a full reload.
  useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !("serviceWorker" in navigator)
    ) {
      return undefined;
    }

    const handleMessage = (event) => {
      const data = event.data;
      if (!data || data.type !== "M2U_NAVIGATE") return;
      if (
        typeof data.url !== "string" ||
        !data.url.startsWith("/") ||
        data.url.startsWith("//")
      ) {
        return;
      }
      navigate(data.url);
    };

    navigator.serviceWorker.addEventListener("message", handleMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleMessage);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    document.title = TITLES[route] ?? "Me to U";
  }, [route]);

  const isSignIn = route === "/signin" || route === "/login";
  const isRegister = route === "/register" || route === "/signup";
  const isReset = route === "/reset-password";
  const isOnboarding = route === "/onboarding";
  const isJoin = route === "/join";
  const isDashboard = route === "/welcome" || route === "/dashboard";
  const isMessages = route === "/messages";
  const isGifts = route === "/gifts";

  let page = <NotFound />;
  if (route === "/") page = <LandingPage />;
  else if (isRegister) page = <RegisterPage onNotify={setToast} />;
  else if (isSignIn) page = <SignInPage onNotify={setToast} />;
  else if (isReset) page = <ResetPasswordPage onNotify={setToast} />;
  else if (isOnboarding) page = <OnboardingPage onNotify={setToast} />;
  else if (isJoin) page = <JoinPage onNotify={setToast} />;
  else if (isDashboard) page = <WelcomePage onNotify={setToast} />;
  else if (isMessages) page = <MessagesPage />;
  else if (isGifts) page = <GiftsLettersPage />;

  const navbarVariant = isSignIn || isReset || isJoin
    ? "signin"
    : isRegister
      ? "register"
      : "landing";

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-clip">
      <Backdrop />
      <FloatingHearts />
      <Navbar variant={navbarVariant} onNotify={setToast} />
      {page}
      <Footer />
      <Toast message={toast} />
      <Analytics />
    </div>
  );
}
