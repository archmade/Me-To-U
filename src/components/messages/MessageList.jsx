import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Heart } from "../Icons";
import Spinner from "../Spinner";
import MessageBubble from "./MessageBubble";

function dayKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (dayKey(date) === dayKey(today)) return "Today";
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";

  return date.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function buildItems(messages, currentUserId) {
  const items = [];
  let lastDay = "";
  let lastSender = "";

  for (const message of messages) {
    const day = dayKey(message.createdAt);

    if (day && day !== lastDay) {
      items.push({
        type: "day",
        key: `day-${day}`,
        label: dayLabel(message.createdAt),
      });
      lastDay = day;
      lastSender = "";
    }

    const isOwn = message.senderId === currentUserId;
    const showAvatar = !isOwn && lastSender !== message.senderId;
    lastSender = message.senderId;

    items.push({
      type: "message",
      key: message.id,
      message,
      isOwn,
      showAvatar,
    });
  }

  return items;
}

export default function MessageList({
  messages,
  loading,
  hasMore,
  loadingOlder,
  onLoadOlder,
  onRetry,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onAckDelivery,
  onReadReceipt,
  currentUserId,
  partner,
  partnerName,
  partnerUsername,
  solo,
  canAct = true,
}) {
  const listRef = useRef(null);
  const atBottomRef = useRef(true);
  const didInitialScroll = useRef(false);
  const pendingPrepend = useRef(null);
  const reduceMotion = useRef(false);
  const lastIdRef = useRef(null);
  const latestMessages = useRef(messages);
  latestMessages.current = messages;

  const [atBottom, setAtBottom] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    reduceMotion.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
  }, []);

  const lastMessage = messages[messages.length - 1];

  function handleScroll() {
    const element = listRef.current;
    if (!element) return;

    const nearBottom =
      element.scrollHeight - element.scrollTop - element.clientHeight < 96;

    atBottomRef.current = nearBottom;
    setAtBottom(nearBottom);
  }

  function scrollToLatest(smooth = true) {
    const element = listRef.current;
    if (!element) return;

    element.scrollTo({
      top: element.scrollHeight,
      behavior: smooth && !reduceMotion.current ? "smooth" : "auto",
    });
    atBottomRef.current = true;
    setAtBottom(true);
  }

  useEffect(() => {
    if (loading) return;

    const element = listRef.current;
    if (!element) return;

    const previousLastId = lastIdRef.current;
    lastIdRef.current = lastMessage?.id ?? null;

    if (!didInitialScroll.current) {
      didInitialScroll.current = true;

      if (messages.length > 0) {
        element.scrollTop = element.scrollHeight;
        atBottomRef.current = true;
        setAtBottom(true);
      }

      return;
    }

    if (previousLastId === lastIdRef.current) return;

    const ownLast =
      Boolean(lastMessage) && lastMessage.senderId === currentUserId;

    if (atBottomRef.current || ownLast) {
      element.scrollTo({
        top: element.scrollHeight,
        behavior: reduceMotion.current ? "auto" : "smooth",
      });
      atBottomRef.current = true;
      setAtBottom(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, loading, currentUserId]);

  // Keep the reading position when older messages are prepended.
  useLayoutEffect(() => {
    const element = listRef.current;
    const pending = pendingPrepend.current;
    if (!element || !pending) return;

    const growth = element.scrollHeight - pending.height;
    if (growth > 0) {
      element.scrollTop = pending.top + growth;
      pendingPrepend.current = null;
    }
  }, [messages]);

  useEffect(() => {
    if (loadingOlder) return undefined;

    const timer = window.setTimeout(() => {
      pendingPrepend.current = null;
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadingOlder]);

  function handleLoadOlder() {
    const element = listRef.current;
    if (element) {
      pendingPrepend.current = {
        height: element.scrollHeight,
        top: element.scrollTop,
      };
    }

    onLoadOlder();
  }

  // Acknowledge delivery of the partner's messages once they are rendered.
  useEffect(() => {
    if (!onAckDelivery || messages.length === 0) return undefined;

    const ids = messages
      .filter(
        (message) =>
          message.senderId !== currentUserId &&
          !String(message.id).startsWith("pending:") &&
          !message.deliveredAt
      )
      .map((message) => message.id)
      .slice(0, 100);

    if (ids.length === 0) return undefined;

    const timer = window.setTimeout(() => onAckDelivery(ids), 250);
    return () => window.clearTimeout(timer);
  }, [messages, currentUserId, onAckDelivery]);

  // Advance the partner-visible read cursor only while the thread is on
  // screen and scrolled to the latest message.
  const sendReadReceipt = useCallback(() => {
    if (
      !onReadReceipt ||
      !atBottomRef.current ||
      document.visibilityState !== "visible"
    ) {
      return;
    }

    const lastServer = [...latestMessages.current]
      .reverse()
      .find((message) => !String(message.id).startsWith("pending:"));

    if (lastServer) onReadReceipt(lastServer.id);
  }, [onReadReceipt]);

  useEffect(() => {
    if (!onReadReceipt || loading || !atBottom || messages.length === 0) {
      return undefined;
    }

    const timer = window.setTimeout(sendReadReceipt, 350);
    return () => window.clearTimeout(timer);
  }, [messages, loading, atBottom, onReadReceipt, sendReadReceipt]);

  useEffect(() => {
    if (!onReadReceipt) return undefined;

    window.addEventListener("focus", sendReadReceipt);
    document.addEventListener("visibilitychange", sendReadReceipt);
    return () => {
      window.removeEventListener("focus", sendReadReceipt);
      document.removeEventListener("visibilitychange", sendReadReceipt);
    };
  }, [onReadReceipt, sendReadReceipt]);

  const items = buildItems(messages, currentUserId);
  const showInitialLoader = loading && messages.length === 0;
  const showEmpty = !loading && messages.length === 0;

  return (
    <div className="relative">
      <div
        ref={listRef}
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Your private messages"
        className="h-[clamp(10.5rem,calc(100dvh_-_29rem),32rem)] min-h-[10.5rem] overflow-y-auto overscroll-contain px-3 py-4 sm:h-[clamp(14rem,calc(100dvh_-_30rem),32rem)] sm:px-6"
      >
        {showInitialLoader ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-plum-400">
            <Spinner className="size-4" />
            <p className="text-[11.5px]">Opening your words…</p>
          </div>
        ) : null}

        {showEmpty ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-blush-100 to-lilac-100 shadow-sm ring-1 ring-white">
              <Heart className="size-5 text-blush-400" />
            </span>
            <p className="mt-3 font-display text-[1.6rem] font-light leading-tight text-plum-900">
              Your first words live here.
            </p>
            <p className="mt-1.5 max-w-[17rem] text-[12px] leading-relaxed text-plum-500">
              {solo
                ? "They'll be waiting for your person the moment they join your space."
                : `Say something only ${partnerName} will see.`}
            </p>
          </div>
        ) : null}

        {messages.length > 0 ? (
          <div className="space-y-2.5">
            {hasMore || loadingOlder ? (
              <div className="flex justify-center pb-1">
                <button
                  type="button"
                  onClick={handleLoadOlder}
                  disabled={loadingOlder}
                  className="inline-flex items-center gap-1.5 rounded-full border border-plum-900/10 bg-white/65 px-3.5 py-1.5 text-[11px] font-medium text-plum-700 backdrop-blur-md transition-colors hover:border-blush-300 hover:bg-white disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
                >
                  {loadingOlder ? <Spinner className="size-3" /> : null}
                  {loadingOlder ? "Loading earlier words…" : "Load earlier messages"}
                </button>
              </div>
            ) : null}

            {items.map((item) =>
              item.type === "day" ? (
                <div
                  key={item.key}
                  className="flex items-center gap-3 py-1.5"
                  role="separator"
                  aria-label={item.label}
                >
                  <span className="h-px flex-1 bg-plum-900/[0.06]" />
                  <span className="rounded-full border border-white/80 bg-white/60 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.14em] text-plum-400">
                    {item.label}
                  </span>
                  <span className="h-px flex-1 bg-plum-900/[0.06]" />
                </div>
              ) : (
                <MessageBubble
                  key={item.key}
                  message={item.message}
                  isOwn={item.isOwn}
                  senderName={partnerName}
                  senderAvatar={partner?.avatar_url}
                  showAvatar={item.showAvatar}
                  onRetry={onRetry}
                  onReply={onReply}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onReact={onReact}
                  partnerName={partnerName}
                  currentUserId={currentUserId}
                  canAct={canAct}
                />
              )
            )}
          </div>
        ) : null}
      </div>

      {!atBottom && messages.length > 0 ? (
        <button
          type="button"
          onClick={() => scrollToLatest(true)}
          aria-label="Jump to the latest message"
          className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/85 px-3 py-1.5 text-[11px] font-medium text-plum-700 shadow-[0_12px_28px_-18px_rgba(61,32,71,0.8)] backdrop-blur-md transition-colors hover:border-blush-300 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 sm:right-5"
        >
          <ArrowRight className="size-3.5 rotate-90" />
          Latest
        </button>
      ) : null}
    </div>
  );
}
