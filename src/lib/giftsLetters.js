import { supabase } from "./supabase";

export const GIFT_MESSAGE_MAX_LENGTH = 500;
export const LETTER_TITLE_MAX_LENGTH = 120;
export const LETTER_BODY_MAX_LENGTH = 12000;

// Keys must match couple_gifts_gift_key_check in supabase/gifts_letters.sql.
export const GIFT_CATALOG = [
  {
    key: "roses",
    emoji: "🌹",
    name: "A dozen roses",
    category: "Flowers",
    description: "Classic red roses, just because.",
    tint: "from-blush-100/90 to-rose-100/70",
  },
  {
    key: "bouquet",
    emoji: "💐",
    name: "Wildflower bouquet",
    category: "Flowers",
    description: "A little handful of petals picked for you.",
    tint: "from-lilac-100/90 to-blush-100/70",
  },
  {
    key: "teddy",
    emoji: "🧸",
    name: "A soft teddy",
    category: "Cuddles",
    description: "Something warm to hold when I'm not near.",
    tint: "from-blush-50/90 to-lilac-100/80",
  },
  {
    key: "chocolates",
    emoji: "🍫",
    name: "Artisan chocolates",
    category: "Sweets",
    description: "A box of little indulgences for two.",
    tint: "from-blush-100/80 to-white/80",
  },
  {
    key: "heart",
    emoji: "💖",
    name: "A heart for you",
    category: "Romance",
    description: "A glowing heart sealed with affection.",
    tint: "from-blush-200/80 to-lilac-100/70",
  },
  {
    key: "love_note",
    emoji: "💌",
    name: "Sealed love note",
    category: "Romance",
    description: "A folded note tucked with care.",
    tint: "from-lilac-50/90 to-blush-100/80",
  },
  {
    key: "surprise",
    emoji: "🎁",
    name: "Mystery surprise box",
    category: "Surprises",
    description: "Wrapped up with a bow and a secret inside.",
    tint: "from-lilac-100/90 to-blush-50/90",
  },
  {
    key: "starlight",
    emoji: "✨",
    name: "A jar of starlight",
    category: "Dreamy",
    description: "For the quiet nights and wishing.",
    tint: "from-lilac-100/80 to-white/80",
  },
  {
    key: "toast",
    emoji: "🥂",
    name: "A toast to us",
    category: "Celebration",
    description: "For every ordinary day worth celebrating.",
    tint: "from-blush-50/90 to-lilac-50/90",
  },
];

export const GIFT_BY_KEY = Object.fromEntries(
  GIFT_CATALOG.map((gift) => [gift.key, gift])
);

export function giftInfo(key) {
  return (
    GIFT_BY_KEY[key] || {
      key,
      emoji: "🎁",
      name: "A little gift",
      category: "Gift",
      description: "",
      tint: "from-blush-50/90 to-lilac-50/90",
    }
  );
}

export function validateGiftMessage(value) {
  const message = (value ?? "").trim();
  if (message.length > GIFT_MESSAGE_MAX_LENGTH) {
    return `Keep your note to ${GIFT_MESSAGE_MAX_LENGTH} characters or fewer.`;
  }
  return "";
}

export function validateLetterTitle(value) {
  const title = (value ?? "").trim();
  if (!title) return "Give your letter a title.";
  if (title.length > LETTER_TITLE_MAX_LENGTH) {
    return `Keep the title to ${LETTER_TITLE_MAX_LENGTH} characters or fewer.`;
  }
  return "";
}

export function validateLetterBody(value) {
  const body = value ?? "";
  if (!body.trim()) return "Write a few words first.";
  if (body.length > LETTER_BODY_MAX_LENGTH) {
    return `Keep your letter to ${LETTER_BODY_MAX_LENGTH.toLocaleString()} characters or fewer.`;
  }
  return "";
}

const ERROR_MESSAGES = [
  ["m2u_not_authenticated", "Please sign in again to continue."],
  ["m2u_not_a_member", "Only the two people in this space can share gifts and letters."],
  ["m2u_partner_not_joined", "Your person can open these once they join your space."],
  ["m2u_gift_invalid", "That gift isn't available. Choose another one."],
  ["m2u_gift_message_too_long", `Keep your gift note to ${GIFT_MESSAGE_MAX_LENGTH} characters or fewer.`],
  ["m2u_gift_not_found", "That gift is no longer available."],
  ["m2u_letter_not_found", "That letter is no longer available."],
  ["m2u_letter_not_yours", "You can only change your own drafts."],
  ["m2u_letter_already_sent", "A sent letter can no longer be edited."],
  ["m2u_letter_title_required", "Give your letter a title before sending."],
  ["m2u_letter_title_too_long", `Keep the title to ${LETTER_TITLE_MAX_LENGTH} characters or fewer.`],
  ["m2u_letter_empty", "Write a few words before sending your letter."],
  ["m2u_letter_too_long", `Keep your letter to ${LETTER_BODY_MAX_LENGTH.toLocaleString()} characters or fewer.`],
  ["m2u_letter_not_sent", "Only sent letters can be saved as favourites."],
];

export function giftsLettersErrorMessage(
  error,
  fallback = "Something went wrong. Please try again."
) {
  if (!error) return fallback;

  const raw = `${error.code || ""} ${error.message || ""}`.toLowerCase();

  if (
    raw.includes("pgrst202") ||
    raw.includes("pgrst205") ||
    raw.includes("schema cache") ||
    raw.includes("could not find the function") ||
    raw.includes("could not find the table")
  ) {
    return "Gifts and love letters aren't set up yet. Run supabase/gifts_letters.sql in the Supabase SQL Editor, then try again.";
  }

  for (const [needle, message] of ERROR_MESSAGES) {
    if (raw.includes(needle)) return message;
  }

  if (raw.includes("failed to fetch") || raw.includes("network")) {
    return "We couldn't reach the server. Check your connection and try again.";
  }

  return error.message || fallback;
}

function unwrap(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function fetchGifts(coupleId) {
  return unwrap(
    await supabase
      .from("couple_gifts")
      .select("*")
      .eq("couple_id", coupleId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(150)
  );
}

export async function sendGift(coupleId, giftKey, message) {
  return unwrap(
    await supabase.rpc("send_couple_gift", {
      p_couple_id: coupleId,
      p_gift_key: giftKey,
      p_message: message ? message.trim() : null,
    })
  );
}

export async function markGiftSeen(giftId) {
  return unwrap(await supabase.rpc("mark_couple_gift_seen", { p_gift_id: giftId }));
}

export async function fetchLetters(coupleId) {
  return unwrap(
    await supabase
      .from("couple_letters")
      .select("*")
      .eq("couple_id", coupleId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(150)
  );
}

export async function fetchLetterFavorites(coupleId) {
  return unwrap(
    await supabase
      .from("couple_letter_favorites")
      .select("letter_id, user_id")
      .eq("couple_id", coupleId)
  );
}

export async function fetchGiftFavorites(coupleId) {
  return unwrap(
    await supabase
      .from("couple_gift_favorites")
      .select("gift_id, user_id")
      .eq("couple_id", coupleId)
  );
}

export async function toggleGiftFavorite(giftId) {
  return unwrap(
    await supabase.rpc("toggle_couple_gift_favorite", { p_gift_id: giftId })
  );
}

export async function createLetterDraft(coupleId, title, body) {
  return unwrap(
    await supabase.rpc("create_couple_letter_draft", {
      p_couple_id: coupleId,
      p_title: title ?? "",
      p_body: body ?? "",
    })
  );
}

export async function updateLetterDraft(letterId, title, body) {
  return unwrap(
    await supabase.rpc("update_couple_letter_draft", {
      p_letter_id: letterId,
      p_title: title ?? "",
      p_body: body ?? "",
    })
  );
}

export async function deleteLetterDraft(letterId) {
  return unwrap(
    await supabase.rpc("delete_couple_letter_draft", { p_letter_id: letterId })
  );
}

export async function sendLetter(letterId) {
  return unwrap(await supabase.rpc("send_couple_letter", { p_letter_id: letterId }));
}

export async function toggleLetterFavorite(letterId) {
  return unwrap(
    await supabase.rpc("toggle_couple_letter_favorite", { p_letter_id: letterId })
  );
}

