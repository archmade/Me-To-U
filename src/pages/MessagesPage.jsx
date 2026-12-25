import { useCallback, useEffect, useState } from "react";
import AuthLoader from "../components/AuthLoader";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import { ArrowRight, Lock } from "../components/Icons";
import Notice from "../components/Notice";
import ChatHeader from "../components/messages/ChatHeader";
import MessageComposer from "../components/messages/MessageComposer";
import MessageList from "../components/messages/MessageList";
import { Link, navigate } from "../router";
import { useAuth } from "../lib/AuthContext";
import { useCouple } from "../lib/CoupleContext";
import { withNext } from "../lib/links";
import { useCoupleMessages } from "../lib/useCoupleMessages";

function WaitingPanel({ spaceName }) {
  return (
    <div className="border-t border-plum-900/[0.06] bg-white/45 px-4 py-5 sm:px-7">
      <div className="flex flex-col gap-3 rounded-2xl border border-white/80 bg-gradient-to-br from-blush-50/90 to-lilac-50/80 px-4 py-4 sm:flex-row sm:items-start">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-sm ring-1 ring-white">
          <Lock className="size-4 text-blush-500" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-plum-800">
            Your private messages open when your person joins.
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-plum-500">
            Once they accept your invitation to {spaceName || "your space"},
            this thread unlocks — and only the two of you can read it.
          </p>
          <Button
            type="button"
            onClick={() => navigate("/onboarding")}
            className="mt-3 h-10 px-4 text-[12.5px]"
          >
            Go to your invitation
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function MessagesPage() {
  const { user, loading, displayName, signOut } = useAuth();
  const {
    couple,
    loading: coupleLoading,
    error: coupleError,
    refresh: refreshCouple,
  } = useCouple();

  useEffect(() => {
    if (!loading && !user) {
      navigate(withNext("/signin", "/messages"), { replace: true });
    }
  }, [loading, user]);

  useEffect(() => {
    if (loading || coupleLoading) return;
    if (!user) return;
    if (coupleError) return;

    if (!couple) {
      navigate("/onboarding", { replace: true });
    }
  }, [loading, coupleLoading, user, coupleError, couple]);

  const {
    messages,
    loading: messagesLoading,
    error: messagesError,
    hasMore,
    loadingOlder,
    olderError,
    realtimeState,
    sendMessage,
    retryMessage,
    loadOlder,
    reload,
    editMessage,
    deleteMessage,
    toggleReaction,
    clearHistory,
    ackDelivery,
    markRead,
  } = useCoupleMessages(couple?.id ?? null);

  const [replyTo, setReplyTo] = useState(null);
  const [actionError, setActionError] = useState("");
  const [clearing, setClearing] = useState(false);

  const notifyActionError = useCallback((result, fallback) => {
    if (result && !result.ok) {
      setActionError(result.error || fallback);
    }
  }, []);

  const handleSend = useCallback(
    async (body, replyTarget, options) => {
      setActionError("");
      const result = await sendMessage(body, replyTarget, options);
      if (result?.ok) setReplyTo(null);
      notifyActionError(result, "Your message couldn't be sent. Please try again.");
      return result;
    },
    [sendMessage, notifyActionError]
  );

  const handleReply = useCallback(
    (message) => {
      if (
        !message ||
        String(message.id).startsWith("pending:") ||
        message.replyToDeleted
      ) {
        return;
      }

      setActionError("");
      setReplyTo({
        id: message.id,
        body: message.body,
        senderId: message.senderId,
        currentUserId: user?.id ?? null,
        hasPhoto: Boolean(
          message.photoPath || message.photoUrl || message.localPhotoUrl
        ),
      });
    },
    [user?.id]
  );

  const handleEdit = useCallback(
    async (message, body) => {
      setActionError("");
      const result = await editMessage(message.id, body);
      notifyActionError(result, "That message couldn't be edited. Please try again.");
      return result;
    },
    [editMessage, notifyActionError]
  );

  const handleDelete = useCallback(
    async (message) => {
      setActionError("");
      const result = await deleteMessage(message.id);
      if (result?.ok && replyTo?.id === message.id) setReplyTo(null);
      notifyActionError(result, "That message couldn't be deleted. Please try again.");
      return result;
    },
    [deleteMessage, notifyActionError, replyTo?.id]
  );

  const handleReact = useCallback(
    async (message, emoji) => {
      setActionError("");
      const result = await toggleReaction(message.id, emoji);
      notifyActionError(result, "That reaction couldn't be saved. Please try again.");
      return result;
    },
    [toggleReaction, notifyActionError]
  );

  const handleClear = useCallback(async () => {
    setActionError("");
    setClearing(true);
    const result = await clearHistory();
    setClearing(false);
    if (result?.ok) setReplyTo(null);
    notifyActionError(result, "We couldn't clear your messages. Please try again.");
    return result;
  }, [clearHistory, notifyActionError]);

  if (loading || coupleLoading || !user) {
    return <AuthLoader label="Opening your messages…" />;
  }

  if (coupleError) {
    return (
      <AuthShell
        eyebrow="One small pause"
        title={
          <>
            We couldn&apos;t open your{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              messages.
            </span>
          </>
        }
        subtitle="Nothing is lost. Check your connection and try again."
      >
        <div className="space-y-4">
          <Notice tone="error">{coupleError}</Notice>
          <Button onClick={() => refreshCouple()} className="w-full">
            Try again
          </Button>
          <Button
            variant="ghost"
            onClick={() => signOut()}
            className="w-full"
          >
            Sign out
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (!couple) {
    return <AuthLoader label="Opening your messages…" />;
  }

  const me = couple.members.find((member) => member.user_id === user.id);
  const partner = couple.members.find((member) => member.user_id !== user.id);
  const myName = me?.display_name || me?.username || displayName;
  const partnerName =
    partner?.display_name || partner?.username || "Your person";
  const partnerUsername = partner?.username
    ? `@${partner.username}`
    : "Waiting to join your space";
  const partnerConnected = Boolean(couple.memberCount >= 2 && partner);
  const spaceName = couple.name || "Our little world";
  const liveInterrupted =
    realtimeState === "error" || realtimeState === "closed";

  return (
    <main className="flex-1 px-3 pb-14 pt-24 sm:px-6 sm:pb-20 sm:pt-32">
      <div className="reveal mx-auto w-full max-w-2xl">
        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-5 -z-10 rounded-[3rem] bg-[radial-gradient(70%_70%_at_50%_50%,rgba(243,188,212,0.3),rgba(207,192,247,0.2)_55%,transparent_80%)] blur-2xl"
          />

          <div className="overflow-hidden rounded-[2rem] border border-white/80 bg-white/60 shadow-[0_40px_80px_-50px_rgba(61,32,71,0.6)] backdrop-blur-xl">
            <ChatHeader
              spaceName={spaceName}
              partner={partner}
              partnerName={partnerName}
              partnerUsername={partnerUsername}
              partnerConnected={partnerConnected}
              onClearHistory={handleClear}
              canClear={partnerConnected && !messagesLoading && messages.length > 0}
              clearing={clearing}
            />

            {liveInterrupted ? (
              <div className="px-4 pt-3 sm:px-6">
                <Notice tone="info">
                  Live delivery is reconnecting. Your messages are safe, and
                  anything new will appear when this page refreshes.
                </Notice>
              </div>
            ) : null}

            {actionError ? (
              <div className="px-4 pt-3 sm:px-6">
                <Notice tone="error">
                  <span className="flex items-center gap-3">
                    <span>{actionError}</span>
                    <button
                      type="button"
                      onClick={() => setActionError("")}
                      className="shrink-0 text-[11px] font-medium underline decoration-blush-300 underline-offset-2 hover:text-plum-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400"
                    >
                      Dismiss
                    </button>
                  </span>
                </Notice>
              </div>
            ) : null}

            {messagesError ? (
              <div className="space-y-3 px-4 py-8 sm:px-6">
                <Notice tone="error">{messagesError}</Notice>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={reload}
                  className="w-full sm:w-auto"
                >
                  Try again
                </Button>
              </div>
            ) : (
              <>
                <MessageList
                  messages={messages}
                  loading={messagesLoading}
                  hasMore={hasMore}
                  loadingOlder={loadingOlder}
                  onLoadOlder={loadOlder}
                  onRetry={retryMessage}
                  onReply={handleReply}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onReact={handleReact}
                  onAckDelivery={ackDelivery}
                  onReadReceipt={markRead}
                  currentUserId={user.id}
                  partner={partner}
                  partnerName={partnerName}
                  partnerUsername={partnerUsername}
                  solo={!partnerConnected}
                  canAct={partnerConnected}
                />

                {olderError ? (
                  <div className="px-4 pb-3 sm:px-6">
                    <Notice tone="error">{olderError}</Notice>
                  </div>
                ) : null}

                {partnerConnected ? (
                  <MessageComposer
                    onSend={handleSend}
                    partnerName={partnerName}
                    replyTo={replyTo}
                    onCancelReply={() => setReplyTo(null)}
                  />
                ) : (
                  <WaitingPanel spaceName={spaceName} />
                )}
              </>
            )}
          </div>
        </div>

        <p className="mt-5 flex items-start gap-2 px-2 text-[11.5px] leading-relaxed text-plum-500">
          <Lock className="mt-px size-3.5 shrink-0 text-plum-400" />
          <span>
            These messages belong to {spaceName}. Only its members can read or
            send them — enforced by the database, not just this screen, signed
            in as {myName}.
          </span>
        </p>

        <p className="mt-3 text-center text-[12px] text-plum-500">
          <Link
            to="/welcome"
            className="font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 transition-colors hover:text-plum-900"
          >
            Back to your space
          </Link>
        </p>
      </div>
    </main>
  );
}
