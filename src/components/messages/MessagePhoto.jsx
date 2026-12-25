import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Spinner from "../Spinner";
import { Camera, Close, Refresh } from "../Icons";
import { signedMessagePhotoUrl } from "../../lib/messages";

function uploadLabel(message) {
  const progress = Math.min(
    1,
    Math.max(0, Number(message.uploadProgress) || 0)
  );
  if (progress >= 1 || message.photoUploaded) return "Sending…";
  return `Uploading ${Math.round(progress * 100)}%`;
}

export default function MessagePhoto({ message, isOwn }) {
  const localUrl = message.localPhotoUrl || "";
  const photoPath = message.photoPath || "";
  const [src, setSrc] = useState(localUrl);
  const [loading, setLoading] = useState(!localUrl && Boolean(photoPath));
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (localUrl) {
      setSrc(localUrl);
      setLoading(false);
      setError("");
      return undefined;
    }

    if (!photoPath) {
      setSrc("");
      setLoading(false);
      setError("");
      return undefined;
    }

    let active = true;
    setSrc("");
    setLoading(true);
    setError("");

    signedMessagePhotoUrl(photoPath, 3600, { force: attempt > 0 })
      .then((url) => {
        if (!active) return;
        if (url) {
          setSrc(url);
        } else {
          setLoading(false);
          setError("This photo isn't available right now.");
        }
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setError("We couldn't load this photo.");
      });

    return () => {
      active = false;
    };
  }, [localUrl, photoPath, attempt]);

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!photoPath) return null;

  const sending = message.status === "sending";
  const progress = Math.min(
    1,
    Math.max(0, Number(message.uploadProgress) || 0)
  );
  const canOpen = Boolean(src) && !error;

  return (
    <div className="relative">
      {loading && !src ? (
        <div className="grid aspect-[4/3] w-[min(17rem,62vw)] place-items-center rounded-[1rem] bg-plum-900/5 text-plum-400">
          <Spinner className="size-4" />
          <span className="sr-only">Loading photo…</span>
        </div>
      ) : null}

      {error && !src ? (
        <div
          role="group"
          aria-label="Photo unavailable"
          className="flex aspect-[4/3] w-[min(17rem,62vw)] flex-col items-center justify-center gap-2 rounded-[1rem] border border-white/70 bg-white/55 px-4 text-center"
        >
          <Camera className="size-4 text-plum-400" />
          <p className="text-[11px] leading-snug text-plum-500">{error}</p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/75 px-2.5 py-1 text-[10.5px] font-medium text-plum-700 transition-colors hover:border-blush-300 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
          >
            <Refresh className="size-3" />
            Retry photo
          </button>
        </div>
      ) : null}

      {src ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={!canOpen}
          aria-label={isOwn ? "Open your shared photo" : "Open shared photo"}
          className="group/photo relative block w-[min(17rem,62vw)] overflow-hidden rounded-[1rem] bg-plum-900/5 text-left ring-1 ring-black/5 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 disabled:cursor-default"
        >
          <img
            src={src}
            alt="Shared private photo"
            loading="lazy"
            decoding="async"
            draggable="false"
            onLoad={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setSrc("");
              setError("We couldn't load this photo.");
            }}
            className={`aspect-[4/3] w-full object-cover transition duration-300 ${
              loading ? "opacity-0" : "opacity-100 group-hover/photo:scale-[1.02]"
            }`}
          />

          {!loading && !sending ? (
            <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-plum-900/55 px-2 py-0.5 text-[9.5px] font-medium text-white opacity-0 backdrop-blur-sm transition group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100">
              View
            </span>
          ) : null}

          {sending ? (
            <span className="pointer-events-none absolute inset-x-0 bottom-0 block bg-gradient-to-t from-plum-900/75 via-plum-900/30 to-transparent px-3 pb-2 pt-7 text-white">
              <span className="flex items-center justify-between text-[10px] font-medium">
                <span>{uploadLabel(message)}</span>
                <span>{Math.round(progress * 100)}%</span>
              </span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/25">
                <span
                  className="block h-full rounded-full bg-white transition-[width] duration-200"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </span>
            </span>
          ) : null}
        </button>
      ) : null}

      {open && src
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Shared photo"
              className="fixed inset-0 z-[70] flex items-center justify-center bg-plum-900/85 p-4 backdrop-blur-md sm:p-8"
              onClick={() => setOpen(false)}
            >
              <button
                type="button"
                autoFocus
                onClick={() => setOpen(false)}
                aria-label="Close photo"
                className="absolute right-4 top-4 grid size-11 place-items-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-6 sm:top-6"
              >
                <Close className="size-5" />
              </button>
              <img
                src={src}
                alt="Full-size shared private photo"
                onClick={(event) => event.stopPropagation()}
                onError={() => {
                  setOpen(false);
                  setSrc("");
                  setError("We couldn't load this photo.");
                }}
                className="max-h-[88dvh] max-w-full rounded-[1.25rem] object-contain shadow-[0_40px_100px_-30px_rgba(0,0,0,0.8)] ring-1 ring-white/20"
              />
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
