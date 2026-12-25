import { useCallback, useEffect, useMemo, useState } from "react";
import AuthLoader from "../components/AuthLoader";
import AuthShell from "../components/AuthShell";
import Button from "../components/Button";
import Notice from "../components/Notice";
import { Feather, Gift, Heart, Lock, Sparkle } from "../components/Icons";
import GiftCollection from "../components/gifts/GiftCollection";
import GiftDeliveryOverlay from "../components/gifts/GiftDeliveryOverlay";
import GiftShop from "../components/gifts/GiftShop";
import LetterCard from "../components/letters/LetterCard";
import LetterComposer from "../components/letters/LetterComposer";
import LetterReader from "../components/letters/LetterReader";
import { Link, navigate } from "../router";
import { useAuth } from "../lib/AuthContext";
import { useCouple } from "../lib/CoupleContext";
import { withNext } from "../lib/links";
import { useCoupleGifts } from "../lib/useCoupleGifts";
import { useCoupleLetters } from "../lib/useCoupleLetters";

const MAIN_TABS = [
  { key: "shop", label: "Gift shop", icon: Gift },
  { key: "collection", label: "Gift collection", icon: Sparkle },
  { key: "letters", label: "Love letters", icon: Feather },
];

const LETTER_TABS = [
  { key: "received", label: "Received" },
  { key: "sent", label: "Sent" },
  { key: "drafts", label: "Drafts" },
  { key: "favourites", label: "Favourites" },
];

export default function GiftsLettersPage() {
  const { user, loading, displayName, signOut } = useAuth();
  const {
    couple,
    loading: coupleLoading,
    error: coupleError,
    refresh: refreshCouple,
  } = useCouple();

  useEffect(() => {
    if (!loading && !user) {
      navigate(withNext("/signin", "/gifts"), { replace: true });
    }
  }, [loading, user]);

  useEffect(() => {
    if (loading || coupleLoading) return;
    if (!user || coupleError) return;
    if (!couple) navigate("/onboarding", { replace: true });
  }, [loading, coupleLoading, user, coupleError, couple]);

  const coupleId = couple?.id ?? null;
  const userId = user?.id ?? null;

  const {
    gifts,
    favorites: giftFavorites,
    loading: giftsLoading,
    error: giftsError,
    actionError: giftActionError,
    sendingKey,
    delivery,
    send: sendGift,
    acknowledge,
    toggleFavorite: toggleGiftFavorite,
    dismissDelivery,
    clearActionError: clearGiftError,
    reload: reloadGifts,
  } = useCoupleGifts(coupleId, userId);

  const {
    letters,
    favorites,
    loading: lettersLoading,
    error: lettersError,
    actionError: lettersActionError,
    busy: lettersBusy,
    arrival,
    saveDraft,
    updateDraft,
    deleteDraft,
    send: sendLetter,
    toggleFavorite,
    dismissArrival,
    clearActionError: clearLetterError,
    reload: reloadLetters,
  } = useCoupleLetters(coupleId, userId);

  const [mainTab, setMainTab] = useState("shop");
  const [letterTab, setLetterTab] = useState("received");
  const [editingDraft, setEditingDraft] = useState(null);
  const [showComposer, setShowComposer] = useState(false);
  const [readingLetter, setReadingLetter] = useState(null);
  const [openingGifts, setOpeningGifts] = useState(() => new Set());

  const me = couple?.members?.find((member) => member.user_id === userId);
  const partner = couple?.members?.find((member) => member.user_id !== userId);
  const myName = me?.display_name || me?.username || displayName;
  const partnerName =
    partner?.display_name || partner?.username || "Your person";
  const partnerConnected = Boolean(couple && couple.memberCount >= 2);

  const saveDraftAction = useCallback(
    (title, body, letterId = null) =>
      letterId ? updateDraft(letterId, title, body) : saveDraft(title, body),
    [saveDraft, updateDraft]
  );

  const handleSendGift = useCallback(
    async (giftKey, note) => {
      const result = await sendGift(giftKey, note);
      if (result?.ok) setMainTab("collection");
      return result;
    },
    [sendGift]
  );

  const handleOpenGift = useCallback(
    async (gift) => {
      const giftId = typeof gift === "string" ? gift : gift?.id;
      if (!giftId) return;
      setOpeningGifts((previous) => new Set(previous).add(giftId));
      try {
        await acknowledge(giftId);
      } finally {
        setOpeningGifts((previous) => {
          const next = new Set(previous);
          next.delete(giftId);
          return next;
        });
      }
    },
    [acknowledge]
  );

  const handleSendLetter = useCallback(
    async (payload) => {
      const result = await sendLetter(payload);
      if (result?.ok) {
        setEditingDraft(null);
        setShowComposer(false);
        setLetterTab("sent");
      }
      return result;
    },
    [sendLetter]
  );

  const handleSaveDraft = useCallback(
    async (title, body, letterId = null) => {
      const result = await saveDraftAction(title, body, letterId);
      if (result?.ok) {
        setEditingDraft(null);
        setShowComposer(false);
        setLetterTab("drafts");
      }
      return result;
    },
    [saveDraftAction]
  );

  const handleDeleteDraft = useCallback(
    async (letterId) => {
      const result = await deleteDraft(letterId);
      if (result?.ok) {
        if (editingDraft?.id === letterId) setEditingDraft(null);
        if (readingLetter?.id === letterId) setReadingLetter(null);
      }
      return result;
    },
    [deleteDraft, editingDraft?.id, readingLetter?.id]
  );

  const handleEditDraft = useCallback((letter) => {
    setReadingLetter(null);
    setEditingDraft(letter);
    setShowComposer(true);
    setMainTab("letters");
    setLetterTab("drafts");
  }, []);

  const visibleLetters = useMemo(() => {
    if (letterTab === "favourites") {
      return letters.filter((letter) => letter.status === "sent" && favorites.has(letter.id));
    }
    if (letterTab === "drafts") {
      return letters.filter((letter) => letter.status === "draft" && letter.sender_id === userId);
    }
    if (letterTab === "sent") {
      return letters.filter((letter) => letter.status === "sent" && letter.sender_id === userId);
    }
    return letters.filter((letter) => letter.status === "sent" && letter.recipient_id === userId);
  }, [letters, favorites, letterTab, userId]);

  const tabCounts = useMemo(
    () => ({
      received: letters.filter((l) => l.status === "sent" && l.recipient_id === userId).length,
      sent: letters.filter((l) => l.status === "sent" && l.sender_id === userId).length,
      drafts: letters.filter((l) => l.status === "draft" && l.sender_id === userId).length,
      favourites: letters.filter((l) => l.status === "sent" && favorites.has(l.id)).length,
    }),
    [letters, favorites, userId]
  );

  if (loading || coupleLoading || !user) {
    return <AuthLoader label="Opening your gifts and letters…" />;
  }

  if (coupleError) {
    return (
      <AuthShell
        eyebrow="One small pause"
        title={
          <>
            We couldn&apos;t open your{" "}
            <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
              gifts and letters.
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
          <Button variant="ghost" onClick={() => signOut()} className="w-full">
            Sign out
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (!couple) {
    return <AuthLoader label="Opening your gifts and letters…" />;
  }

  const actionError = giftActionError || lettersActionError;
  const unopenedGifts = gifts.filter(
    (gift) => gift.recipient_id === userId && !gift.seen_at
  ).length;

  return (
    <main className="flex-1 px-3 pb-20 pt-24 sm:px-6 sm:pb-24 sm:pt-32">
      <div className="reveal mx-auto w-full max-w-3xl">
        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-5 -z-10 rounded-[3rem] bg-[radial-gradient(70%_70%_at_50%_50%,rgba(243,188,212,0.3),rgba(207,192,247,0.2)_55%,transparent_80%)] blur-2xl"
          />

          <div className="overflow-hidden rounded-[2rem] border border-white/80 bg-white/60 shadow-[0_40px_80px_-50px_rgba(61,32,71,0.6)] backdrop-blur-xl">
            <div className="border-b border-plum-900/[0.06] bg-gradient-to-br from-blush-50/85 via-white/60 to-lilac-50/85 px-5 py-6 sm:px-7 sm:py-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                    Just for the two of you
                  </p>
                  <h1 className="mt-1 font-display text-[2.15rem] font-light leading-tight text-plum-900 sm:text-[2.6rem]">
                    Gifts &amp;{" "}
                    <span className="bg-[linear-gradient(100deg,#c14e7d_0%,#a865b0_50%,#7d63cf_100%)] bg-clip-text text-transparent italic">
                      love letters
                    </span>
                  </h1>
                  <p className="mt-1.5 max-w-lg text-[12.5px] leading-relaxed text-plum-500">
                    Send a little surprise to {partnerName}, or write something
                    you want to keep forever. Only you two can open what lives here.
                  </p>
                </div>
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/80 text-blush-500 shadow-sm ring-1 ring-white">
                  <Lock className="size-4" />
                </span>
              </div>

              <div
                role="tablist"
                aria-label="Gifts and love letters"
                className="mt-6 flex flex-wrap gap-1.5"
              >
                {MAIN_TABS.map((item) => {
                  const Icon = item.icon;
                  const active = mainTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMainTab(item.key)}
                      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-medium transition-all duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 ${
                        active
                          ? "bg-[linear-gradient(115deg,#c14e7d_0%,#a25ba8_55%,#7d63cf_100%)] text-white shadow-[0_12px_26px_-14px_rgba(146,74,138,0.85)]"
                          : "border border-white/80 bg-white/55 text-plum-600 hover:border-blush-200 hover:bg-white/80"
                      }`}
                    >
                      <Icon className="size-3.5" />
                      {item.label}
                      {item.key === "collection" && unopenedGifts > 0 ? (
                        <span
                          className={`rounded-full px-1.5 text-[10px] ${
                            active ? "bg-white/20" : "bg-blush-500 text-white"
                          }`}
                        >
                          {unopenedGifts} new
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {actionError ? (
              <div className="px-5 pt-4 sm:px-7">
                <Notice tone="error">
                  <span className="flex items-center gap-3">
                    <span>{actionError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        clearGiftError();
                        clearLetterError();
                        dismissDelivery();
                        dismissArrival();
                      }}
                      className="shrink-0 text-[11px] font-medium underline decoration-blush-300 underline-offset-2 hover:text-plum-900"
                    >
                      Dismiss
                    </button>
                  </span>
                </Notice>
              </div>
            ) : null}

            {arrival && mainTab !== "letters" ? (
              <div className="px-5 pt-4 sm:px-7">
                <Notice tone="success">
                  <span className="flex flex-wrap items-center gap-3">
                    <span>A new love letter from {partnerName} has arrived.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMainTab("letters");
                        setLetterTab("received");
                        setReadingLetter(arrival);
                        dismissArrival();
                      }}
                      className="shrink-0 text-[11px] font-medium underline decoration-blush-300 underline-offset-2 hover:text-plum-900"
                    >
                      Open it
                    </button>
                  </span>
                </Notice>
              </div>
            ) : null}

            <div className="px-5 py-6 sm:px-7 sm:py-7">
              {mainTab === "shop" ? (
                <GiftShop
                  onSend={handleSendGift}
                  sendingKey={sendingKey}
                  partnerName={partnerName}
                  partnerConnected={partnerConnected}
                />
              ) : null}

              {mainTab === "collection" ? (
                <GiftCollection
                  gifts={gifts}
                  favorites={giftFavorites}
                  userId={userId}
                  loading={giftsLoading}
                  error={giftsError}
                  partnerName={partnerName}
                  onRetry={reloadGifts}
                  onOpen={handleOpenGift}
                  onToggleFavorite={toggleGiftFavorite}
                  openingIds={openingGifts}
                />
              ) : null}

              {mainTab === "letters" ? (
                <div className="space-y-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-[0.24em] text-plum-400">
                        Sealed with care
                      </p>
                      <h2 className="mt-1 font-display text-[1.9rem] font-light leading-tight text-plum-900">
                        Your love letters
                      </h2>
                      <p className="mt-1 text-[12px] leading-relaxed text-plum-500">
                        Poems, notes, and long letters — kept private between the two of you.
                      </p>
                    </div>
                    <Button
                      type="button"
                      onClick={() => {
                        setEditingDraft(null);
                        setShowComposer((value) => !value);
                      }}
                      className="h-10 shrink-0 px-4 text-[12.5px]"
                    >
                      <Feather className="size-3.5" />
                      {showComposer ? "Hide stationery" : "Write a letter"}
                    </Button>
                  </div>

                  {showComposer ? (
                    <LetterComposer
                      draft={editingDraft}
                      partnerName={partnerName}
                      partnerConnected={partnerConnected}
                      busy={lettersBusy}
                      onSaveDraft={handleSaveDraft}
                      onSend={handleSendLetter}
                      onDeleteDraft={handleDeleteDraft}
                      onCancel={() => {
                        setShowComposer(false);
                        setEditingDraft(null);
                      }}
                    />
                  ) : null}

                  <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Letter folders">
                    {LETTER_TABS.map((item) => {
                      const active = letterTab === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setLetterTab(item.key)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lilac-400 ${
                            active
                              ? "border border-blush-300 bg-white/85 text-plum-900 shadow-sm"
                              : "border border-white/80 bg-white/45 text-plum-500 hover:bg-white/75"
                          }`}
                        >
                          {item.label}
                          <span className="rounded-full bg-white/80 px-1.5 text-[10px] text-plum-400">
                            {tabCounts[item.key]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {lettersError ? (
                    <div className="space-y-3">
                      <Notice tone="error">{lettersError}</Notice>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={reloadLetters}
                        className="h-10 text-[12.5px]"
                      >
                        Try again
                      </Button>
                    </div>
                  ) : lettersLoading ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[0, 1, 2, 3].map((item) => (
                        <div
                          key={item}
                          className="h-40 animate-pulse rounded-[1.45rem] border border-white/80 bg-white/45"
                        />
                      ))}
                    </div>
                  ) : visibleLetters.length === 0 ? (
                    <div className="rounded-[1.5rem] border border-dashed border-blush-200/90 bg-white/45 px-5 py-10 text-center">
                      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white/75 text-blush-400 shadow-sm ring-1 ring-white">
                        <Heart className="size-5" />
                      </span>
                      <p className="mt-3 font-display text-2xl leading-tight text-plum-900">
                        {letterTab === "received"
                          ? "No letters have arrived yet"
                          : letterTab === "sent"
                            ? "You haven't sent a letter yet"
                            : letterTab === "drafts"
                              ? "No drafts waiting"
                              : "No favourites saved yet"}
                      </p>
                      <p className="mx-auto mt-1.5 max-w-xs text-[12px] leading-relaxed text-plum-500">
                        {letterTab === "received"
                          ? `When ${partnerName} writes to you, their letter will be waiting here.`
                          : letterTab === "favourites"
                            ? "Tap the star on any letter to keep it close."
                            : "Open stationery above and write the first line."}
                      </p>
                      {letterTab !== "received" ? (
                        <Button
                          type="button"
                          onClick={() => {
                            setEditingDraft(null);
                            setShowComposer(true);
                          }}
                          className="mt-5 h-10 px-4 text-[12.5px]"
                        >
                          <Feather className="size-3.5" />
                          Write a letter
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {visibleLetters.map((letter) => (
                        <LetterCard
                          key={letter.id}
                          letter={letter}
                          mine={letter.sender_id === userId}
                          partnerName={partnerName}
                          favorite={favorites.has(letter.id)}
                          onOpen={setReadingLetter}
                          onToggleFavorite={toggleFavorite}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-plum-900/[0.06] pt-5">
                <p className="text-[11px] text-plum-400">
                  Everything here is private to {myName} and {partnerName}.
                </p>
                <Link
                  to="/messages"
                  className="text-[12px] font-medium text-blush-600 underline decoration-blush-300 underline-offset-4 hover:text-plum-900"
                >
                  Back to messages
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      <GiftDeliveryOverlay
        gift={delivery}
        mine={Boolean(delivery && delivery.sender_id === userId)}
        partnerName={partnerName}
        onDismiss={dismissDelivery}
        onOpen={(gift) => {
          handleOpenGift(gift);
          setMainTab("collection");
        }}
      />

      <LetterReader
        letter={readingLetter}
        mine={Boolean(readingLetter && readingLetter.sender_id === userId)}
        partnerName={partnerName}
        favorite={Boolean(readingLetter && favorites.has(readingLetter.id))}
        onClose={() => setReadingLetter(null)}
        onToggleFavorite={toggleFavorite}
        onEditDraft={handleEditDraft}
      />
    </main>
  );
}

