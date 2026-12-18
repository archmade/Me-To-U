import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import Button from "./Button";
import Notice from "./Notice";
import Spinner from "./Spinner";
import { Copy, QrCode, Refresh, Share } from "./Icons";
import { inviteUrl } from "../lib/links";

function remainingLabel(milliseconds) {
  if (milliseconds <= 0) return "Expired";

  const totalSeconds = Math.floor(milliseconds / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;

  return `${minutes}m ${totalSeconds % 60}s`;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  document.body.removeChild(textarea);

  if (!copied) throw new Error("Copy failed");
}

export default function InviteCard({
  invite,
  spaceName,
  inviterName,
  onRegenerate,
  regenerating = false,
  regenerateError = "",
  onNotify,
}) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const url = useMemo(
    () => (invite?.token ? inviteUrl(invite.token) : ""),
    [invite?.token]
  );

  const remaining = invite?.expiresAt
    ? new Date(invite.expiresAt).getTime() - now
    : 0;
  const expired = remaining <= 0;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    let active = true;

    if (!url) {
      setQrDataUrl("");
      return () => {
        active = false;
      };
    }

    QRCode.toDataURL(url, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 520,
      color: { dark: "#2b2033", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });

    return () => {
      active = false;
    };
  }, [url]);

  async function handleCopy() {
    try {
      await copyText(url);
      setCopied(true);
      onNotify?.("Invitation link copied.");
    } catch {
      onNotify?.("We couldn't copy automatically. Select the link and copy it.");
    }
  }

  async function handleShare() {
    if (sharing) return;

    if (navigator.share) {
      setSharing(true);
      try {
        await navigator.share({
          title: "Join our little world on Me To U",
          text: `${inviterName || "Someone"} invited you to ${spaceName || "their private space"}.`,
          url,
        });
      } catch (error) {
        if (error?.name !== "AbortError") {
          await handleCopy();
        }
      } finally {
        setSharing(false);
      }
      return;
    }

    await handleCopy();
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[11rem_1fr] sm:items-start">
        <div className="mx-auto w-full max-w-[13rem] sm:mx-0 sm:max-w-none">
          <div
            className={`relative overflow-hidden rounded-[1.4rem] border border-plum-900/[0.06] bg-white p-2.5 shadow-[0_24px_50px_-38px_rgba(61,32,71,0.75)] transition-opacity ${
              expired ? "opacity-35" : ""
            }`}
          >
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR code to join ${spaceName || "the couple space"}`}
                className="block aspect-square w-full rounded-xl"
              />
            ) : (
              <div className="grid aspect-square place-items-center rounded-xl bg-blush-50">
                <Spinner className="size-5 text-blush-400" />
              </div>
            )}

            {expired ? (
              <span className="absolute inset-0 grid place-items-center bg-white/50">
                <span className="rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-blush-600 shadow-sm">
                  Expired
                </span>
              </span>
            ) : null}
          </div>

          <p className="mt-2 text-center text-[10.5px] leading-relaxed text-plum-400">
            Point a phone camera at the code to join
          </p>
        </div>

        <div className="min-w-0 space-y-3">
          <div>
            <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.22em] text-plum-400">
              <QrCode className="size-3.5 text-blush-500" />
              One link, just for them
            </p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-plum-500">
              Send this to your partner. If they are new, the link lets them
              create an account first, then joins them to this same space.
            </p>
          </div>

          <div className="rounded-2xl border border-plum-900/[0.06] bg-white/55 px-3.5 py-3">
            <p className="select-all break-all font-mono text-[10.5px] leading-relaxed text-plum-600">
              {url}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              onClick={handleCopy}
              disabled={expired || !url}
              className="h-9 px-3.5 text-[12px]"
            >
              <Copy className="size-3.5" />
              {copied ? "Copied" : "Copy link"}
            </Button>

            <Button
              variant="ghost"
              onClick={handleShare}
              disabled={expired || !url || sharing}
              className="h-9 px-3.5 text-[12px]"
            >
              {sharing ? (
                <Spinner className="size-3.5" />
              ) : (
                <Share className="size-3.5" />
              )}
              Share
            </Button>
          </div>

          {qrDataUrl && !expired ? (
            <a
              href={qrDataUrl}
              download="me-to-u-invite.png"
              className="inline-block text-[11.5px] font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900"
            >
              Save the QR code
            </a>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-plum-900/[0.06] pt-3 text-[11px] text-plum-400">
        <span>Single use · expires automatically</span>
        <span aria-live="polite" className={expired ? "text-blush-600" : ""}>
          {expired ? "Expired" : `Expires in ${remainingLabel(remaining)}`}
        </span>
      </div>

      {expired ? (
        <Notice tone="info">
          This invitation has expired, so the QR code above can no longer be
          used. Create a fresh one whenever you are ready.
        </Notice>
      ) : null}

      {regenerateError ? <Notice tone="error">{regenerateError}</Notice> : null}

      <Button
        variant={expired ? "primary" : "ghost"}
        onClick={onRegenerate}
        disabled={regenerating}
        className="w-full"
      >
        {regenerating ? (
          <Spinner className="size-3.5" />
        ) : (
          <Refresh className="size-3.5" />
        )}
        {regenerating ? "Creating a new link…" : "Replace with a new link"}
      </Button>

      <p className="text-center text-[10.5px] leading-relaxed text-plum-400">
        Creating a new link retires this one immediately. Only share it with
        your partner.
      </p>
    </div>
  );
}
