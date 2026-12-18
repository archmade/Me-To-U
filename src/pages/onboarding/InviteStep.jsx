import { useCallback, useEffect, useRef, useState } from "react";
import Button from "../../components/Button";
import InviteCard from "../../components/InviteCard";
import Notice from "../../components/Notice";
import Spinner from "../../components/Spinner";
import { Heart, Refresh } from "../../components/Icons";
import {
  clearStoredInvite,
  readStoredInvite,
  storeInvite,
} from "../../lib/inviteStorage";
import {
  coupleErrorMessage,
  createCoupleInvitation,
  previewInvitation,
} from "../../lib/couple";
import { logError } from "../../lib/log";

export default function InviteStep({
  couple,
  inviterName,
  onRefresh,
  onConnected,
  onNotify,
}) {
  const [invite, setInvite] = useState(null);
  const [creating, setCreating] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState("");
  const [regenerateError, setRegenerateError] = useState("");
  const startedFor = useRef(null);
  const connectedRef = useRef(onConnected);

  connectedRef.current = onConnected;

  const generate = useCallback(
    async (mode = "initial") => {
      if (!couple?.id) return;

      if (mode === "regenerate") {
        setRegenerating(true);
        setRegenerateError("");
      } else {
        setCreating(true);
        setError("");
      }

      try {
        const next = await createCoupleInvitation(couple.id, 24);

        if (next?.id) {
          storeInvite(couple.id, next);
          setInvite(next);
          if (mode === "regenerate") {
            onNotify?.("A fresh invitation is ready.");
          }
        }
      } catch (nextError) {
        logError("onboarding:create-invitation", nextError);
        const message = coupleErrorMessage(nextError);

        if (message.toLowerCase().includes("already has its two people")) {
          await onRefresh({ quiet: true });
          connectedRef.current?.();
          return;
        }

        if (mode === "regenerate") setRegenerateError(message);
        else setError(message);
      } finally {
        setCreating(false);
        setRegenerating(false);
      }
    },
    [couple?.id, onNotify, onRefresh]
  );

  useEffect(() => {
    if (!couple?.id) return;

    if (couple.memberCount >= 2) {
      clearStoredInvite(couple.id);
      connectedRef.current?.();
      return;
    }

    if (startedFor.current === couple.id) return;
    startedFor.current = couple.id;

    const stored = readStoredInvite(couple.id);
    if (stored) {
      setInvite(stored);
      setCreating(false);

      // The stored link may have been retired from another device. Verify
      // it before showing a QR code that can no longer work.
      previewInvitation(stored.token)
        .then((next) => {
          if (startedFor.current !== couple.id) return;
          if (next.status === "valid") return;

          clearStoredInvite(couple.id);
          setInvite(null);
          setCreating(true);
          generate("initial");
        })
        .catch(() => {
          // Offline: keep the stored link rather than burning a new one.
        });

      return;
    }

    generate("initial");
  }, [couple?.id, couple?.memberCount, generate]);

  useEffect(() => {
    if (!couple?.id || couple.memberCount >= 2) return;

    let active = true;
    let busy = false;

    async function checkForPartner() {
      if (!active || busy) return;
      busy = true;

      try {
        const next = await onRefresh({ quiet: true });

        if (active && next?.memberCount >= 2) {
          clearStoredInvite(couple.id);
          connectedRef.current?.();
        }
      } finally {
        busy = false;
      }
    }

    const timer = window.setInterval(checkForPartner, 4000);
    window.addEventListener("focus", checkForPartner);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", checkForPartner);
    };
  }, [couple?.id, couple?.memberCount, onRefresh]);

  if (!couple) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner className="size-5 text-blush-400" />
      </div>
    );
  }

  if (creating && !invite) {
    return (
      <div className="space-y-4">
        <div className="rounded-[1.5rem] border border-white/80 bg-white/45 px-5 py-9 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-white/75 shadow-sm ring-1 ring-white">
            <Heart className="size-5 text-blush-500" />
          </span>
          <p
            role="status"
            className="mt-4 text-[10px] font-medium uppercase tracking-[0.22em] text-plum-500"
          >
            Preparing your invitation
          </p>
          <p className="mx-auto mt-2 max-w-[18rem] text-[12px] leading-relaxed text-plum-500">
            Generating a one-time secret link and QR code for your partner.
          </p>
        </div>
        <div className="flex justify-center">
          <Spinner className="size-4 text-blush-400" />
        </div>
      </div>
    );
  }

  if (error && !invite) {
    return (
      <div className="space-y-4">
        <Notice tone="error">{error}</Notice>
        <Button onClick={() => generate("initial")} className="w-full">
          <Refresh className="size-4" />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Notice tone="info">
        <span className="font-medium text-plum-700">
          Waiting for your partner…
        </span>{" "}
        This page checks quietly in the background. As soon as they join, both
        of you will be taken inside.
        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-plum-400">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-blush-300 opacity-60 motion-reduce:hidden" />
            <span className="relative inline-flex size-2 rounded-full bg-blush-500" />
          </span>
          Listening for your person
        </span>
      </Notice>

      {invite ? (
        <InviteCard
          invite={invite}
          spaceName={couple.name}
          inviterName={inviterName}
          onRegenerate={() => generate("regenerate")}
          regenerating={regenerating}
          regenerateError={regenerateError}
          onNotify={onNotify}
        />
      ) : null}

      <div className="rounded-2xl border border-plum-900/[0.05] bg-white/35 px-4 py-3.5">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-plum-400">
          What happens next
        </p>
        <ol className="mt-2 space-y-1.5 text-[11.5px] leading-relaxed text-plum-500">
          <li>1. Your partner opens the link or scans the QR code.</li>
          <li>2. They sign in or create their account.</li>
          <li>3. They join this exact space — and the invitation dies.</li>
        </ol>
      </div>
    </div>
  );
}
