import { useState } from "react";
import { navigate } from "../router";
import { useAuth } from "../lib/AuthContext";
import { withNext } from "../lib/links";
import Logo from "./Logo";
import Button from "./Button";
import Spinner from "./Spinner";
import { Close, Gift, Message } from "./Icons";

function accountDestination(to) {
  if (typeof window === "undefined") return to;

  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const search = window.location.search;
  const queryNext = new URLSearchParams(search).get("next");
  const invitationNext = path === "/join" ? `${path}${search}` : "";
  const next = queryNext || invitationNext;

  return next ? withNext(to, next) : to;
}

export default function Navbar({ variant = "landing", onNotify }) {
  const { user, displayName, loading, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  const isLanding = variant === "landing";
  const isSignIn = variant === "signin";

  const primary =
    isLanding || isSignIn
      ? { label: "Create account", to: "/register" }
      : { label: "Sign in", to: "/signin" };

  async function handleSignOut() {
    if (signingOut) return;

    setSigningOut(true);
    const { error } = await signOut();
    setSigningOut(false);

    if (error) {
      onNotify?.("We couldn't sign you out. Please try again.");
      return;
    }

    onNotify?.("You've been signed out. Until next time.");
    navigate("/");
  }

  return (
    <header className="fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-5">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-1.5 rounded-full border border-white/70 bg-white/60 px-3 shadow-[0_20px_50px_-32px_rgba(61,32,71,0.55)] backdrop-blur-xl sm:gap-2 sm:px-5">
        <Logo />

        <nav aria-label="Account" className="flex items-center gap-0 max-sm:gap-0 sm:gap-1">
          {loading ? null : user ? (
            <>
              <span className="hidden max-w-[10rem] truncate px-2 text-[12.5px] text-plum-600 md:inline">
                {displayName}
              </span>
              <Button
                variant="quiet"
                onClick={() => navigate("/messages")}
                aria-label="Messages"
                className="h-10 px-3 text-[13px] max-sm:px-2 max-sm:text-[12.5px] sm:h-11 sm:px-4 sm:text-sm"
              >
                <Message className="size-4" />
                <span className="hidden sm:inline">Messages</span>
              </Button>
              <Button
                variant="quiet"
                onClick={() => navigate("/gifts")}
                aria-label="Gifts and love letters"
                className="h-10 px-3 text-[13px] max-sm:px-1.5 max-sm:text-[12.5px] sm:h-11 sm:px-4 sm:text-sm"
              >
                <Gift className="size-4" />
                <span className="hidden sm:inline">Gifts &amp; letters</span>
              </Button>
              <Button
                variant="quiet"
                onClick={() => navigate("/welcome")}
                className="h-10 px-3 text-[13px] max-sm:px-2 max-sm:text-[12.5px] sm:h-11 sm:px-4 sm:text-sm"
              >
                <span className="sm:hidden">Open</span>
                <span className="hidden sm:inline">Open space</span>
              </Button>
              <Button
                variant="ghost"
                onClick={handleSignOut}
                disabled={signingOut}
                aria-label="Sign out"
                className="h-10 px-3 text-[13px] max-sm:px-2 max-sm:text-[12.5px] max-[379px]:px-1.5 sm:h-11 sm:px-4 sm:text-sm"
              >
                {signingOut ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <Close className="size-4 min-[380px]:hidden" />
                )}
                <span className="max-[379px]:sr-only">
                  {signingOut ? "Signing out…" : "Sign out"}
                </span>
              </Button>
            </>
          ) : (
            <>
              {isLanding ? (
                <Button
                  variant="quiet"
                  onClick={() => navigate(accountDestination("/signin"))}
                  className="hidden px-4 sm:inline-flex"
                >
                  Sign in
                </Button>
              ) : null}
              <Button
                onClick={() => navigate(accountDestination(primary.to))}
                className="h-10 px-4 text-[13px] sm:h-11 sm:px-5 sm:text-sm"
              >
                {primary.label}
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
