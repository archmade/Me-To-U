import { useEffect, useState } from "react";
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
import OnboardingPage from "./pages/OnboardingPage";
import JoinPage from "./pages/JoinPage";
import { navigate, useRoute } from "./router";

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
  const [toast, setToast] = useState("");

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

  let page = <NotFound />;
  if (route === "/") page = <LandingPage />;
  else if (isRegister) page = <RegisterPage onNotify={setToast} />;
  else if (isSignIn) page = <SignInPage onNotify={setToast} />;
  else if (isReset) page = <ResetPasswordPage onNotify={setToast} />;
  else if (isOnboarding) page = <OnboardingPage onNotify={setToast} />;
  else if (isJoin) page = <JoinPage onNotify={setToast} />;
  else if (isDashboard) page = <WelcomePage onNotify={setToast} />;
  else if (isMessages) page = <MessagesPage />;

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
    </div>
  );
}
