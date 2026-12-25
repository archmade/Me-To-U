import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import Button from "./Button";
import Spinner from "./Spinner";
import { Check, Close, Download, Heart, Share, Sparkle } from "./Icons";
import { usePwaInstall } from "../lib/pwa";

function stepsFor(platform) {
  if (platform === "ios") {
    return {
      title: "Add Me To U to your Home Screen",
      intro:
        "Safari keeps Me To U one tap away from your Home Screen — full screen and private.",
      steps: [
        "Open this page in Safari.",
        "Tap the Share button in the browser toolbar.",
        "Scroll down and choose Add to Home Screen.",
        "Tap Add, then open Me To U from your Home Screen.",
      ],
      tip: "On iPhone and iPad, notifications can be enabled inside the installed app on iOS 16.4 or later.",
      icon: Share,
    };
  }

  if (platform === "android") {
    return {
      title: "Install Me To U on your phone",
      intro:
        "Add Me To U to your Home Screen or app drawer for a full-screen, app-like space.",
      steps: [
        "Open your browser menu (⋮ or the menu button).",
        "Choose Install app or Add to Home screen.",
        "Confirm Install — Me To U will appear with your other apps.",
        "Open the installed app to enable private notifications anytime.",
      ],
      tip: "Chrome, Edge, Samsung Internet, and Firefox on Android support installing web apps.",
      icon: Download,
    };
  }

  return {
    title: "Install Me To U on this computer",
    intro:
      "Keep Me To U in your dock or app launcher with its own window and a quiet, focused space.",
    steps: [
      "Look for the install icon in your browser's address bar, or open the browser menu.",
      "Choose Install Me To U (or Apps → Install this site as an app).",
      "Confirm Install — Me To U will open in its own window.",
      "Open the installed app to enable private notifications anytime.",
    ],
    tip: "On Safari for Mac, choose File → Add to Dock. Chrome and Edge show an install icon in the address bar when the app is installable.",
    icon: Download,
  };
}

export default function InstallMeToU({ className = "" }) {
  const { canInstall, installed, platform, prompting, promptInstall } =
    usePwaInstall();
  const titleId = useId();
  const [showSteps, setShowSteps] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!showSteps) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setShowSteps(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [showSteps]);

  async function handleInstall() {
    setMessage("");

    if (canInstall) {
      const result = await promptInstall();
      if (result.outcome === "dismissed") {
        setMessage(
          "No pressure — you can install Me To U anytime from your browser menu."
        );
      } else if (result.outcome === "unavailable") {
        setShowSteps(true);
      }
      return;
    }

    setShowSteps(true);
  }

  if (installed) {
    return (
      <div
        className={`flex items-center gap-3 rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/90 via-white/60 to-lilac-50/85 px-4 py-3.5 shadow-[0_18px_44px_-38px_rgba(61,32,71,0.65)] ${className}`}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-sm ring-1 ring-white">
          <Check className="size-4 text-blush-500" />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
            Installed
          </p>
          <p className="mt-0.5 text-[12.5px] font-medium text-plum-800">
            Me To U is ready on this device
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-plum-500">
            Open it from your Home Screen, dock, or app launcher whenever you
            want your little world.
          </p>
        </div>
      </div>
    );
  }

  const guide = stepsFor(platform);
  const GuideIcon = guide.icon;

  return (
    <>
      <div
        className={`rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/90 via-white/60 to-lilac-50/85 px-4 py-4 shadow-[0_18px_44px_-38px_rgba(61,32,71,0.65)] ${className}`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-sm ring-1 ring-white">
            <GuideIcon className="size-4 text-blush-500" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
              Take Me To U with you
            </p>
            <p className="mt-0.5 text-[13px] font-medium text-plum-800">
              Install Me To U like an app
            </p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-plum-500">
              A full-screen space for two, right from your Home Screen or
              desktop — with private push notifications on supported devices.
            </p>
          </div>
          <Button
            type="button"
            onClick={handleInstall}
            disabled={prompting}
            className="h-10 shrink-0 self-start px-4 text-[12.5px] max-sm:w-full sm:self-center"
          >
            {prompting ? (
              <Spinner className="size-3.5" />
            ) : (
              <Download className="size-4" />
            )}
            {prompting ? "Opening installer…" : "Install Me To U"}
          </Button>
        </div>

        {message ? (
          <p
            role="status"
            className="mt-3 flex items-start gap-1.5 border-t border-plum-900/[0.06] pt-2.5 text-[11px] leading-relaxed text-plum-500"
          >
            <Heart className="mt-0.5 size-3 shrink-0 text-blush-400" />
            {message}
          </p>
        ) : null}
      </div>

      {showSteps
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] flex items-end justify-center bg-plum-900/45 p-3 backdrop-blur-sm sm:items-center sm:p-6"
              onClick={() => setShowSteps(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                onClick={(event) => event.stopPropagation()}
                className="w-full max-w-md rounded-[1.75rem] border border-white/80 bg-blush-50/95 p-5 text-left shadow-[0_42px_100px_-34px_rgba(43,32,51,0.75)] backdrop-blur-xl sm:p-6"
              >
                <div className="flex items-start gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-blush-100 to-lilac-100 shadow-sm ring-1 ring-white">
                    <GuideIcon className="size-4 text-blush-500" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                      Install Me To U
                    </p>
                    <h2
                      id={titleId}
                      className="mt-0.5 font-display text-[1.65rem] font-light leading-tight text-plum-900"
                    >
                      {guide.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setShowSteps(false)}
                    aria-label="Close installation instructions"
                    className="grid size-9 shrink-0 place-items-center rounded-full text-plum-400 transition-colors hover:bg-white hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
                  >
                    <Close className="size-4" />
                  </button>
                </div>

                <p className="mt-3 text-[12px] leading-relaxed text-plum-500">
                  {guide.intro}
                </p>

                <ol className="mt-4 space-y-2.5">
                  {guide.steps.map((step, index) => (
                    <li key={step} className="flex items-start gap-2.5">
                      <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-white text-[10px] font-semibold text-blush-600 ring-1 ring-blush-200/80">
                        {index + 1}
                      </span>
                      <span className="text-[12.5px] leading-relaxed text-plum-700">
                        {step}
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="mt-4 flex items-start gap-2 rounded-2xl border border-lilac-200/70 bg-lilac-50/70 px-3 py-2.5">
                  <Sparkle className="mt-0.5 size-3.5 shrink-0 text-lilac-500" />
                  <p className="text-[11px] leading-relaxed text-plum-500">
                    {guide.tip}
                  </p>
                </div>

                <Button
                  type="button"
                  onClick={() => setShowSteps(false)}
                  className="mt-4 w-full"
                >
                  Got it
                </Button>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
